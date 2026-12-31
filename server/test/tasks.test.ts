import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { prisma } from "../src/db";
import { taskAdmin, taskIntern, submission, newTask } from "../src/tasks";

test("Submission links and notes are constrained", () => {
  const body = {
    description: "Completed",
    repositoryUrl: "https://github.com/example/project",
  };
  assert.ok(
    submission.safeParse({
      ...body,
      attachments: ["data:text/plain;base64,SGk="],
    }).success,
  );
  assert.ok(
    !submission.safeParse({
      ...body,
      repositoryUrl: "https://example.com/project",
    }).success,
  );
  assert.ok(
    !submission.safeParse({
      ...body,
      attachments: ["data:text/html;base64,SGk="],
    }).success,
  );
  assert.ok(
    !submission.safeParse({
      ...body,
      attachments: ["data:text/plain;base64," + "A".repeat(33000)],
    }).success,
  );
  assert.ok(
    !newTask.safeParse({
      title: "Work",
      instructions: "Test",
      description: "Test",
      priority: "HIGH",
      resources: [],
      enrollmentIds: [],
    }).success,
  );
});
test("Assignment lifecycle enforces ownership, role and pending review", async (t) => {
  let status = "ASSIGNED",
    review = "PENDING",
    attempts = 0;
  t.mock.method(prisma, "$transaction", async (run) =>
    run({
      internshipTaskAssignment: {
        updateMany: async ({ where, data }: any) => {
          if (where.id !== "assignment") return { count: 0 };
          if (data.status === "SUBMITTED") {
            assert.equal(where.enrollment.status, "ACTIVE");
            assert.equal(where.task.isPublished, true);
            if (
              where.enrollment.userId !== "owner" ||
              !where.status.in.includes(status)
            )
              return { count: 0 };
          } else if (
            where.status !== status ||
            where.submissions.some.status !== review
          )
            return { count: 0 };
          status = data.status;
          return { count: 1 };
        },
      },
      internshipTaskSubmission: {
        create: async ({ data }: any) => {
          assert.equal(data.submittedById, "owner");
          attempts++;
          review = "PENDING";
        },
        findUnique: async () => ({ assignmentId: "assignment" }),
        update: async ({ data }: any) => {
          assert.equal(data.reviewedById, "admin");
          review = data.status;
        },
      },
    }),
  );
  const app = express();
  app.use(express.json(), (req, res, next) => {
    Object.assign(req, {
      user: { role: req.header("role"), id: req.header("user") },
    });
    next();
  });
  app.use("/me", taskIntern);
  app.use("/admin", taskAdmin);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  async function call(user: string, decision?: string) {
    const response = await fetch(
      "http://127.0.0.1:" +
        address.port +
        (decision ? "/admin/sub/review" : "/me/assignment/submit"),
      {
        method: "POST",
        headers: {
          user,
          role: user === "admin" ? "ADMIN" : "INTERN",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          decision
            ? { status: decision, feedback: "Reviewed" }
            : { description: "Work" },
        ),
      },
    );
    return response.status;
  }
  assert.equal(await call("other"), 409);
  assert.equal(await call("owner"), 201);
  assert.equal(await call("owner"), 409);
  assert.equal(await call("owner", "APPROVED"), 403);
  assert.equal(await call("admin", "CHANGES_REQUESTED"), 200);
  assert.equal(await call("owner"), 201);
  assert.equal(await call("admin", "APPROVED"), 200);
  assert.equal(await call("admin", "CHANGES_REQUESTED"), 409);
  assert.equal(await call("owner"), 409);
  assert.equal(attempts, 2);
});
