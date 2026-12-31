import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { schedule, defaults, createExperienceRoutes } from "../src/experience";
import { prisma } from "../src/db";
test("Schedule requires unique keys, explicit offsets, public targets and valid ranges", () => {
  const e = defaults[0];
  assert.equal(Date.parse(e.start), Date.parse("2026-12-31T18:30:00.000Z"));
  assert.equal(schedule.safeParse([e, e]).success, false);
  for (const props of [
    { routes: ["/admin"] },
    { priority: 101 },
    { start: "2027-01-01T00:00:00" },
    { end: e.start },
    { theme: "unknown" },
  ])
    assert.equal(schedule.safeParse([{ ...e, ...props }]).success, false);
});
test("Experience API conceals drafts, restricts edits and rejects stale saves", async (t) => {
  const app = express();
  const revision = new Date();
  const { experience, manage } = createExperienceRoutes({
    findUnique: async () => ({
      updatedAt: revision,
      value: [{ ...defaults[0], enabled: false }],
    }),
    updateMany: async () => ({ count: 0 }),
  } as unknown as typeof prisma.siteSetting);
  app.use(express.json());
  app.use("/public", experience);
  app.use(
    "/manage",
    (req, res, next) => {
      Object.assign(req, { user: { role: req.header("role") } });
      next();
    },
    manage,
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const root = "http://127.0.0.1:" + addr.port;
  const result = await fetch(root + "/public");
  assert.equal(result.headers.get("cache-control"), "no-store");
  const data = (await result.json()) as any;
  assert.deepEqual(data.events, []);
  assert.equal(typeof data.now, "number");
  assert.ok(!("revision" in data));
  for (const role of ["INTERN", "EMPLOYEE", "ADMIN"]) {
    const headers = { role, "Content-Type": "application/json" };
    assert.equal(
      (await fetch(root + "/manage", { headers })).status,
      role === "ADMIN" ? 200 : 403,
    );
    const put = await fetch(root + "/manage", {
      method: "PUT",
      headers,
      body: JSON.stringify({
        events: defaults,
        revision: new Date(0).toISOString(),
      }),
    });
    assert.equal(put.status, role === "ADMIN" ? 409 : 403);
  }
});
