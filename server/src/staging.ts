import { createHash } from "node:crypto";

const fingerprint = (value?: string) =>
  createHash("sha256").update(value || "").digest("hex");

/**
 * Staging safeguards apply only to the dedicated Render staging API.
 * Production Render services and local development must not be forced to use
 * staging branch IDs, staging URLs, or a staging-only recipient allowlist.
 */
export function isStaging(env: NodeJS.ProcessEnv = process.env) {
  return !!env.RENDER && (
    env.RENDER_SERVICE_NAME === "yds-api-staging" ||
    env.RENDER_GIT_BRANCH === "staging/email-system"
  );
}

export function webOrigin() {
  const raw = process.env.SITE_URL || process.env.CLIENT_ORIGIN || "http://localhost:5173";
  const origin = raw.split(",")[0].trim().replace(/\/+$/, "");

  if (isStaging()) {
    if (
      !/^https:\/\/yds-web-staging(?:-[a-z0-9]+)?\.onrender\.com$/.test(origin) ||
      process.env.SITE_URL !== origin
    ) {
      throw Error("Expected the staging web origin");
    }
    return origin;
  }

  if (process.env.RENDER) {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" || parsed.origin !== origin) {
      throw Error("Expected a public HTTPS website origin");
    }
    return parsed.origin;
  }

  if (
    /^https:\/\//.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
  ) {
    return origin;
  }

  throw Error("Invalid website origin");
}

export function assertStaging(env: NodeJS.ProcessEnv) {
  if (!env.RENDER) return;

  const hasStagingSettings = !!(
    env.STAGING_BRANCH_ID ||
    env.STAGING_POOL_HOST ||
    env.RENDER_SERVICE_NAME === "yds-api-staging" ||
    env.RENDER_GIT_BRANCH === "staging/email-system"
  );

  // A normal production Render service has no staging settings and must start
  // normally. Any partial staging configuration is rejected rather than
  // silently falling back to production.
  if (!hasStagingSettings) return;

  const url = URL.canParse(env.DATABASE_URL || "")
    ? new URL(env.DATABASE_URL!)
    : undefined;

  if (!url) throw Error("Invalid staging database settings");

  if (
    !isStaging(env) ||
    env.RENDER_SERVICE_NAME !== "yds-api-staging" ||
    env.RENDER_GIT_BRANCH !== "staging/email-system" ||
    fingerprint(env.RENDER_SERVICE_ID) ===
      "85173b7eabc07a3040b2988f4b68410dffba4a61f1f9df93765ad48bb4d8730b" ||
    fingerprint(env.RENDER_SERVICE_ID) ===
      "7ed0ab5bb64f911467fc0c7536e2d7c62b159b0df3c6e64de91e3b3d74f684ca" ||
    !/^br-[a-z0-9-]+$/.test(env.STAGING_BRANCH_ID || "") ||
    fingerprint(env.STAGING_BRANCH_ID) ===
      "ba3d5ab1deacf8e5f1e7c1ecfc7bb86c744e5708e9e53d825ef116256fa20923" ||
    !/^ep-[a-z0-9-]+-pooler\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname) ||
    url.hostname !== env.STAGING_POOL_HOST ||
    url.pathname !== "/neondb" ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.searchParams.get("sslmode") !== "require" ||
    [...url.searchParams.keys()].some(
      (k) => !["sslmode", "channel_binding", "pgbouncer"].includes(k),
    ) ||
    url.hash ||
    (url.port && url.port !== "5432") ||
    env.CLIENT_ORIGIN !== originFrom(env.SITE_URL) ||
    env.SITE_URL !== env.CLIENT_ORIGIN ||
    env.EMAIL_PUBLIC_API_URL !== env.RENDER_EXTERNAL_URL ||
    !/^https:\/\/yds-api-staging(?:-[a-z0-9]+)?\.onrender\.com$/.test(
      env.EMAIL_PUBLIC_API_URL || "",
    )
  ) {
    throw Error("Staging target verification failed");
  }
}

function originFrom(value?: string) {
  return (value || "").split(",")[0].trim().replace(/\/+$/, "");
}
