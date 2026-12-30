import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { AuthedRequest, requireRole } from "./auth";
import { pg, audit, dateOnly, todayUtc, addMonths } from "./util";
import { hasVerifiedInternshipPayment } from "./academy";

export function createInternshipRouters(deps: {
  prismaClient?: typeof prisma;
  paymentVerified?: typeof hasVerifiedInternshipPayment;
  auditWriter?: typeof audit;
} = {}) {
const prismaClient = deps.prismaClient ?? prisma;
const paymentVerified = deps.paymentVerified ?? hasVerifiedInternshipPayment;
const auditWriter = deps.auditWriter ?? audit;

// ---------- Public ----------
const publicInternships = Router();

publicInternships.get("/internships", asyncHandler(async (_req, res) => {
  const rows = await prismaClient.internship.findMany({
    where: { isPublished: true }, orderBy: [{ category: "asc" }, { title: "asc" }],
    include: { _count: { select: { enrollments: true } } },
  });
  res.json(rows);
}));

publicInternships.get("/internships/:id", asyncHandler(async (req, res) => {
  const row = await prismaClient.internship.findFirst({
    where: { id: String(req.params.id), isPublished: true },
    include: { _count: { select: { enrollments: true } } },
  });
  if (!row) return res.status(404).json({ error: "Internship not found" });
  res.json(row);
}));

// ---------- Intern (mounted under /api/me, after requireAuth) ----------
const internMe = Router();
internMe.use(requireRole("INTERN"));

internMe.post("/applications", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ internshipId: z.string(), message: z.string().max(2000).optional() }).parse(req.body);
  if (!(await paymentVerified(req.user!.id, b.internshipId))) return res.status(402).json({ error: "Verified Academy payment is required before an internship application can activate." });
  const it = await prismaClient.internship.findFirst({ where: { id: b.internshipId, isPublished: true } });
  if (!it) return res.status(404).json({ error: "Internship not found" });
  const a = await prismaClient.application.create({ data: { userId: req.user!.id, internshipId: it.id, message: b.message } });
  res.status(201).json(a);
}));

internMe.get("/applications", asyncHandler<AuthedRequest>(async (req, res) => {
  res.json(await prismaClient.application.findMany({
    where: { userId: req.user!.id }, orderBy: { createdAt: "desc" },
    include: { internship: { select: { title: true, durationMonths: true, mode: true } } },
  }));
}));

internMe.get("/enrollments", asyncHandler<AuthedRequest>(async (req, res) => {
  const rows = await prismaClient.enrollment.findMany({
    where: { userId: req.user!.id }, orderBy: { createdAt: "desc" },
    include: { internship: { select: { title: true } }, mentor: { select: { name: true, email: true } },
      attendance: { select: { present: true } }, certificate: { select: { certificateId: true, revoked: true } } },
  });
  res.json(rows.map((e) => {
    const total = e.attendance.length, present = e.attendance.filter((a) => a.present).length;
    const { attendance, ...rest } = e;
    return { ...rest, attendance: { total, present, percent: total ? Math.round((present / total) * 1000) / 10 : 0 } };
  }));
}));

internMe.post("/progress", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ enrollmentId: z.string(), date: dateOnly.optional(), summary: z.string().min(5).max(3000) }).parse(req.body);
  const en = await prismaClient.enrollment.findFirst({ where: { id: b.enrollmentId, userId: req.user!.id } });
  if (!en) return res.status(404).json({ error: "Enrollment not found" });
  if (en.status !== "ACTIVE") return res.status(422).json({ error: "Enrollment is not active" });
  const date = b.date ?? todayUtc();
  if (date > todayUtc()) return res.status(422).json({ error: "Cannot submit progress for a future date" });
  const row = await prismaClient.dailyProgress.upsert({
    where: { enrollmentId_date: { enrollmentId: en.id, date } },
    update: { summary: b.summary }, create: { enrollmentId: en.id, date, summary: b.summary },
  });
  res.status(201).json(row);
}));

internMe.get("/progress/:enrollmentId", asyncHandler<AuthedRequest>(async (req, res) => {
  const en = await prismaClient.enrollment.findFirst({ where: { id: String(req.params.enrollmentId), userId: req.user!.id } });
  if (!en) return res.status(404).json({ error: "Enrollment not found" });
  res.json(await prismaClient.dailyProgress.findMany({ where: { enrollmentId: en.id }, orderBy: { date: "desc" }, take: 100 }));
}));

