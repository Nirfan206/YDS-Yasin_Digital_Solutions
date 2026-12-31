import { taskIntern } from "./tasks";
import { Router } from "express";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { requireAuth, AuthedRequest } from "./auth";
import { internMe } from "./internships";

export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get("/certificates", asyncHandler<AuthedRequest>(async (req, res) => {
  const rows = await prisma.certificate.findMany({
    where: { revoked: false, enrollment: { userId: req.user!.id } },
    select: { certificateId: true, issuedAt: true, enrollment: { select: { internship: { select: { title: true } } } } },
  });
  res.json(rows);
}));

meRouter.get("/payslips", asyncHandler<AuthedRequest>(async (req, res) => {
  const emp = await prisma.employee.findUnique({ where: { userId: req.user!.id } });
  if (!emp) return res.json([]);
  res.json(await prisma.payslip.findMany({
    where: { employeeId: emp.id, status: "PUBLISHED" },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  }));
}));

meRouter.get("/notifications", asyncHandler<AuthedRequest>(async (req, res) => {
  res.json(await prisma.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: "desc" }, take: 50 }));
}));
meRouter.post("/notifications/read", asyncHandler<AuthedRequest>(async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ ok: true });
}));

meRouter.use("/internship-tasks", taskIntern);
meRouter.use(internMe);
