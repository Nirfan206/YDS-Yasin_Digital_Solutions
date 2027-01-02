import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import jwt from "jsonwebtoken";
import { adminRouter } from "../src/admin";
import { prisma as db } from "../src/db";
import { render, smtp, message, mailbox, company } from "../src/mail";
import { retry, processOne, startMailWorker, stopMailWorker } from "../src/mailWorker";

test("the API starts at most one email poller and can restart it", async (t) => {
  const original = process.env;
  // An empty host keeps the immediate tick away from SMTP and the database.
  process.env = { ...original, SMTP_HOST: "", EMAIL_WORKER_ENABLED: "false" };
  const intervals = t.mock.method(globalThis, "setInterval");
  try {
    startMailWorker();
    assert.equal(intervals.mock.callCount(), 0);
    process.env.EMAIL_WORKER_ENABLED = "true";
    startMailWorker();
    startMailWorker();
    assert.equal(intervals.mock.callCount(), 1);
    await stopMailWorker();
    startMailWorker();
    assert.equal(intervals.mock.callCount(), 2);
  } finally {
    await stopMailWorker();
    process.env = original;
  }
});

test("SMTP configuration fails closed", () => {
  assert.throws(() => smtp({}));
  const env = {
    SMTP_HOST: "example.invalid",
    SMTP_PORT: "465",
    SMTP_SECURE: "true",
    SMTP_USER: mailbox,
    SMTP_PASS: "test",
    MAIL_FROM_EMAIL: mailbox,
    MAIL_REPLY_TO: mailbox,
    MAIL_FROM_NAME: company,
  };
  assert.throws(() => smtp({ ...env, SMTP_USER: "other@example.org" }));
  smtp(env).close();
});
test("template escaping, HTML allowlist and text fallback", () => {
  const out = render(
    "Hello {{name}}",
    "**Welcome** {{name}} <script>alert(1)</script> [link](javascript:bad)",
    { name: "<img src=x>" },
  );
  assert.doesNotMatch(out.html, /<img|<script|javascript:/);
  assert.match(out.html, /<strong>Welcome/);
  assert.match(out.text, /Welcome/i);
  assert.throws(() => render("{{name}}", "hello", { name: "a\nb" }));
});
const base = {
  id: randomUUID(),
  workflow: "Custom",
  to: "student@example.org",
  subject: "Welcome",
  body: "Hi",
  confirmed: true,
};
test("sender, recipient and attachment validation", () => {
  assert.ok(message.safeParse(base).success);
  for (const change of [
    { to: "invalid" },
    { from: "spoof@example.org" },
    { adminId: "abc" },
    { attachment: { path: "file" } },
    { attachment: "\0" },
  ])
    assert.equal(message.safeParse({ ...base, ...change }).success, false);
});
test("only bounded temporary retries", () => {
  assert.ok(retry({ responseCode: 451 }, 3));
  assert.ok(!retry({ responseCode: 451 }, 4));
  assert.ok(!retry({ responseCode: 550 }, 1));
  assert.ok(!retry({ code: "ETIMEDOUT", command: "DATA" }, 1));
});

