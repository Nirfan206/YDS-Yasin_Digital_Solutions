import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import express from "express";
import jwt from "jsonwebtoken";
import { prisma as db } from "../src/db";
import { workspace, management } from "../src/workspace";

test(
  "public invitations require verified registration, independent approval and ongoing membership",
  { skip: process.env.WORKSPACE_INTEGRATION !== "1" },
  async (t) => {
    assert.match(process.env.DATABASE_URL || "", /@127\.0\.0\.1:/);
    process.env.JWT_SECRET = randomUUID();
    const app = express();
    app.use(express.json());
    app.use("/w", workspace);
    app.use("/a", management);
    app.use(((err: any, _r, res, _next) => {
      res
        .status(
          err.status ||
            (["P2034", "P2002"].includes(err.code)
              ? 409
              : err.name === "ZodError"
                ? 400
                : 500),
        )
        .json({ error: err.message });
    }) as express.ErrorRequestHandler);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) =>
      server.once("listening", () => resolve(true)),
    );
    t.after(async () => {
      server.close();
      await db.$disconnect();
    });
    const url = "http://127.0.0.1:" + (server.address() as any).port;
    const user = (role: "INTERN" | "ADMIN" = "INTERN") =>
      db.user.create({
        data: {
          role,
          email: randomUUID() + "@example.test",
          passwordHash: "unused",
        },
      });
    const a = await user("ADMIN"),
      b = await user("ADMIN"),
      u = await user(),
      other = await user(),
      denied = await user();
    const internship = await db.internship.create({
      data: {
        title: "QA",
        category: "test",
        mode: "ONLINE",
        durationMonths: 1,
        eligibility: "test",
      },
    });
    for (const person of [u, denied])
      await db.application.create({
        data: {
          userId: person.id,
          internshipId: internship.id,
          status: person === u ? "APPROVED" : "REJECTED",
        },
      });
    async function call(
      actor: typeof u,
      path: string,
      body?: any,
      expected = 200,
      method = body ? "POST" : "GET",
    ) {
      const res = await fetch(url + path, {
        method,
        headers: {
          Authorization:
            "Bearer " + jwt.sign({ id: actor.id }, process.env.JWT_SECRET!),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const data: any = await res.json();
      if (expected)
        assert.equal(res.status, expected, path + " " + (data.error || ""));
      return expected ? data : res.status;
    }
    const team = await call(a, "/a/teams", {
      name: randomUUID(),
      capacity: 2,
      internshipId: internship.id,
    });
    const invite = async () =>
      call(a, "/a/invitations", {
        teamId: team.id,
        expiresAt: new Date(Date.now() + 86400000),
        maxUses: 2,
      });
    const { code } = await invite();
    const join = "/w/join/request",
      validate = "/w/join/validate-code",
      chat = "/w/teams/" + team.id + "/messages";
    const mine = async (actor: typeof u) =>
      (await call(actor, "/w/join/my-requests"))[0];
    await call(u, "/a/requests", undefined, 403);
    await call(u, join, { code, email: a.email }, 400);
    assert.equal(
      (await call(u, join, { code })).status,
      "PENDING_VERIFICATION",
    );
    await call(u, join, { code }, 409);
    const q = await mine(u);
    const route = "/a/requests/" + q.id;
    await call(a, route + "/approve", {}, 409);
    await call(u, chat, undefined, 403);
    await call(other, "/w/join/status/" + q.id, undefined, 404);
    async function verify(person: typeof u) {
      const token = randomUUID(),
        digest = createHash("sha256").update(token).digest("hex");
      await call(
        a,
        "/a/requests/" + (await mine(person)).id + "/request-verification",
        { digest },
      );
      assert.equal(
        (await call(person, "/w/join/verify", { token })).verified,
        true,
      );
      assert.equal(
        (await call(person, "/w/join/verify", { token })).verified,
        false,
      );
    }
    await verify(u);
    for (const person of [other, denied]) {
      await call(person, join, { code });
      await verify(person);
      const path = "/a/requests/" + (await mine(person)).id;
      assert.equal(
        (await call(a, path)).match,
        person === other
          ? "No Matching YDS Registration Found"
          : "Record Found - Eligibility Review Required",
      );
      await call(a, path + "/approve", {}, 409);
      if (person === denied)
        await call(a, path + "/reject", { reason: "Not eligible" });
    }
    assert.equal((await mine(denied)).reason, "Not eligible");
    assert.deepEqual(
      (
        await Promise.all([a, b].map((x) => call(x, route + "/approve", {}, 0)))
      ).sort(),
      [200, 409],
    );
    assert.equal((await call(u, "/w/teams"))[0].id, team.id);
    await call(u, join, { code }, 409);
    await call(u, chat, { body: "hello" });
    assert.equal((await call(u, chat))[0].body, "hello");
    await call(other, chat, undefined, 403);
    await call(a, route + "/remove", {});
    await call(u, chat, undefined, 403);
    await call(u, chat, { body: "blocked" }, 403);
    assert.equal((await call(u, "/w/teams")).length, 0);
    await call(u, join, { code });
    const again = await mine(u);
    const i = await db.workspaceInvite.findFirstOrThrow({
      where: { teamId: team.id },
    });
    assert.equal(i.uses, 1);
    await call(a, "/a/invitations/" + i.id + "/revoke", {}, 200, "PATCH");
    await call(a, "/a/requests/" + again.id + "/approve", {}, 409);
    assert.equal((await call(u, validate, { code })).valid, false);
    const next = await invite();
    const archive = (active: boolean) =>
      call(a, "/a/teams/" + team.id, { active }, 200, "PATCH");
    await archive(false);
    assert.equal((await call(u, validate, next)).valid, false);
    await archive(true);
    await db.workspaceInvite.updateMany({
      where: { teamId: team.id },
      data: { expiresAt: new Date(0) },
    });
    assert.equal((await call(u, validate, next)).valid, false);
  },
);
