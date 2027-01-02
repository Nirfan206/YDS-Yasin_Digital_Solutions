import { isStaging, webOrigin } from "./staging";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { marked } from "marked";
import sanitize from "sanitize-html";
import { convert } from "html-to-text";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

export type DB = Prisma.TransactionClient;
export const mailbox = "info@yasindigitalsolutions.space",
  company = "Yasin Digital Solutions";
export function fail(message: string): never {
  throw Object.assign(new Error(message), { status: 400 });
}
export function smtp(env = process.env) {
  const {
      SMTP_HOST: host,
      SMTP_USER: user,
      SMTP_PASS: pass,
      SMTP_SECURE: s,
    } = env,
    port = Number(env.SMTP_PORT);
  if (
    !host ||
    !pass ||
    user !== mailbox ||
    !["true", "false"].includes(s || "") ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    env.MAIL_FROM_EMAIL !== mailbox ||
    env.MAIL_FROM_NAME !== company ||
    env.MAIL_REPLY_TO !== mailbox
  )
    fail("Check SMTP and sender configuration");
  return nodemailer.createTransport({
    host,
    port,
    secure: s === "true",
    requireTLS: true,
    auth: { user, pass },
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 15000,
    socketTimeout: 45000,
    greetingTimeout: 15000,
  });
}
export const defaults: Record<string, string[]> = {
  APPROVED: [
    "Internship Application Approved - Yasin Digital Solutions",
    "Congratulations!\n\nYour application for {{internshipTitle}} at Yasin Digital Solutions has been approved. Our team will contact you with the next steps.",
  ],
  REJECTED: [
    "Update on Your Internship Application - YDS",
    "Thank you for applying for {{internshipTitle}} at Yasin Digital Solutions. After reviewing your application, we regret to inform you that we cannot proceed with your application at this time.\n\nWe appreciate your interest and encourage you to apply for future opportunities.",
  ],
  Correction: [
    "Application update requested",
    "Please reply with the following corrections to application {{applicationId}}.",
  ],
  Interview: [
    "Interview invitation",
    "We would like to interview you for {{internshipTitle}} on {{interviewDate}} at {{interviewTime}}. Please confirm your availability.",
  ],
  Reschedule: [
    "Updated interview time",
    "Your interview is now scheduled for {{interviewDate}} at {{interviewTime}}. Please confirm.",
  ],
  Cancellation: [
    "Interview cancelled",
    "Your scheduled interview has been cancelled. We apologize for the inconvenience.",
  ],
  Joining: [
    "Joining instructions",
    "Welcome to {{internshipTitle}}. Please review the joining instructions below.",
  ],
  Completion: [
    "Internship completed",
    "Congratulations on completing {{internshipTitle}} with YDS.",
  ],
  Certificate: [
    "Your YDS internship certificate",
    "Your certificate for {{internshipTitle}} is attached. You can verify it at {{certificateUrl}}.",
  ],
  CertificateCorrection: [
    "Certificate update",
    "We have updated your certificate. Please review your details in the portal.",
  ],
  Verification: [
    "Verify your account",
    "Please sign in to your YDS account and check your profile details.",
  ],
  Security: [
    "Password reset and account security",
    "If you did not request a password reset, contact our team immediately. Never share your password.",
  ],
  Faculty: [
    "Academic partnership",
    "We would like to discuss internship opportunities for your students.",
  ],
  Client: [
    "Project update",
    "Thank you for working with Yasin Digital Solutions. Here is our latest project update.",
  ],
  Custom: ["Message from YDS", "Thank you for contacting us."],
  Announcement: [
    "YDS news",
    "We are pleased to share our latest updates with you.",
  ],
};
export async function templates(db: DB) {
  const items = await db.emailTemplate.findMany(),
    settings = await db.emailConfiguration.findMany();
  return Object.entries(defaults).map(([workflow, [subject, body]]) => ({
    workflow,
    subject,
    body:
      "Dear {{studentName}},\n\n" +
      body +
      "\n\nRegards,  \n{{adminName}}  \n{{companyName}}",
    ...items.find((t) => t.workflow === workflow),
    enabled: settings.find((t) => t.workflow === workflow)?.enabled ?? true,
  }));
}
export const address = z.string().trim().max(254).email().toLowerCase();
const copies = z.array(address).max(5).default([]);
export const template = z.object({
  workflow: z.string().refine((k) => Object.hasOwn(defaults, k)),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[^\r\n]+$/),
  body: z.string().trim().min(1).max(16000),
});
export const message = template
  .extend({
    id: z.string().uuid(),
    to: address,
    cc: copies,
    bcc: copies,
    applicationId: z.string().max(80).optional(),
    certificateId: z
      .string()
      .regex(/^YDS-\d{4}-[A-Z0-9]{8}$/)
      .optional(),
    name: z.string().max(120).optional(),
    interviewDate: z.string().max(60).optional(),
    interviewTime: z.string().max(60).optional(),
    attachment: z
      .string()
      .max(30000)
      .regex(/^[^\x00-\x08\x0b-\x1f]*$/)
      .optional(),
    scheduled: z.string().datetime().optional(),
    marketing: z.boolean().optional(),
    confirmed: z.boolean().optional(),
    test: z.boolean().optional(),
    mentorId: z.string().optional(),
  })
  .strict();
