import { checkConfiguration, providerName } from "./mailTransport";
import { Router } from "express";
import { z } from "zod";
import { prisma as db } from "./db";
import { asyncHandler } from "./http";
import { AuthedRequest } from "./auth";
import {
  template,
  templates,
  prepare,
  address,
  auditMail,
  emailService,
} from "./mail";
import { healthy, quota } from "./mailWorker";
import rateLimit from "express-rate-limit";

export const mailRouter = Router(),
  unsubscribe = Router();
mailRouter.get(
  "/",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const adminId = req.user!.id;
    const me = await db.user.findUniqueOrThrow({
      where: { id: adminId },
      select: { email: true, profile: { select: { fullName: true } } },
    });
    let configured = true;
    try {
      checkConfiguration();
    } catch {
      configured = false;
    }
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const month = new Date(day);
    month.setUTCDate(1);
    const count = (gte: Date) =>
      db.emailJob.count({ where: { sentAt: { gte } } });
    res.json({
      me,
      configured,
      provider: providerName(),
      recipientSet: address.safeParse(process.env.STAGING_TEST_RECIPIENT)
        .success,
      worker: healthy(),
      database: true,
      quota: await quota(db),
      templates: await templates(db),
      today: await count(day),
      month: await count(month),
      draftCount: await db.emailDraft.count({ where: { adminId } }),
      drafts: await db.emailDraft.findMany({
        where: { adminId },
        orderBy: { updatedAt: "desc" },
        take: 100,
      }),
      scheduled: await db.emailJob.count({
        where: { status: "QUEUED", scheduledAt: { gt: new Date() } },
      }),
      stats: await db.emailJob.groupBy({
        by: ["category", "status"],
        _count: true,
      }),
    });
  }),
);
mailRouter.get(
  "/jobs",
  asyncHandler(async (req, res) => {
    const { applicationId, status, skip, scheduled } = z
      .object({
        applicationId: z.string().optional(),
        status: z.string().optional(),
        skip: z.coerce.number().int().nonnegative().default(0),
        scheduled: z.string().optional(),
      })
      .parse(req.query);
    res.json(
      (
        await db.emailJob.findMany({
          where: {
            applicationId,
            status,
            scheduledAt: scheduled ? { gt: new Date() } : undefined,
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: 20,
          include: { events: { orderBy: { createdAt: "asc" } } },
        })
      ).map(({ token, html, ...job }) => job),
    );
  }),
);
mailRouter.get(
  "/suppression",
  asyncHandler(async (req, res) =>
    res.json(
      await db.emailSuppression.findMany({
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ),
  ),
);
mailRouter.use(rateLimit({ windowMs: 60000, limit: 40 }));
for (const mode of ["preview", "draft", "queue"] as const)
  mailRouter.post(
    "/" + mode,
    asyncHandler<AuthedRequest>(async (req, res) =>
      res.json(
        await db.$transaction((tx) =>
          prepare(tx, req.user!.id, req.body, mode),
        ),
      ),
    ),
  );
mailRouter.post(
  "/verify",
  asyncHandler<AuthedRequest>(async (req, res) => {
    if (checkConfiguration() !== "smtp")
      return res
        .status(400)
        .json({ error: "SMTP check unavailable for this provider" });
    await auditMail(db, req.user!.id, "VERIFY", "SMTP");
    try {
      await emailService.testConnection();
      res.json({ ok: true });
    } catch {
      res
        .status(503)
        .json({ error: "SMTP verification failed. Check server settings." });
    }
  }),
);
mailRouter.post(
  "/:action",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const action = z
      .enum(["template", "configure", "suppress", "consent", "retry", "cancel"])
      .parse(req.params.action);
    await db.$transaction(async (tx) => {
      const record = (target: string) =>
        auditMail(tx, req.user!.id, action, target);
      if (action === "template") {
        const data = template.parse(req.body);
        await tx.emailTemplate.upsert({
          where: { workflow: data.workflow },
          update: data,
          create: data,
        });
        return record(data.workflow);
      }
      if (action === "configure") {
        const data = z
          .object({ workflow: template.shape.workflow, enabled: z.boolean() })
          .parse(req.body);
        await tx.emailConfiguration.upsert({
          where: { workflow: data.workflow },
          update: data,
          create: data,
        });
        return record(data.workflow);
      }
      if (action === "consent" || action === "suppress") {
        const email = address.parse(req.body.email),
          note = z.string().trim().min(5).max(300).parse(req.body.note);
        if (action === "consent")
          await tx.emailConsent.create({ data: { email, evidence: note } });
        else
          await tx.emailSuppression.create({ data: { email, reason: note } });
        return record(email);
      }
      const id = z.string().uuid().parse(req.body.id);
      const retry = action === "retry",
        status = retry ? "QUEUED" : "CANCELLED";
      await tx.emailJob.update({
        where: { id, status: retry ? "FAILED" : "QUEUED" },
        data: {
          status,
          scheduledAt: new Date(),
          events: {
            create: { status, detail: action + " by " + req.user!.id },
          },
        },
      });
      return record(id);
    });
    res.json({ ok: true });
  }),
);
unsubscribe.get("/:token", (req, res) =>
  res
    .type("html")
    .send(
      '<form method="post"><button>Unsubscribe from YDS emails</button></form>',
    ),
);
unsubscribe.post(
  "/:token",
  asyncHandler(async (req, res) => {
    const token = z.string().uuid().parse(req.params.token);
    const { recipient: email } = await db.emailJob.findUniqueOrThrow({
      where: { token },
    });
    await db.emailSuppression.upsert({
      where: { email },
      create: { email, reason: "Unsubscribed" },
      update: {},
    });
    res.send("You have been unsubscribed.");
  }),
);