// ---------- Admin (mounted under /api/admin, after auth + ADMIN role) ----------
const adminInternships = Router();

const internshipSchema = z.object({
  title: z.string().min(3).max(150), category: z.string().min(2).max(100),
  mode: z.enum(["ONLINE", "OFFLINE", "PROJECT_BASED"]), durationMonths: z.number().int().refine((n) => [1, 3, 6].includes(n), "Duration must be 1, 3 or 6"),
  eligibility: z.string().min(3).max(2000), description: z.string().max(5000).optional(),
  seats: z.number().int().min(0).max(10000).default(0), isPublished: z.boolean().default(false),
});

adminInternships.get("/internships", asyncHandler(async (_req, res) => {
  res.json(await prismaClient.internship.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { applications: true, enrollments: true } } } }));
}));
adminInternships.post("/internships", asyncHandler<AuthedRequest>(async (req, res) => {
  const row = await prismaClient.internship.create({ data: internshipSchema.parse(req.body) });
  await auditWriter(req.user!.id, "INTERNSHIP_CREATED", row.id);
  res.status(201).json(row);
}));
adminInternships.patch("/internships/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const row = await prismaClient.internship.update({ where: { id: String(req.params.id) }, data: internshipSchema.partial().parse(req.body) });
  await auditWriter(req.user!.id, "INTERNSHIP_UPDATED", row.id);
  res.json(row);
}));
adminInternships.delete("/internships/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const id = String(req.params.id);
  if (await prismaClient.enrollment.count({ where: { internshipId: id } })) return res.status(409).json({ error: "Has enrollments; unpublish it instead" });
  await prismaClient.internship.delete({ where: { id } });
  await auditWriter(req.user!.id, "INTERNSHIP_DELETED", id);
  res.json({ ok: true });
}));

adminInternships.get("/mentors", asyncHandler(async (_req, res) => { res.json(await prismaClient.mentor.findMany({ orderBy: { name: "asc" } })); }));
adminInternships.post("/mentors", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ name: z.string().min(2).max(100), email: z.string().email() }).parse(req.body);
  const m = await prismaClient.mentor.create({ data: { name: b.name, email: b.email.toLowerCase() } });
  await auditWriter(req.user!.id, "MENTOR_CREATED", m.id);
  res.status(201).json(m);
}));

adminInternships.get("/applications", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const status = z.enum(["PENDING", "APPROVED", "REJECTED"]).optional().parse(req.query.status || undefined);
  const where = status ? { status } : {};
  const [items, total] = await Promise.all([
    prismaClient.application.findMany({ where, take, skip, orderBy: { createdAt: "desc" },
      include: { user: { select: { email: true, profile: { select: { fullName: true, phone: true, college: true } } } }, internship: { select: { title: true, seats: true } } } }),
    prismaClient.application.count({ where }),
  ]);
  res.json({ items, total });
}));

// Approve creates the enrollment (the only path into the programme). Seats: 0 means unlimited.
adminInternships.patch("/applications/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ status: z.enum(["APPROVED", "REJECTED"]), mentorId: z.string().optional(), startDate: dateOnly.optional() }).parse(req.body);
  const id = String(req.params.id);
  if (b.status === "APPROVED") { const pending=await prismaClient.application.findUnique({where:{id},select:{userId:true,internshipId:true}}); if(pending && !(await paymentVerified(pending.userId,pending.internshipId))) return res.status(402).json({error:"Verified Academy payment is required before an internship can be approved."}); }
  const result = await prismaClient.$transaction(async (tx) => {
    const app = await tx.application.findUnique({ where: { id }, include: { internship: true } });
    if (!app) return { code: 404, error: "Application not found" } as const;
    if (app.status !== "PENDING") return { code: 409, error: "Application already reviewed" } as const;
    if (b.status === "REJECTED") {
      await tx.application.update({ where: { id }, data: { status: "REJECTED" } });
      return { code: 200, data: { status: "REJECTED" } } as const;
    }
    if (app.internship.seats > 0 && (await tx.enrollment.count({ where: { internshipId: app.internshipId } })) >= app.internship.seats)
      return { code: 409, error: "No seats available" } as const;
    const startDate = b.startDate ?? todayUtc();
    const en = await tx.enrollment.create({ data: { userId: app.userId, internshipId: app.internshipId, mentorId: b.mentorId, startDate, endDate: addMonths(startDate, app.internship.durationMonths) } });
    await tx.application.update({ where: { id }, data: { status: "APPROVED" } });
    await tx.notification.create({ data: { userId: app.userId, type: "APPLICATION", title: "Application approved", body: `Your application for ${app.internship.title} was approved.` } });
    return { code: 200, data: { status: "APPROVED", enrollmentId: en.id } } as const;
  });
  if ("error" in result) return res.status(result.code).json({ error: result.error });
  await auditWriter(req.user!.id, `APPLICATION_${b.status}`, id);
  res.json(result.data);
}));

