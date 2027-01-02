import type { SendMailOptions } from "nodemailer";
import { address, company, fail, mailbox, restrictStaging, smtp } from "./mail";
import { isStaging } from "./staging";

export function providerName() {
  const value = process.env.EMAIL_PROVIDER;
  return value === "smtp" || value === "resend" ? value : "disabled";
}

export function checkConfiguration() {
  const env = process.env;
  const provider = providerName();
  if (provider === "disabled") fail("Select an email provider");
  if (provider === "smtp") {
    if (env.RENDER) fail("SMTP disabled on Render staging");
    smtp().close();
  } else if (
    !env.RESEND_API_KEY?.trim() ||
    env.RESEND_FROM_EMAIL !== mailbox ||
    env.MAIL_FROM_EMAIL !== mailbox ||
    env.MAIL_REPLY_TO !== mailbox ||
    env.MAIL_FROM_NAME !== company
  )
    fail("Resend configuration incomplete");
  return provider;
}

export class ResendError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly transient: boolean,
  ) {
    super("Resend submission failed");
  }
}

// No provider fallback. Never follow redirects with credentials or accept file paths.
function normalizeAddresses(value: unknown): string[] {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => {
    const raw = typeof item === "string"
      ? item
      : item && typeof item === "object" && "address" in item
        ? String((item as { address: unknown }).address)
        : "";
    return address.parse(raw);
  });
}

export async function sendViaProvider(
  options: SendMailOptions,
  request: typeof fetch = fetch,
) {
  const provider = checkConfiguration();
  if (
    typeof options.to !== "string" ||
    options.raw ||
    options.alternatives ||
    options.attachDataUrls ||
    typeof options.messageId !== "string" ||
    !/^<[a-f0-9-]{36}@yasindigitalsolutions\\.space>$/i.test(options.messageId)
  )
    fail("Invalid email envelope");

  const recipient = address.parse(options.to);
  const cc = normalizeAddresses(options.cc);
  const bcc = normalizeAddresses(options.bcc);
  if (cc.length > 5 || bcc.length > 5) fail("Too many copy recipients");
  restrictStaging([recipient, ...cc, ...bcc], false);

  const attachments = (options.attachments || []).map((a) => {
    if (!Buffer.isBuffer(a.content) || !a.filename || a.path || a.href || a.raw)
      fail("Invalid email attachment");
    return { filename: a.filename, content: a.content };
  });

  if (provider === "smtp") {
    return smtp().sendMail({
      from: { name: company, address: mailbox },
      replyTo: mailbox,
      to: recipient,
      cc: cc.length ? cc : undefined,
      bcc: bcc.length ? bcc : undefined,
      envelope: { from: mailbox, to: [recipient, ...cc, ...bcc] },
      messageId: options.messageId,
      subject: options.subject,
      html: options.html,
      text: options.text,
      attachments,
    });
  }

  const messageUuid = options.messageId.slice(1, 37);
  const payload = {
    from: company + " <" + mailbox + ">",
    reply_to: mailbox,
    to: [recipient],
    ...(cc.length ? { cc } : {}),
    ...(bcc.length ? { bcc } : {}),
    subject: options.subject,
    html: options.html,
    text: options.text,
    attachments: attachments.map((a) => ({
      filename: a.filename,
      content: a.content.toString("base64"),
    })),
  };
  const response = await request("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": "yds-email-" + (isStaging() ? "staging-" : "prod-") + messageUuid,
    },
    body: JSON.stringify(payload),
  }).catch(() => {
    throw new ResendError(0, true);
  });
  const data = (await response.json().catch(() => null)) as {
    id?: string;
    name?: string;
  } | null;
  if (!response.ok) {
    const retryable =
      response.status >= 500 ||
      response.status === 408 ||
      (response.status === 429 && data?.name === "rate_limit_exceeded") ||
      (response.status === 409 &&
        data?.name === "concurrent_idempotent_requests");
    throw new ResendError(response.status, retryable);
  }
  if (typeof data?.id !== "string" || !/^[a-z0-9_-]{1,128}$/i.test(data.id))
    throw new ResendError(0, false);
  return {
    messageId: data.id,
    response: String(response.status),
    rejected: [],
  };
}
}
