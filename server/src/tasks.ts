import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db";
import { AuthedRequest, requireRole } from "./auth";
import { asyncHandler } from "./http";

export const taskAdmin = Router();
export const taskIntern = Router();
taskAdmin.use(requireRole("ADMIN"));
taskIntern.use(requireRole("INTERN"));

const text = z.string().trim().min(1).max(5000);
const https = z
  .string()
  .url()
  .max(1024)
  .regex(/^https:\/\//i)
  .refine((value) => {
    try {
      const u = new URL(value);
      return !u.username && !u.password;
    } catch {
      return false;
    }
  });
export const newTask = z
  .object({
    title: text.max(150),
    description: text,
    instructions: text,
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
    deadline: z.string().datetime().optional(),
    resources: z.array(https).max(10),
    enrollmentIds: z.array(z.string().cuid()).min(1).max(100),
  })
  .strict();

// A small UTF-8 note stays with the submission. No public object or signed URL.
export const submission = z
  .object({
    description: text,
    repositoryUrl: https
      .optional()
      .refine(
        (v) => !v || /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/?$/i.test(v),
      ),
    attachments: z
      .array(
        z
          .string()
          .max(32768)
          .regex(/^data:text\/plain;base64,[A-Za-z0-9+/]+={0,2}$/)
          .refine((v) => {
            const encoded = v.split(",")[1] || "";
            const bytes = Buffer.from(encoded, "base64");
            return (
              bytes.toString("base64") === encoded &&
              !bytes.includes(0) &&
              Buffer.from(bytes.toString()).equals(bytes)
            );
          }),
      )
      .max(1)
      .default([]),
  })
  .strict();

const selection = {
  id: true,
  user: { select: { email: true } },
  internship: { select: { title: true } },
};
taskAdmin.get(
  "/recipients",
  asyncHandler(async (_req, res) => {
    res.json(
      await prisma.enrollment.findMany({
        where: { status: "ACTIVE", user: { isActive: true, role: "INTERN" } },
        select: selection,
        orderBy: { createdAt: "desc" },
      }),
    );
  }),
);
taskAdmin.post(
  "/",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const { enrollmentIds, ...fields } = newTask.parse(req.body);
    const task = await prisma.$transaction(async (tx) => {
      const count = await tx.enrollment.count({
        where: {
          id: { in: enrollmentIds },
          status: "ACTIVE",
          user: { isActive: true, role: "INTERN" },
        },
      });
      if (count !== enrollmentIds.length) return null;
      return tx.internshipTask.create({
        data: {
          ...fields,
          createdById: req.user!.id,
          assignments: {
            create: enrollmentIds.map((enrollmentId) => ({ enrollmentId })),
          },
        },
        select: { id: true },
      });
    });
    if (!task)
      return res
        .status(409)
        .json({ error: "Choose distinct active enrollments." });
    res.status(201).json(task);
  }),
);

function list(admin: boolean) {
  return asyncHandler<AuthedRequest>(async (req, res) => {
    const page = z.coerce
      .number()
      .int()
      .positive()
      .max(100000)
      .default(1)
      .parse(req.query.page);
    const where = admin
      ? {}
      : { enrollment: { userId: req.user!.id }, task: { isPublished: true } };
    const [items, total, approved] = await prisma.$transaction([
      prisma.internshipTaskAssignment.findMany({
        where,
        orderBy: [{ assignedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * 20,
        take: 20,
        select: {
          id: true,
          status: true,
          enrollment: { select: { ...selection, status: true } },
          task: {
            select: {
              title: true,
              description: true,
              instructions: true,
              priority: true,
              resources: true,
              deadline: true,
            },
          },
          submissions: {
            orderBy: { submittedAt: "desc" },
            take: 1,
            select: {
              id: true,
              description: true,
              feedback: true,
              repositoryUrl: true,
              attachments: true,
              status: true,
            },
          },
        },
      }),
      prisma.internshipTaskAssignment.count({ where }),
      prisma.internshipTaskAssignment.count({
        where: { ...where, status: "APPROVED" },
      }),
    ]);
    res.set("Cache-Control", "no-store").json({ items, total, approved });
  });
}
taskAdmin.get("/", list(true));
taskIntern.get("/", list(false));
taskIntern.post(
  "/:id/submit",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const data = submission.parse(req.body);
    const assignmentId = String(req.params.id),
      submittedById = req.user!.id;
    const saved = await prisma.$transaction(async (tx) => {
      const result = await tx.internshipTaskAssignment.updateMany({
        where: {
          id: assignmentId,
          enrollment: { userId: submittedById, status: "ACTIVE" },
          task: { isPublished: true },
          status: { in: ["ASSIGNED", "IN_PROGRESS", "CHANGES_REQUESTED"] },
        },
        data: { status: "SUBMITTED" },
      });
      if (!result.count) return false;
      await tx.internshipTaskSubmission.create({
        data: { ...data, assignmentId, submittedById },
      });
      return true;
    });
    if (!saved)
      return res
        .status(409)
        .json({ error: "Assignment unavailable for submission." });
    res.status(201).json({ ok: true });
  }),
);
taskAdmin.post(
  "/:id/review",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const data = z
      .object({
        status: z.enum(["APPROVED", "CHANGES_REQUESTED"]),
        feedback: text,
      })
      .strict()
      .parse(req.body);
    const id = String(req.params.id);
    const saved = await prisma.$transaction(async (tx) => {
      const row = await tx.internshipTaskSubmission.findUnique({
        where: { id },
        select: { assignmentId: true },
      });
      if (!row) return false;
      const updated = await tx.internshipTaskAssignment.updateMany({
        where: {
          id: row.assignmentId,
          status: "SUBMITTED",
          submissions: { some: { id, status: "PENDING" } },
        },
        data: { status: data.status },
      });
      if (!updated.count) return false;
      await tx.internshipTaskSubmission.update({
        where: { id, status: "PENDING" },
        data: { ...data, reviewedAt: new Date(), reviewedById: req.user!.id },
      });
      return true;
    });
    if (!saved)
      return res.status(409).json({ error: "Submission no longer pending." });
    res.json({ ok: true });
  }),
);