export function render(
  subject: string,
  body: string,
  values: Record<string, string>,
  url?: string,
) {
  const fill = (s: string, escape = false) =>
    s.replace(/{{(\w+)}}/g, (_, key) => {
      const v =
        (Object.hasOwn(values, key) && values[key]) || fail("Missing " + key);
      return escape
        ? v.replace(/[^a-zA-Z0-9 ]/gu, (c) => "&#" + c.codePointAt(0) + ";")
        : v;
    });
  const title = template.shape.subject.parse(fill(subject));
  const safe = sanitize(
    marked.parse(fill(body, true), { async: false, breaks: true }) as string,
    {
      allowedTags: [
        "p",
        "strong",
        "em",
        "u",
        "br",
        "ul",
        "ol",
        "li",
        "a",
        "b",
        "i",
      ],
      allowedAttributes: { a: ["href"] },
      allowedSchemes: ["https", "mailto"],
      allowProtocolRelative: false,
    },
  );
  const html =
    '<div style="max-width:600px;margin:auto;padding:24px;color:#16233c;background:white;font:16px/1.6 Arial"><strong>' +
    company +
    "</strong><hr>" +
    safe +
    "<hr>" +
    mailbox +
    (url ? ' · <a href="' + url + '">Unsubscribe</a>' : "") +
    "</div>";
  return { subject: title, html, text: convert(html) };
}
export function restrictStaging(emails: string[], marketing: boolean) {
  // The single-recipient allowlist is a staging-only safety boundary.
  // Production relies on ADMIN authorization, consent/suppression checks,
  // explicit confirmation, and provider quotas.
  if (!isStaging()) return;
  const allowed = address.safeParse(process.env.STAGING_TEST_RECIPIENT);
  if (
    marketing ||
    !allowed.success ||
    emails.length !== 1 ||
    emails[0] !== allowed.data
  )
    fail("Staging permits one verified test recipient only");
}
export async function eligible(db: DB, emails: string[], marketing: boolean) {
  if (await db.emailSuppression.count({ where: { email: { in: emails } } }))
    fail("Recipient suppressed");
  if (
    marketing &&
    (await db.emailConsent.count({ where: { email: { in: emails } } })) !==
      emails.length
  )
    fail("Marketing consent required");
}
export async function auditMail(
  db: DB,
  actor: string,
  action: string,
  target: string,
) {
  await db.emailAuditLog.create({ data: { actor, action, target } });
}
export async function prepare(
  db: DB,
  adminId: string,
  input: unknown,
  mode: "preview" | "draft" | "queue",
  decision?: { id: string; status: string },
) {
  const m = message.parse(input),
    { workflow, applicationId, certificateId, id } = m;
  const admin = await db.user.findUniqueOrThrow({
    where: { id: adminId },
    include: { profile: true },
  });
  if (admin.role !== "ADMIN" || !admin.isActive) fail("Inactive admin");
  const adminName = admin.profile?.fullName || admin.email;
  const app = applicationId
    ? await db.application.findUniqueOrThrow({
        where: { id: applicationId },
        include: { user: { include: { profile: true } }, internship: true },
      })
    : null;
  const cert = certificateId
    ? await db.certificate.findUniqueOrThrow({
        where: { certificateId },
        include: {
          enrollment: {
            include: { user: { include: { profile: true } }, internship: true },
          },
        },
      })
    : null;
  const linked = app || cert?.enrollment;
  if (cert && !cert.enrollment.user.profile?.fullName?.trim())
    fail("Certificate requires a student name");
  if (
    !!cert !== (workflow === "Certificate") ||
    cert?.revoked ||
    (cert && app) ||
    (linked && linked.user.email.toLowerCase() !== m.to)
  )
    fail("Check recipient and certificate");
  const review = ["APPROVED", "REJECTED"].includes(workflow);
  if (
    (review && !app) ||
    (decision &&
      (workflow !== decision.status ||
        applicationId !== decision.id ||
        m.test)) ||
    (review && mode === "queue" && !decision && !m.test)
  )
    fail("Use the application decision action");
  const marketing = m.marketing || workflow === "Announcement";
  const all = [m.to, ...m.cc, ...m.bcc];
  if (
    new Set(all).size !== all.length ||
    (all.length > 1 &&
      (linked || marketing || ["Verification", "Security"].includes(workflow)))
  )
    fail("Use a single recipient");
  if (mode === "queue" && !m.confirmed) fail("Confirmation required");
  if (mode === "draft") {
    const old = await db.emailDraft.findUnique({ where: { id } });
    if (old && old.adminId !== adminId) fail("Private draft");
    if (old)
      await db.emailDraft.update({ where: { id, adminId }, data: { data: m } });
    else await db.emailDraft.create({ data: { id, adminId, data: m } });
    await auditMail(db, adminId, "DRAFT", id);
    return { id };
  }
  const token = marketing && !m.test ? randomUUID() : null;
  const rendered = render(
    m.subject,
    m.body,
    {
      studentName: linked?.user.profile?.fullName || m.name || "there",
      studentEmail: m.to,
      adminName,
      companyName: company,
      applicationId: applicationId || "",
      internshipTitle: linked?.internship.title || "",
      certificateUrl: cert ? webOrigin() + "/verify/" + certificateId : "",
      interviewDate: m.interviewDate || "",
      interviewTime: m.interviewTime || "",
    },
    token ? (mode === "preview" ? "#" : unsubscribeBase() + token) : undefined,
  );
  if (mode === "preview") return { ...rendered, adminName };
  if (
    (await db.emailConfiguration.findUnique({ where: { workflow } }))
      ?.enabled === false
  )
    fail("Workflow disabled");
  if (m.test && cert) fail("Certificate delivery is owner only");
  const recipient = m.test ? address.parse(admin.email) : m.to;
  restrictStaging(m.test ? [recipient] : all, !!marketing);
  await eligible(db, m.test ? [recipient] : all, !!token);
  if (
    !m.test &&
    all.length >
      Math.min(
        Number(process.env.MAX_EMAILS_PER_MINUTE ?? 10),
        Number(process.env.MAX_DAILY_EMAILS ?? 500),
      )
  )
    fail("Recipient count exceeds configured limit");
  const job = await db.emailJob.create({
    data: {
      ...rendered,
      id: m.test ? randomUUID() : id,
      adminId,
      adminName,
      role: "ADMIN",
      recipient,
      copies: m.test ? { cc: [], bcc: [] } : { cc: m.cc, bcc: m.bcc },
      sender: mailbox,
      replyTo: mailbox,
      workflow,
      applicationId,
      certificateId,
      category: m.test
        ? "TEST"
        : marketing
          ? "MARKETING"
          : ["Custom", "Client", "Faculty"].includes(workflow)
            ? "ADMINISTRATIVE"
            : "TRANSACTIONAL",
      decisionKey: decision ? "review:" + decision.id : undefined,
      token,
      scheduledAt: m.scheduled && !m.test ? new Date(m.scheduled) : new Date(),
      attachment: m.attachment
        ? { create: { content: m.attachment } }
        : undefined,
      events: {
        create: { status: "QUEUED", detail: "Confirmed by " + adminName },
      },
    },
  });
  await auditMail(db, adminId, "QUEUE", job.id);
  if (!m.test) await db.emailDraft.deleteMany({ where: { id, adminId } });
  return { id: job.id, status: job.status };
}
function unsubscribeBase() {
  const u = new URL(
    process.env.EMAIL_PUBLIC_API_URL || fail("Set public API URL"),
  );
  if (u.protocol !== "https:" || u.username || u.password)
    fail("Invalid API URL");
  return u.origin + "/api/unsubscribe/";
}
function forWorkflow(workflow: string) {
  return (
    db: DB,
    admin: string,
    input: z.infer<typeof message>,
    decision?: { id: string; status: string },
  ) => prepare(db, admin, { ...input, workflow }, "queue", decision);
}
export const emailService = {
  sendEmail: prepare,
  sendTemplate: prepare,
  sendApplicationApproval: forWorkflow("APPROVED"),
  sendApplicationRejection: forWorkflow("REJECTED"),
  sendInterviewInvitation: forWorkflow("Interview"),
  sendCertificate: forWorkflow("Certificate"),
  sendCustomEmail: forWorkflow("Custom"),
  testConnection: () => {
    if (process.env.EMAIL_PROVIDER !== "smtp" || process.env.RENDER)
      fail("SMTP disabled");
    return smtp().verify();
  },
};
