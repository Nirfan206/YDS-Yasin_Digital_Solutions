import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { buildCertificatePdf } from "./certpdf";

export function createPublicRouter(deps: { prismaClient?: typeof prisma; siteUrl?: string } = {}) {
const prismaClient = deps.prismaClient ?? prisma;
const siteUrl = deps.siteUrl ?? process.env.SITE_URL ?? process.env.CLIENT_ORIGIN ?? "";
const publicRouter = Router();

// Public certificate verification: returns only non-sensitive fields.
publicRouter.get("/certificates/verify/:certificateId", asyncHandler(async (req, res) => {
  const id = z.string().regex(/^YDS-\d{4}-[A-Z0-9]{8}$/).safeParse(req.params.certificateId);
  if (!id.success) return res.status(400).json({ valid: false, error: "Invalid certificate ID format" });
  const c = await prismaClient.certificate.findUnique({ where: { certificateId: id.data },
    include: { enrollment: { include: { user: { include: { profile: true } }, internship: true } } } });
  if (!c || c.revoked) return res.status(404).json({ valid: false });
  res.json({ valid: true, certificateId: c.certificateId, name: c.enrollment.user.profile?.fullName,
    program: c.enrollment.internship.title, startDate: c.enrollment.startDate, endDate: c.enrollment.endDate,
    issuedAt: c.issuedAt, issuedBy: "Yasin Digital Solutions" });
}));

// Printable certificate: details, QR code (links to the verify page) and stamp. Only valid, non-revoked certificates.
publicRouter.get("/certificates/:certificateId/pdf", asyncHandler(async (req, res) => {
  const id = z.string().regex(/^YDS-\d{4}-[A-Z0-9]{8}$/).safeParse(String(req.params.certificateId).toUpperCase());
  if (!id.success) return res.status(400).json({ error: "Invalid certificate ID format" });
  const c = await prismaClient.certificate.findUnique({ where: { certificateId: id.data },
    include: { enrollment: { include: { user: { include: { profile: true } }, internship: true } } } });
  if (!c || c.revoked) return res.status(404).json({ error: "Certificate not found" });
  const pdf=await certificatePdf(prismaClient,c,siteUrl);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${c.certificateId}.pdf"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(pdf);
}));

publicRouter.post("/inquiries", asyncHandler(async (req, res) => {
  const b = z.object({ service: z.string().max(100), name: z.string().min(2).max(100), email: z.string().email(),
    phone: z.string().max(20).optional(), details: z.string().min(10).max(3000), budget: z.string().max(50).optional() }).parse(req.body);
  const q = await prismaClient.serviceInquiry.create({ data: b });
  res.status(201).json({ id: q.id, message: "Inquiry received" });
}));

publicRouter.post("/contact", asyncHandler(async (req, res) => {
  const b = z.object({ name: z.string().min(2).max(100), email: z.string().email(), message: z.string().min(5).max(3000) }).parse(req.body);
  await prismaClient.contactMessage.create({ data: b });
  res.status(201).json({ message: "Message received" });
}));

return publicRouter;
}

export const publicRouter = createPublicRouter();


export async function certificatePdf(prismaClient:typeof prisma,c:import("@prisma/client").Prisma.CertificateGetPayload<{include:{enrollment:{include:{user:{include:{profile:true}},internship:true}}}}>,siteUrl:string){
  const settings = await prismaClient.siteSetting.findMany({ where: { key: { in: ["certificate.signatoryName", "certificate.signatoryTitle"] } } });
  const setting = (k: string) => { const v = settings.find((x) => x.key === k)?.value; return typeof v === "string" && v.trim() ? v.trim() : undefined; };
  const site = siteUrl.split(",")[0].trim().replace(/\/$/, "");
  const pdf = await buildCertificatePdf({
    certificateId: c.certificateId, name: c.enrollment.user.profile?.fullName || "", program: c.enrollment.internship.title,
    mode: c.enrollment.internship.mode, durationMonths: c.enrollment.internship.durationMonths,
    startDate: c.enrollment.startDate, endDate: c.enrollment.endDate, issuedAt: c.issuedAt,
    verifyUrl: `${site}/verify/${c.certificateId}`, signatoryName: setting("certificate.signatoryName"), signatoryTitle: setting("certificate.signatoryTitle"),
  });
 return pdf;
}
