import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { AuthedRequest } from "./auth";
import { pg, audit, money } from "./util";

export const adminSales = Router();

adminSales.get("/stats", asyncHandler(async (_req, res) => {
  const [users, applications, pending, approved, activeEnr, completedEnr, inquiries, quotations, certificates, recent] = await Promise.all([
    prisma.user.count(), prisma.application.count(), prisma.application.count({ where: { status: "PENDING" } }),
    prisma.application.count({ where: { status: "APPROVED" } }), prisma.enrollment.count({ where: { status: "ACTIVE" } }),
    prisma.enrollment.count({ where: { status: "COMPLETED" } }), prisma.serviceInquiry.count(), prisma.quotation.count(),
    prisma.certificate.count({ where: { revoked: false } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  res.json({ users, applications, pending, approved, activeInternships: activeEnr, completedInternships: completedEnr, inquiries, quotations, certificates, recent });
}));

const INQ = ["NEW", "REVIEWING", "QUOTATION_SENT", "APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "REJECTED"] as const;

adminSales.get("/inquiries", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const status = z.enum(INQ).optional().parse(req.query.status || undefined);
  const where = status ? { status } : {};
  const [items, total] = await Promise.all([
    prisma.serviceInquiry.findMany({ where, take, skip, orderBy: { createdAt: "desc" }, include: { quotations: true, assignee: { select: { email: true } } } }),
    prisma.serviceInquiry.count({ where }),
  ]);
  res.json({ items, total });
}));

adminSales.patch("/inquiries/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ status: z.enum(INQ).optional(), notes: z.string().max(5000).optional(), assigneeId: z.string().nullable().optional() }).parse(req.body);
  const row = await prisma.serviceInquiry.update({ where: { id: String(req.params.id) }, data: b });
  await audit(req.user!.id, "INQUIRY_UPDATED", row.id);
  res.json(row);
}));

adminSales.post("/inquiries/:id/quotations", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ amount: money, description: z.string().min(5).max(3000), validUntil: z.coerce.date().optional(), status: z.enum(["DRAFT", "SENT"]).default("SENT") }).parse(req.body);
  const inquiryId = String(req.params.id);
  const q = await prisma.$transaction(async (tx) => {
    const created = await tx.quotation.create({ data: { inquiryId, ...b } });
    if (b.status === "SENT") await tx.serviceInquiry.update({ where: { id: inquiryId }, data: { status: "QUOTATION_SENT" } });
    return created;
  });
  await audit(req.user!.id, "QUOTATION_CREATED", q.id);
  res.status(201).json(q);
}));

adminSales.get("/quotations", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const [items, total] = await Promise.all([
    prisma.quotation.findMany({ take, skip, orderBy: { createdAt: "desc" }, include: { inquiry: { select: { name: true, email: true, service: true } } } }),
    prisma.quotation.count(),
  ]);
  res.json({ items, total });
}));
adminSales.patch("/quotations/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ status: z.enum(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"]) }).parse(req.body);
  const q = await prisma.quotation.update({ where: { id: String(req.params.id) }, data: b });
  await audit(req.user!.id, "QUOTATION_UPDATED", q.id);
  res.json(q);
}));

adminSales.get("/messages", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const [items, total] = await Promise.all([
    prisma.contactMessage.findMany({ take, skip, orderBy: { createdAt: "desc" } }), prisma.contactMessage.count(),
  ]);
  res.json({ items, total });
}));
adminSales.patch("/messages/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ handled: z.boolean() }).parse(req.body);
  res.json(await prisma.contactMessage.update({ where: { id: String(req.params.id) }, data: b }));
}));
