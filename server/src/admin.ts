import { taskAdmin } from "./tasks";
import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { requireAuth, requireRole, AuthedRequest } from "./auth";
import { pg, audit, money } from "./util";
import { adminInternships } from "./internships";
import { adminSales } from "./sales";
import { adminCms } from "./cms";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("ADMIN"));
adminRouter.use("/internship-tasks", taskAdmin);
adminRouter.use(adminInternships);
adminRouter.use(adminSales);
adminRouter.use(adminCms);

// Manual, verified certificate issuance. Never automatic.
export function createAdminCertificateHandler(deps: { prismaClient?: typeof prisma; auditWriter?: typeof audit } = {}) {
  const prismaClient = deps.prismaClient ?? prisma;
  const auditWriter = deps.auditWriter ?? audit;
  return asyncHandler<AuthedRequest>(async (req, res) => {
  const { enrollmentId } = z.object({ enrollmentId: z.string() }).parse(req.body);
  const en = await prismaClient.enrollment.findUnique({ where: { id: enrollmentId }, include: { attendance: true, certificate: true } });
  if (!en) return res.status(404).json({ error: "Enrollment not found" });
  if (en.certificate) return res.status(409).json({ error: "Certificate already issued" });
  if (en.status !== "COMPLETED") return res.status(422).json({ error: "Enrollment is not marked COMPLETED" });
  const total = en.attendance.length, present = en.attendance.filter((a: { present: boolean }) => a.present).length;
  const pct = total ? (present / total) * 100 : 0;
  const min = Number(process.env.MIN_ATTENDANCE_PERCENT ?? 75);
  if (pct < min) return res.status(422).json({ error: `Attendance ${pct.toFixed(1)}% is below required ${min}%` });
  const certificateId = `YDS-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const cert = await prismaClient.certificate.create({ data: { certificateId, enrollmentId, issuedById: req.user!.id } });
  await prismaClient.notification.create({ data: { userId: en.userId, type: "CERTIFICATE", title: "Certificate issued", body: `Certificate ${certificateId} is available.` } });
  await auditWriter(req.user!.id, "CERT_ISSUED", certificateId);
  res.status(201).json(cert);
  });
}
adminRouter.post("/certificates", createAdminCertificateHandler());

// ---- Users and HR ----
adminRouter.get("/users", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const role = z.enum(["ADMIN", "EMPLOYEE", "INTERN"]).optional().parse(req.query.role || undefined);
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const where = { ...(role ? { role } : {}), ...(q ? { email: { contains: q, mode: "insensitive" as const } } : {}) };
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, take, skip, orderBy: { createdAt: "desc" }, select: { id: true, email: true, role: true, isActive: true, createdAt: true, profile: { select: { fullName: true } } } }),
    prisma.user.count({ where }),
  ]);
  res.json({ items, total });
}));
// Admin-only student directory for manual mailbox workflows.
function studentEmailWhere(query: unknown, domainQuery: unknown, statusQuery: unknown) {
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  const domain = typeof domainQuery === "string" ? domainQuery.trim().toLowerCase().slice(0, 120) : "";
  const status = z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ALL").parse(
    typeof statusQuery === "string" ? statusQuery : "ALL",
  );
  if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    throw Object.assign(new Error("Invalid email domain"), { status: 400 });
  }
  const and: any[] = [];
  if (domain) and.push({ email: { endsWith: "@" + domain, mode: "insensitive" as const } });
  if (q) and.push({ OR: [
    { email: { contains: q, mode: "insensitive" as const } },
    { profile: { is: { fullName: { contains: q, mode: "insensitive" as const } } } },
    { profile: { is: { college: { contains: q, mode: "insensitive" as const } } } },
  ] });
  return {
    role: "INTERN" as const,
    ...(status === "ALL" ? {} : { isActive: status === "ACTIVE" }),
    ...(and.length ? { AND: and } : {}),
  };
}
function studentCsvCell(value: unknown) {
  const text = value == null ? "" : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}
adminRouter.get("/student-emails/addresses", asyncHandler(async (req, res) => {
  const where = studentEmailWhere(req.query.q, req.query.domain, req.query.status);
  const rows = await prisma.user.findMany({
    where, orderBy: { email: "asc" }, select: { email: true },
  });
  res.setHeader("Cache-Control", "no-store");
  res.json({ emails: rows.map((row) => row.email), total: rows.length });
}));
adminRouter.get("/student-emails", asyncHandler(async (req, res) => {
  const { take, skip, page } = pg(req.query);
  const where = studentEmailWhere(req.query.q, req.query.domain, req.query.status);
  const [rows, total, domains, allStudents, activeStudents] = await Promise.all([
    prisma.user.findMany({
      where, take, skip, orderBy: [{ profile: { fullName: "asc" } }, { email: "asc" }],
      select: { id: true, email: true, isActive: true, createdAt: true, profile: { select: { fullName: true, college: true } } },
    }),
    prisma.user.count({ where }),
    prisma.$queryRaw<Array<{ domain: string; count: bigint }>>`SELECT lower(split_part(email, '@', 2)) AS domain, count(*)::bigint AS count FROM "User" WHERE role = 'INTERN'::"Role" GROUP BY lower(split_part(email, '@', 2)) ORDER BY count(*) DESC, domain ASC`,
    prisma.user.count({ where: { role: "INTERN" } }),
    prisma.user.count({ where: { role: "INTERN", isActive: true } }),
  ]);
  res.setHeader("Cache-Control", "no-store");
  res.json({
    items: rows.map((u) => ({
      id: u.id, email: u.email, emailDomain: u.email.split("@").pop()?.toLowerCase() || "",
      fullName: u.profile?.fullName || "", college: u.profile?.college || "",
      isActive: u.isActive, createdAt: u.createdAt,
    })),
    total, page, limit: take, pages: Math.max(1, Math.ceil(total / take)),
    summary: { total: allStudents, active: activeStudents, inactive: allStudents - activeStudents },
    domains: domains.map((d) => ({ domain: d.domain, count: Number(d.count) })),
  });
}));
adminRouter.get("/student-emails/export", asyncHandler(async (req, res) => {
  const where = studentEmailWhere(req.query.q, req.query.domain, req.query.status);
  const rows = await prisma.user.findMany({
    where, orderBy: [{ profile: { fullName: "asc" } }, { email: "asc" }],
    select: { email: true, isActive: true, createdAt: true, profile: { select: { fullName: true, college: true } } },
  });
  const lines = [
    ["Student name", "Email address", "Email domain", "College", "Account status", "Registration date"].map(studentCsvCell).join(","),
    ...rows.map((u) => [
      u.profile?.fullName || "", u.email, u.email.split("@").pop()?.toLowerCase() || "",
      u.profile?.college || "", u.isActive ? "Active" : "Inactive", u.createdAt.toISOString(),
    ].map(studentCsvCell).join(",")),
  ];
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="yds-student-email-directory.csv"');
  res.send("\uFEFF" + lines.join("\r\n"));
}));

adminRouter.patch("/users/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ isActive: z.boolean() }).parse(req.body);
  const id = String(req.params.id);
  if (id === req.user!.id) return res.status(422).json({ error: "You cannot change your own status" });
  const u = await prisma.user.update({ where: { id }, data: b, select: { id: true, isActive: true } });
  await audit(req.user!.id, "USER_STATUS_CHANGED", `${id}:${b.isActive}`);
  res.json(u);
}));

adminRouter.get("/employees", asyncHandler(async (_req, res) => {
  res.json(await prisma.employee.findMany({ orderBy: { employeeCode: "asc" }, include: { user: { select: { email: true, isActive: true, profile: { select: { fullName: true } } } } } }));
}));
adminRouter.post("/employees", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ email: z.string().email(), password: z.string().min(12).max(72), fullName: z.string().min(2),
    employeeCode: z.string().min(2), designation: z.string().min(2), joiningDate: z.coerce.date() }).parse(req.body);
  const user = await prisma.user.create({ data: { email: b.email.toLowerCase(), passwordHash: await bcrypt.hash(b.password, 12), role: "EMPLOYEE",
    profile: { create: { fullName: b.fullName } },
    employee: { create: { employeeCode: b.employeeCode, designation: b.designation, joiningDate: b.joiningDate } } } });
  await audit(req.user!.id, "EMPLOYEE_CREATED", user.id);
  res.status(201).json({ id: user.id });
}));

adminRouter.get("/payslips", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const employeeId = typeof req.query.employeeId === "string" ? req.query.employeeId : undefined;
  const where = employeeId ? { employeeId } : {};
  const [items, total] = await Promise.all([
    prisma.payslip.findMany({ where, take, skip, orderBy: [{ year: "desc" }, { month: "desc" }], include: { employee: { select: { employeeCode: true, user: { select: { profile: { select: { fullName: true } } } } } } } }),
    prisma.payslip.count({ where }),
  ]);
  res.json({ items, total });
}));
adminRouter.post("/payslips", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ employeeId: z.string(), month: z.number().int().min(1).max(12), year: z.number().int().min(2025).max(2100),
    basic: money, allowances: money.prefault("0"), deductions: money.prefault("0"),
    status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT") }).parse(req.body);
  const net = b.basic.plus(b.allowances).minus(b.deductions);
  if (net.isNegative()) return res.status(422).json({ error: "Deductions exceed basic + allowances" });
  const emp = await prisma.employee.findUnique({ where: { id: b.employeeId } });
  if (!emp) return res.status(404).json({ error: "Employee not found" });
  const p = await prisma.payslip.create({ data: { ...b, net } });
  if (b.status === "PUBLISHED") await prisma.notification.create({ data: { userId: emp.userId, type: "PAYSLIP", title: "Payslip published", body: `${b.month}/${b.year}` } });
  await audit(req.user!.id, "PAYSLIP_CREATED", p.id);
  res.status(201).json(p);
}));
adminRouter.patch("/payslips/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ status: z.enum(["DRAFT", "PUBLISHED"]) }).parse(req.body);
  const p = await prisma.payslip.update({ where: { id: String(req.params.id) }, data: b, include: { employee: true } });
  if (b.status === "PUBLISHED") await prisma.notification.create({ data: { userId: p.employee.userId, type: "PAYSLIP", title: "Payslip published", body: `${p.month}/${p.year}` } });
  await audit(req.user!.id, "PAYSLIP_STATUS", `${p.id}:${b.status}`);
  res.json({ id: p.id, status: p.status });
}));
adminRouter.delete("/payslips/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const p = await prisma.payslip.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Payslip not found" });
  if (p.status !== "DRAFT") return res.status(409).json({ error: "Only drafts can be deleted" });
  await prisma.payslip.delete({ where: { id: p.id } });
  await audit(req.user!.id, "PAYSLIP_DELETED", p.id);
  res.json({ ok: true });
}));