test(
  "isolated PostgreSQL workflow and mock SMTP",
  { skip: process.env.YDS_MAIL_TEST !== "local" },
  async (t) => {
    assert.match(
      process.env.DATABASE_URL || "",
      /^postgresql:\/\/postgres@127\.0\.0\.1:55817\/postgres/,
    );
    assert.equal(await db.user.count(), 0, "Use an empty disposable database");
    process.env.JWT_SECRET = randomUUID();
    process.env.EMAIL_PUBLIC_API_URL = "https://example.invalid";
    const app = express();
    app.use(express.json(), adminRouter);
    app.use(((err: any, _req: any, res: any, _next: any) =>
      res
        .status(err.status || 400)
        .json({ error: err.message })) as express.ErrorRequestHandler);
    const server = app.listen(0, "127.0.0.1");
    t.after(async () => {
      server.close();
      await db.$disconnect();
    });
    await new Promise((resolve) =>
      server.once("listening", () => resolve(true)),
    );
    const url = "http://127.0.0.1:" + (server.address() as any).port;
    const user = (email: string, role: "INTERN" | "ADMIN") =>
      db.user.create({
        data: {
          email,
          role,
          profile: {
            create: {
              fullName: role === "ADMIN" ? "YDS Admin" : "Test Student",
            },
          },
          passwordHash: "unused",
        },
      });
    const admin = await user("admin@example.org", "ADMIN"),
      student = await user(base.to, "INTERN");
    const request = async (path: string, body?: any, id = admin.id) => {
      const res = await fetch(url + path, {
        method: body
          ? path.startsWith("/applications")
            ? "PATCH"
            : "POST"
          : "GET",
        headers: {
          Authorization: "Bearer " + jwt.sign({ id }, process.env.JWT_SECRET!),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      return { code: res.status, data: (await res.json()) as any };
    };
    assert.equal((await request("/email", undefined, student.id)).code, 403);
    assert.equal((await request("/email")).code, 200);
    const sent: any[] = [];
    const mock = async (o: any) => {
      sent.push(o);
      return { response: "250 OK", messageId: o.messageId, rejected: [] };
    };
    for (const status of ["APPROVED", "REJECTED"]) {
      const internship = await db.internship.create({
        data: {
          title: "Engineering",
          category: "Web",
          mode: "ONLINE",
          durationMonths: 1,
          eligibility: "Any",
        },
      });
      const a = await db.application.create({
        data: { userId: student.id, internshipId: internship.id },
      });
      const path = "/applications/" + a.id,
        email = {
          ...base,
          id: randomUUID(),
          workflow: status,
          applicationId: a.id,
        };
      assert.equal(
        (await request(path, { status, email: { ...email, to: admin.email } }))
          .code,
        400,
      );
      assert.equal(
        (await db.application.findUniqueOrThrow({ where: { id: a.id } }))
          .status,
        "PENDING",
      );
      assert.equal(
        await db.enrollment.count({ where: { internshipId: internship.id } }),
        0,
      );
      const result = await request(path, { status, email });
      assert.equal(result.code, 200, JSON.stringify(result.data));
      assert.equal((await request(path, { status, email })).code, 409);
      await Promise.all([processOne(mock), processOne(mock)]);
      const job = await db.emailJob.findUniqueOrThrow({
        where: { id: email.id },
      });
      assert.equal(job.status, "ACCEPTED");
      assert.equal(job.adminId, admin.id);
    }
    assert.equal(sent.length, 2);
    const en = await db.enrollment.findFirstOrThrow();
    const c = await db.certificate.create({
      data: {
        enrollmentId: en.id,
        certificateId: "YDS-2027-1234ABCD",
        issuedById: admin.id,
      },
    });
    const cert = {
      ...base,
      id: randomUUID(),
      workflow: "Certificate",
      certificateId: c.certificateId,
    };
    const queue = (m: any) => request("/email/queue", m);
    assert.equal((await queue({ ...cert, to: admin.email })).code, 400);
    assert.equal((await queue(cert)).code, 200);
    await processOne(mock);
    assert.equal(
      sent.at(-1).attachments[0]?.content.toString("ascii", 0, 4),
      "%PDF",
    );
    assert.equal((await queue({ ...base, marketing: true })).code, 400);
    assert.equal((await request("/email/draft", base)).code, 200);
    assert.equal((await queue(base)).code, 200);
    assert.equal(await db.emailDraft.count(), 0);
    assert.ok((await queue(base)).code >= 400);
    await processOne(async () => {
      throw { responseCode: 451 };
    });
    const where = { id: base.id };
    const j = await db.emailJob.findUniqueOrThrow({ where });
    assert.equal(j.status, "QUEUED");
    assert.ok(j.scheduledAt.getTime() > Date.now());
    await db.emailJob.update({ where, data: { scheduledAt: new Date() } });
    await request("/email/suppress", { email: base.to, note: "opted out" });
    await processOne(mock);
    assert.equal(
      (await db.emailJob.findUniqueOrThrow({ where })).status,
      "FAILED",
    );
    assert.equal(sent.length, 3);
    assert.equal(
      await db.emailAuditLog.count({
        where: { actor: admin.id, action: "QUEUE" },
      }),
      4,
    );
  },
);