adminInternships.get("/enrollments", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const status = z.enum(["ACTIVE", "COMPLETED", "DROPPED"]).optional().parse(req.query.status || undefined);
  const where = status ? { status } : {};
  const [rows, total] = await Promise.all([
    prismaClient.enrollment.findMany({ where, take, skip, orderBy: { createdAt: "desc" },
      include: { user: { select: { email: true, profile: { select: { fullName: true } } } }, internship: { select: { title: true } },
        mentor: { select: { name: true } }, attendance: { select: { present: true } }, progress: { select: { id: true } }, certificate: { select: { id: true, certificateId: true, revoked: true } } } }),
    prismaClient.enrollment.count({ where }),
  ]);
  const items = rows.map((e) => {
    const t = e.attendance.length, p = e.attendance.filter((a) => a.present).length;
    const { attendance, progress, ...rest } = e;
    return { ...rest, attendanceTotal: t, attendancePresent: p, attendancePercent: t ? Math.round((p / t) * 1000) / 10 : 0, progressCount: progress.length };
  });
  res.json({ items, total });
}));

adminInternships.patch("/enrollments/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ status: z.enum(["ACTIVE", "COMPLETED", "DROPPED"]).optional(), mentorId: z.string().nullable().optional(), endDate: dateOnly.optional() }).parse(req.body);
  const row = await prismaClient.enrollment.update({ where: { id: String(req.params.id) }, data: b });
  await auditWriter(req.user!.id, "ENROLLMENT_UPDATED", row.id);
  res.json(row);
}));

adminInternships.get("/enrollments/:id/attendance", asyncHandler(async (req, res) => {
  res.json(await prismaClient.attendance.findMany({ where: { enrollmentId: String(req.params.id) }, orderBy: { date: "desc" }, take: 400 }));
}));
adminInternships.post("/enrollments/:id/attendance", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ date: dateOnly, present: z.boolean() }).parse(req.body);
  const enrollmentId = String(req.params.id);
  if (!(await prismaClient.enrollment.findUnique({ where: { id: enrollmentId } }))) return res.status(404).json({ error: "Enrollment not found" });
  const row = await prismaClient.attendance.upsert({ where: { enrollmentId_date: { enrollmentId, date: b.date } }, update: { present: b.present }, create: { enrollmentId, date: b.date, present: b.present } });
  res.status(201).json(row);
}));
adminInternships.get("/enrollments/:id/progress", asyncHandler(async (req, res) => {
  res.json(await prismaClient.dailyProgress.findMany({ where: { enrollmentId: String(req.params.id) }, orderBy: { date: "desc" }, take: 200 }));
}));

adminInternships.get("/certificates", asyncHandler(async (req, res) => {
  const { take, skip } = pg(req.query);
  const [items, total] = await Promise.all([
    prismaClient.certificate.findMany({ take, skip, orderBy: { issuedAt: "desc" },
      include: { enrollment: { select: { user: { select: { email: true, profile: { select: { fullName: true } } } }, internship: { select: { title: true } } } } } }),
    prismaClient.certificate.count(),
  ]);
  res.json({ items, total });
}));
adminInternships.post("/certificates/:id/revoke", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ reason: z.string().min(3).max(500) }).parse(req.body);
  const row = await prismaClient.certificate.update({ where: { id: String(req.params.id) }, data: { revoked: true, revokedAt: new Date(), revokedReason: b.reason } });
  await auditWriter(req.user!.id, "CERT_REVOKED", row.certificateId);
  res.json(row);
}));

return { publicInternships, internMe, adminInternships };
}

const defaultInternshipRouters = createInternshipRouters();
export const publicInternships = defaultInternshipRouters.publicInternships;
export const internMe = defaultInternshipRouters.internMe;
export const adminInternships = defaultInternshipRouters.adminInternships;

