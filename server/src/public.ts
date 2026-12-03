import { Router } from "express";
import { z } from "zod";
import { prisma } from "./index";
export const publicRouter = Router();

// Public certificate verification: returns only non-sensitive fields.
publicRouter.get("/certificates/verify/:certificateId", async (req, res, next) => {
  try {
    const id = z.string().regex(/^YDS-\d{4}-[A-Z0-9]{8}$/).safeParse(req.params.certificateId);
    if (!id.success) return res.status(400).json({ valid: false, error: "Invalid certificate ID format" });
    const c = await prisma.certificate.findUnique({ where: { certificateId: id.data },
      include: { enrollment: { include: { user: { include: { profile: true } }, internship: true } } } });
    if (!c || c.revoked) return res.status(404).json({ valid: false });
    res.json({ valid: true, certificateId: c.certificateId, name: c.enrollment.user.profile?.fullName,
      program: c.enrollment.internship.title, startDate: c.enrollment.startDate, endDate: c.enrollment.endDate,
      issuedAt: c.issuedAt, issuedBy: "Yasin Digital Solutions" });
  } catch (e) { next(e); }
});

publicRouter.post("/inquiries", async (req, res, next) => {
  try {
    const b = z.object({ service: z.string().max(100), name: z.string().min(2).max(100), email: z.string().email(),
      phone: z.string().max(20).optional(), details: z.string().min(10).max(3000), budget: z.string().max(50).optional() }).parse(req.body);
    const q = await prisma.serviceInquiry.create({ data: b });
    res.status(201).json({ id: q.id, message: "Inquiry received" });
  } catch (e) { next(e); }
});

publicRouter.post("/contact", async (req, res, next) => {
  try {
    const b = z.object({ name: z.string().min(2).max(100), email: z.string().email(), message: z.string().min(5).max(3000) }).parse(req.body);
    await prisma.contactMessage.create({ data: b });
    res.status(201).json({ message: "Message received" });
  } catch (e) { next(e); }
});
