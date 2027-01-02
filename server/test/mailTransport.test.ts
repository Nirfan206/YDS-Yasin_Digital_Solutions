import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mailbox, company } from "../src/mail";
import { retry } from "../src/mailWorker";
import { sendViaProvider, checkConfiguration } from "../src/mailTransport";

const to = "qa@example.invalid",
  id = randomUUID();
const msg = {
  to,
  messageId: "<" + id + "@yasindigitalsolutions.space>",
  subject: "Test",
  html: "<p>Hello</p>",
  text: "Hello",
  attachments: [{ filename: "test.pdf", content: Buffer.from("%PDF") }],
};
function config() {
  process.env = {
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: randomUUID(),
    RESEND_FROM_EMAIL: mailbox,
    MAIL_FROM_EMAIL: mailbox,
    MAIL_FROM_NAME: company,
    MAIL_REPLY_TO: mailbox,
    STAGING_TEST_RECIPIENT: to,
    EMAIL_WORKER_ENABLED: "false",
  };
}
const original = process.env;
test.afterEach(() => {
  process.env = original;
});
test("Resend uses HTTPS, fixed sender, one recipient, stable key and inline PDF bytes", async () => {
  config();
  const calls: RequestInit[] = [];
  const mock: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api.resend.com/emails");
    calls.push(init!);
    return Response.json({ id: "accepted-id" });
  };
  for (let i = 0; i < 2; i++)
    assert.equal((await sendViaProvider(msg, mock)).messageId, "accepted-id");
  assert.equal(calls.length, 2);
  for (const req of calls) {
    assert.equal(req.method, "POST");
    assert.equal(req.redirect, "error");
    const headers = new Headers(req.headers);
    assert.equal(headers.get("Idempotency-Key"), "yds-staging/" + id);
    assert(
      headers.get("Authorization") === "Bearer " + process.env.RESEND_API_KEY,
    );
    const p = JSON.parse(String(req.body));
    assert.equal(p.from, company + " <" + mailbox + ">");
    assert.deepEqual(p.to, [to]);
    assert.equal(
      p.attachments[0].content,
      Buffer.from("%PDF").toString("base64"),
    );
    assert(!p.cc && !p.bcc && !p.attachments[0].path);
  }
});
test("disabled, unverified settings, copied recipients and Render SMTP fail closed", async () => {
  let calls = 0;
  const mock: typeof fetch = async () => {
    calls++;
    return Response.json({ id: "bad" });
  };
  for (const key of [
    "EMAIL_PROVIDER",
    "RESEND_API_KEY",
    "RESEND_FROM_EMAIL",
    "STAGING_TEST_RECIPIENT",
  ]) {
    config();
    delete process.env[key];
    await assert.rejects(sendViaProvider(msg, mock));
  }
  config();
  for (const bad of [
    { to: "other@example.invalid" },
    { cc: to },
    { bcc: to },
    { attachments: [{ path: "private" }] },
  ])
    await assert.rejects(sendViaProvider({ ...msg, ...bad }, mock));
  process.env.RESEND_FROM_EMAIL = "other@example.invalid";
  assert.throws(checkConfiguration);
  process.env.EMAIL_PROVIDER = "smtp";
  process.env.RENDER = "true";
  assert.throws(checkConfiguration, /disabled on Render/);
  assert.equal(calls, 0);
});
test("HTTP retries are bounded and never log provider bodies", async () => {
  config();
  for (const [status, name, temporary] of [
    [403, "forbidden", false],
    [429, "daily_quota_exceeded", false],
    [429, "rate_limit_exceeded", true],
    [503, "temporary", true],
    [200, "malformed", false],
  ] as const) {
    await assert.rejects(
      sendViaProvider(msg, async () =>
        Response.json({ name, message: "private-marker" }, { status }),
      ),
      (e: Error) => {
        assert(!String(e).includes("private-marker"));
        assert.equal(retry(e, 1), temporary);
        assert.equal(retry(e, 4), false);
        return true;
      },
    );
  }
  await assert.rejects(
    sendViaProvider(msg, async () => {
      throw Error("network");
    }),
    (e) => retry(e, 1),
  );
});
