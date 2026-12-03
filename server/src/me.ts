import { Router } from "express";
import { prisma } from "./index";
import { requireAuth, AuthedRequest } from "./auth";
export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get("/certificates", async (req: AuthedRequest, res) => {
  const rows = await prisma.certificate.findMany({ where: { revoked: false, enrollment: { userId: req.user!.id } },
    select: { certificateId: true, issuedAt: true, enrollment: { select: { internship: { select: { title: true } } } } } });
  res.json(rows);
});

meRouter.get("/payslips", async (req: AuthedRequest, res) => {
  const emp = await prisma.employee.findUnique({ where: { userId: req.user!.id } });
  if (!emp) return res.json([]);
  res.json(await prisma.payslip.findMany({ where: { employeeId: emp.id, status: "PUBLISHED" }, orderBy: [{ year: "desc" }, { month: "desc" }] }));
});
