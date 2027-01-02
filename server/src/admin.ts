import {mailRouter} from "./mailRoutes";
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
adminRouter.use("/email",mailRouter);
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

