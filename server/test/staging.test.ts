import test from "node:test";
import assert from "node:assert/strict";
import { assertStaging, isStaging } from "../src/staging";

const validStagingEnv: NodeJS.ProcessEnv = {
  RENDER: "true",
  RENDER_SERVICE_NAME: "yds-api-staging",
  RENDER_GIT_BRANCH: "staging/email-system",
  RENDER_SERVICE_ID: "srv-staging-example",
  RENDER_EXTERNAL_URL: "https://yds-api-staging.onrender.com",
  STAGING_BRANCH_ID: "br-staging-example",
  STAGING_POOL_HOST:
    "ep-dawn-morning-beunryof-pooler.c-9.us-east-2.aws.neon.tech",
  DATABASE_URL:
    "postgresql://staging_user:staging_password@ep-dawn-morning-beunryof-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require",
  CLIENT_ORIGIN: "https://yds-web-staging.onrender.com",
  SITE_URL: "https://yds-web-staging.onrender.com",
  EMAIL_PUBLIC_API_URL: "https://yds-api-staging.onrender.com",
};

test("production Render service is not subjected to staging-only checks", () => {
  const productionEnv: NodeJS.ProcessEnv = {
    RENDER: "true",
    RENDER_SERVICE_NAME: "Yasin_Digital_Solutions",
    RENDER_GIT_BRANCH: "main",
    RENDER_SERVICE_ID: "srv-production-example",
  };
  assert.equal(isStaging(productionEnv), false);
  assert.doesNotThrow(() => assertStaging(productionEnv));
});

test("dedicated staging Render service must pass all staging target checks", () => {
  assert.equal(isStaging(validStagingEnv), true);
  assert.doesNotThrow(() => assertStaging(validStagingEnv));
});

test("partial staging settings on another Render service fail closed", () => {
  const mixedEnv: NodeJS.ProcessEnv = {
    RENDER: "true",
    RENDER_SERVICE_NAME: "Yasin_Digital_Solutions",
    RENDER_GIT_BRANCH: "main",
    STAGING_BRANCH_ID: "br-staging-example",
    DATABASE_URL: validStagingEnv.DATABASE_URL,
  };
  assert.equal(isStaging(mixedEnv), false);
  assert.throws(() => assertStaging(mixedEnv), /Staging target verification failed/);
});

test("staging rejects a production database host", () => {
  const unsafeEnv = {
    ...validStagingEnv,
    STAGING_POOL_HOST: "ep-production.c-9.us-east-2.aws.neon.tech",
    DATABASE_URL:
      "postgresql://staging_user:staging_password@ep-production.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require",
  };
  assert.throws(() => assertStaging(unsafeEnv), /Staging target verification failed/);
});
