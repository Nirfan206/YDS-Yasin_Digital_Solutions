import { createHash } from "node:crypto";
const fingerprint = (value?: string) =>
  createHash("sha256")
    .update(value || "")
    .digest("hex");
// This module is specific to staging/email-system. No production fallback.
export function webOrigin() {
  const origin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
  if (
    process.env.RENDER &&
    origin === process.env.RENDER_EXTERNAL_URL &&
    /^https:\/\/yds-api-staging(?:-[a-z0-9]+)?\.onrender\.com$/.test(origin)
  )
    return origin;
  if (
    !/^https:\/\/yds-web-staging(?:-[a-z0-9]+)?\.onrender\.com$/.test(origin) &&
    !(
      !process.env.RENDER &&
      /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
    )
  ) {
    throw Error("Expected the staging web origin");
  }
  return origin;
}

export function assertStaging(env: NodeJS.ProcessEnv) {
  if (!env.RENDER) return;
  const url = URL.canParse(env.DATABASE_URL || "")
    ? new URL(env.DATABASE_URL!)
    : undefined;
  if (!url) throw Error("Invalid staging database settings");
  if (
    fingerprint(env.RENDER_SERVICE_ID) ===
      "85173b7eabc07a3040b2988f4b68410dffba4a61f1f9df93765ad48bb4d8730b" ||
    fingerprint(env.RENDER_SERVICE_ID) ===
      "7ed0ab5bb64f911467fc0c7536e2d7c62b159b0df3c6e64de91e3b3d74f684ca" ||
    env.RENDER_GIT_BRANCH !== "staging/email-system" ||
    env.RENDER_SERVICE_NAME !== "yds-api-staging" ||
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
    env.CLIENT_ORIGIN !== webOrigin() ||
    env.SITE_URL !== env.CLIENT_ORIGIN ||
    env.EMAIL_PUBLIC_API_URL !== env.RENDER_EXTERNAL_URL ||
    !/^https:\/\/yds-api-staging(?:-[a-z0-9]+)?\.onrender\.com$/.test(
      env.EMAIL_PUBLIC_API_URL || "",
    )
  )
    throw Error("Staging target verification failed");
}
