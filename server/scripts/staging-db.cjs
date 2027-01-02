// Run locally from server/. No production mode or automatic branch creation.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { PrismaClient, Prisma } = require("@prisma/client");
const { readFileSync } = require("node:fs");
const project = process.env.NEON_PROJECT_ID;
const fingerprint = (s) =>
  require("node:crypto").createHash("sha256").update(s).digest("hex");
const production =
  "ba3d5ab1deacf8e5f1e7c1ecfc7bb86c744e5708e9e53d825ef116256fa20923";
const env = process.env;
async function metadata(path) {
  const r = await fetch(
    "https://console.neon.tech/api/v2/projects/" + project + path,
    {
      headers: { Authorization: "Bearer " + env.NEON_API_KEY },
      redirect: "error",
    },
  );
  assert(r.ok);
  return r.json();
}
function checkTarget(branch, endpoint, raw, expectedProject = project) {
  assert(Object.hasOwn(branch, "default") || Object.hasOwn(branch, "primary"));
  assert(
    branch.name === "yds-email-staging" &&
      fingerprint(branch.id) !== production &&
      /^br-[a-z0-9-]+$/.test(branch.id),
  );
  assert(
    branch.project_id === expectedProject &&
      !branch.parent_id &&
      branch.current_state === "ready" &&
      !branch.default &&
      !branch.primary,
  );
  assert(
    endpoint.branch_id === branch.id &&
      endpoint.project_id === expectedProject &&
      endpoint.type === "read_write",
  );
  const u = new URL(raw);
  assert(
    /^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(endpoint.host) &&
      !endpoint.host.includes("-pooler"),
  );
  assert(
    u.protocol === "postgresql:" &&
      u.hostname === endpoint.host &&
      u.pathname === "/neondb" &&
      (!u.port || u.port === "5432"),
  );
  assert(
    u.username &&
      u.password &&
      !u.hash &&
      u.searchParams.get("sslmode") === "require",
  );
  assert(
    [...u.searchParams.keys()].every(
      (k) =>
        ["sslmode", "channel_binding"].includes(k) &&
        u.searchParams.getAll(k).length === 1,
    ),
  );
}
function prisma(args) {
  const run = spawnSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), ...args],
    {
      env: {
        ...env,
        NEON_API_KEY: "",
        ADMIN_PASSWORD: "",
        DATABASE_URL: env.STAGING_DIRECT_URL,
      },
      stdio: "ignore",
    },
  );
  assert(run.status === 0);
}
async function run() {
  assert(
    project &&
      fingerprint(project) ===
        "90286aa5367371d384dfdb0692833d5338ae784044c6bb0ef180e000e6d186e9",
  );
  const action = process.argv[2];
  assert(["inspect", "apply", "verify", "admin"].includes(action));
  assert(
    !env.DATABASE_URL &&
      !env.SMTP_PASS &&
      env.EMAIL_WORKER_ENABLED === "false" &&
      env.NEON_API_KEY,
  );
  const id = env.STAGING_BRANCH_ID;
  assert(/^br-[a-z0-9-]+$/.test(id) && fingerprint(id) !== production);
  const { branch } = await metadata("/branches/" + id);
  assert(branch.id === id);
  const { endpoints } = await metadata("/branches/" + id + "/endpoints");
  const endpoint = endpoints.find((e) => e.type === "read_write");
  checkTarget(branch, endpoint, env.STAGING_DIRECT_URL);
  console.log("Verified Neon staging root and direct endpoint");
  const db = new PrismaClient({ datasourceUrl: env.STAGING_DIRECT_URL });
  try {
    const [identity] = await db.$queryRawUnsafe(
      "SELECT current_database() AS name",
    );
    assert(identity.name === "neondb");
    const tables = await db.$queryRawUnsafe(
      "SELECT tablename,tableowner=current_user AS owned FROM pg_tables WHERE schemaname='public'",
    );
    const models = Prisma.dmmf.datamodel.models.map((m) => m.dbName || m.name);
    const mail = models.filter((t) => t.startsWith("Email"));
    assert(mail.length === 9);
    const base = models.filter((t) => !mail.includes(t));
    assert(base.every((t) => tables.some((r) => r.tablename === t && r.owned)));
    assert(tables.every((r) => models.includes(r.tablename) && r.owned));
    const roles = await db.$queryRawUnsafe(
      'SELECT unnest(enum_range(NULL::public."Role"))::text AS r',
    );
    assert.deepEqual(
      roles.map((x) => x.r),
      ["ADMIN", "EMPLOYEE", "INTERN"],
    );
    if (action !== "verify") {
      for (const { tablename } of tables) {
        const [row] = await db.$queryRawUnsafe(
          'SELECT EXISTS(SELECT 1 FROM public."' +
            tablename +
            '") AS populated',
        );
        assert(!row.populated);
      }
      console.log(
        "All public tables empty, owners and Role checked, no migration history",
      );
    }
    if (action === "inspect" || action === "apply") {
      assert(tables.length === base.length);
      if (action === "inspect") return;
      assert(env.CONFIRM_STAGE === id);
      const sql = readFileSync("../docs/email.sql", "utf8");
      assert(sql.startsWith("BEGIN;") && sql.trim().endsWith("COMMIT;"));
      prisma([
        "db",
        "execute",
        "--schema",
        "prisma/schema.prisma",
        "--file",
        "../docs/email.sql",
      ]);
    }
    prisma([
      "migrate",
      "diff",
      "--from-schema-datasource",
      "prisma/schema.prisma",
      "--to-schema-datamodel",
      "prisma/schema.prisma",
      "--exit-code",
    ]);
    const security = await db.$queryRawUnsafe(
      "SELECT tablename,rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'Email%'",
    );
    assert(
      mail.every((t) =>
        security.some((r) => r.tablename === t && r.rowsecurity),
      ),
    );
    const [policies] = await db.$queryRawUnsafe(
      "SELECT count(*)::int AS n FROM pg_policies WHERE schemaname='public' AND tablename LIKE 'Email%'",
    );
    assert(policies.n === 0);
    console.log(
      "Prisma schema matches, 9 mail tables have RLS and no browser policies",
    );
    if (action === "admin") {
      assert(
        env.CONFIRM_STAGE === id &&
          env.ADMIN_PASSWORD?.length >= 24 &&
          Buffer.byteLength(env.ADMIN_PASSWORD) <= 72,
      );
      await db.user.create({
        data: {
          email: "admin@yds-staging.invalid",
          role: "ADMIN",
          passwordHash: await require("bcryptjs").hash(env.ADMIN_PASSWORD, 12),
          profile: { create: { fullName: "Staging Admin" } },
        },
      });
      console.log("Synthetic staging administrator created");
    }
  } finally {
    await db.$disconnect();
  }
}
module.exports = { checkTarget };
if (require.main === module)
  run().catch(() => {
    console.error(
      "Stopped at staging verification or database operation. Inspect branch metadata and schema before retrying.",
    );
    process.exitCode = 1;
  });
