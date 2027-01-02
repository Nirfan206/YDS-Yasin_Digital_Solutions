import {
  checkConfiguration,
  providerName,
  ResendError,
  sendViaProvider,
} from "./mailTransport";
import { isStaging, webOrigin } from "./staging";
import { prisma } from "./db";
import { DB, address, restrictStaging, eligible, company, fail } from "./mail";
import { certificatePdf } from "./public";
import type { SendMailOptions } from "nodemailer";
import type { EmailJob } from "@prisma/client";
function limit(key: string, fallback: number) {
  const n = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(n) || n < 1) fail("Invalid " + key);
  return n;
}
export async function quota(db: DB) {
  const used = async (ms: number) =>
    (
      await db.emailEvent.aggregate({
        _sum: { units: true },
        where: { createdAt: { gte: new Date(Date.now() - ms) } },
      })
    )._sum.units || 0;
  return {
    daily: limit("MAX_DAILY_EMAILS", 500) - (await used(86400000)),
    minute: limit("MAX_EMAILS_PER_MINUTE", 10) - (await used(60000)),
  };
}
export function recipients(j: EmailJob) {
  const { cc, bcc } = j.copies as { cc: string[]; bcc: string[] };
  return [j.recipient, ...cc, ...bcc];
}
export async function claim() {
  return prisma.$transaction(async (db) => {
    // Serialize reservations only. Network transport always runs outside this transaction.
    await db.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(45121831)`;
    const stale = await db.emailJob.findMany({
      where: {
        status: "PROCESSING",
        updatedAt: { lt: new Date(Date.now() - 600000) },
      },
    });
    for (const j of stale)
      await db.emailJob.update({
        where: { id: j.id, status: "PROCESSING" },
        data: {
          status: "FAILED",
          events: {
            create: {
              status: "FAILED",
              detail: "Interrupted. Check provider before manual retry.",
            },
          },
        },
      });
    if (
      (await db.emailJob.count({ where: { status: "PROCESSING" } })) >=
      limit("MAX_CONCURRENT_EMAIL_JOBS", 1)
    )
      return;
    const q = await quota(db);
    const due = await db.emailJob.findMany({
      where: { status: "QUEUED", scheduledAt: { lte: new Date() } },
      orderBy: { scheduledAt: "asc" },
      take: 50,
    });
    const job = due.find(
      (j) => recipients(j).length <= Math.min(q.daily, q.minute),
    );
    if (!job) return;
    return db.emailJob.update({
      where: { id: job.id, status: "QUEUED" },
      data: {
        status: "PROCESSING",
        attempts: { increment: 1 },
        events: {
          create: {
            status: "PROCESSING",
            detail: "Provider reservation",
            units: recipients(job).length,
          },
        },
      },
      include: { attachment: true },
    });
  });
}
export function retry(error: any, attempt: number) {
  if (error instanceof ResendError) return attempt <= 3 && error.transient;
  return (
    attempt <= 3 &&
    ((error?.responseCode >= 400 && error?.responseCode < 500) ||
      ["ECONNECTION", "EDNS"].includes(error?.code) ||
      (error?.command === "CONN" && error?.code === "ETIMEDOUT"))
  );
}
type Send = (
  options: SendMailOptions,
) => Promise<{ messageId: string; response: string; rejected: unknown[] }>;
export async function processOne(send: Send = sendViaProvider) {
  const j = await claim();
  if (!j) return false;
  let status = "ACCEPTED",
    detail = "",
    messageId: string | undefined;
  try {
    const admin = await prisma.user.findFirst({
      where: { id: j.adminId, role: "ADMIN", isActive: true },
    });
    if (
      !admin ||
      (
        await prisma.emailConfiguration.findUnique({
          where: { workflow: j.workflow },
        })
      )?.enabled === false
    )
      fail("Workflow or admin disabled");
    restrictStaging(recipients(j), j.category === "MARKETING");
    await eligible(prisma, recipients(j), j.category === "MARKETING");
    const attachments: NonNullable<SendMailOptions["attachments"]> = [];
    if (j.applicationId && j.category !== "TEST") {
      const application = await prisma.application.findUniqueOrThrow({
        where: { id: j.applicationId },
        include: { user: true },
      });
      if (application.user.email.toLowerCase() !== j.recipient)
        fail("Application recipient changed");
    }
    if (j.attachment)
      attachments.push({
        filename: "notes.txt",
        content: Buffer.from(j.attachment.content),
        contentType: "text/plain",
      });
    if (j.certificateId) {
      const c = await prisma.certificate.findUniqueOrThrow({
        where: { certificateId: j.certificateId },
        include: {
          enrollment: {
            include: { user: { include: { profile: true } }, internship: true },
          },
        },
      });
      if (
        c.revoked ||
        c.enrollment.user.email.toLowerCase() !== j.recipient ||
        recipients(j).length !== 1
      )
        fail("Certificate no longer valid");
      attachments.push({
        filename: c.certificateId + ".pdf",
        content: await certificatePdf(prisma, c, webOrigin()),
      });
    }
    const info = await send({
      from: { name: company, address: j.sender },
      replyTo: j.replyTo,
      to: j.recipient,
      envelope: { from: j.sender, to: [j.recipient] },
      subject: j.subject,
      html: j.html,
      text: j.text,
      cc: (j.copies as { cc: string[]; bcc: string[] }).cc,
      bcc: (j.copies as { cc: string[]; bcc: string[] }).bcc,
      attachments,
      messageId: "<" + j.id + "@yasindigitalsolutions.space>",
    });
    messageId = info.messageId;
    detail =
      (send === sendViaProvider ? providerName() : "mock") +
      " " +
      (info.response.match(/^\d{3}/)?.[0] || "accepted") +
      " · " +
      info.rejected.length +
      " rejected";
    if (info.rejected.length) detail += " (partial acceptance, review copies)";
  } catch (e: any) {
    status = retry(e, j.attempts) ? "QUEUED" : "FAILED";
    detail =
      e instanceof ResendError
        ? e.httpStatus
          ? "Resend HTTP " + e.httpStatus
          : "Resend submission unconfirmed"
        : e?.status === 400
          ? e.message
          : e?.responseCode
            ? "SMTP " + Number(e.responseCode)
            : "Submission unconfirmed. Check provider before retry.";
  }
  await prisma.emailJob.update({
    where: { id: j.id, status: "PROCESSING", attempts: j.attempts },
    data: {
      status,
      messageId,
      sentAt: status === "ACCEPTED" ? new Date() : undefined,
      scheduledAt:
        status === "QUEUED"
          ? new Date(Date.now() + 60000 * 2 ** (j.attempts - 1))
          : undefined,
      events: { create: { status, detail } },
    },
  });
  return true;
}
let timer: NodeJS.Timeout | undefined,
  active: Promise<void> | undefined,
  lastPoll = 0;
export function healthy() {
  return !!timer && Date.now() - lastPoll < 120000;
}
export function startMailWorker() {
  if (timer || process.env.EMAIL_WORKER_ENABLED !== "true") return;
  const tick = () => {
    if (active) return;
    active = (async () => {
      checkConfiguration();
      if (
        isStaging() &&
        !address.safeParse(process.env.STAGING_TEST_RECIPIENT).success
      )
        fail("Staging recipient required");
      await Promise.allSettled(
        Array.from(
          { length: Math.min(10, limit("MAX_CONCURRENT_EMAIL_JOBS", 1)) },
          () => processOne(),
        ),
      ).then((results) => {
        if (results.every((r) => r.status === "fulfilled"))
          lastPoll = Date.now();
      });
    })()
      .catch(() => {
        lastPoll = 0;
      })
      .finally(() => {
        active = undefined;
      });
  };
  timer = setInterval(tick, 5000);
  tick();
}
export async function stopMailWorker() {
  clearInterval(timer);
  timer = undefined;
  await active;
}
