import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { requireAuth, requireRole, AuthedRequest } from "./auth";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("ADMIN"));

const audit = (userId: string, action: string, detail?: string) => prisma.auditLog.create({ data: { userId, action, detail } });

// Manual, verified certificate issuance. Never automatic.
adminRouter.post("/certificates", asyncHandler<AuthedRequest>(async (req, res) => {
  const { enrollmentId } = z.object({ enrollmentId: z.string() }).parse(req.body);
  const en = await prisma.enrollment.findUnique({ where: { id: enrollmentId }, include: { attendance: true, certificate: true } });
  if (!en) return res.status(404).json({ error: "Enrollment not found" });
  if (en.certificate) return res.status(409).json({ error: "Certificate already issued" });
  if (en.status !== "COMPLETED") return res.status(422).json({ error: "Enrollment is not marked COMPLETED" });
  const total = en.attendance.length, present = en.attendance.filter((a: { present: boolean }) => a.present).length;
  const pct = total ? (present / total) * 100 : 0;
  const min = Number(process.env.MIN_ATTENDANCE_PERCENT ?? 75);
  if (pct < min) return res.status(422).json({ error: `Attendance ${pct.toFixed(1)}% is below required ${min}%` });
  const certificateId = `YDS-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const cert = await prisma.certificate.create({ data: { certificateId, enrollmentId, issuedById: req.user!.id } });
  await audit(req.user!.id, "CERT_ISSUED", certificateId);
  res.status(201).json(cert);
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

// Money accepted as a number or a decimal string with up to 2 places; computed with Decimal, never floats.
const money = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const s = String(v);
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) { ctx.addIssue({ code: "custom", message: "Invalid amount (max 2 decimals)" }); return z.NEVER; }
  return new Prisma.Decimal(s);
});

adminRouter.post("/payslips", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ employeeId: z.string(), month: z.number().int().min(1).max(12), year: z.number().int().min(2025).max(2100),
    basic: money, allowances: money.default("0"), deductions: money.default("0"),
    status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT") }).parse(req.body);
  const net = b.basic.plus(b.allowances).minus(b.deductions);
  if (net.isNegative()) return res.status(422).json({ error: "Deductions exceed basic + allowances" });
  if (!(await prisma.employee.findUnique({ where: { id: b.employeeId } }))) return res.status(404).json({ error: "Employee not found" });
  const p = await prisma.payslip.create({ data: { ...b, net } });
  await audit(req.user!.id, "PAYSLIP_CREATED", p.id);
  res.status(201).json(p);
}));
