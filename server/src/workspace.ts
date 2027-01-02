import { Router } from "express";
import { Prisma, WorkspaceTeam, WorkspaceInvite } from "@prisma/client";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { requireAuth, requireRole, AuthedRequest } from "./auth";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { createAcademySupabaseClient } from "./academySupabase";
import rateLimit from "express-rate-limit";

type Tx = Prisma.TransactionClient;
const pending = "PENDING_ADMIN_REVIEW",
  waiting = "PENDING_VERIFICATION";
const found = "Existing YDS Record Found",
  missing = "No Matching YDS Registration Found",
  review = "Record Found - Eligibility Review Required";
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
function fail(message: string, status = 409): never {
  throw Object.assign(new Error(message), { status });
}
const audit = (tx: Tx, userId: string, action: string, detail?: string) =>
  tx.auditLog.create({
    data: { userId, action: "WORKSPACE_" + action, detail },
  });
const academy = createAcademySupabaseClient(
  process.env.ACADEMY_SUPABASE_URL,
  process.env.ACADEMY_SUPABASE_SERVICE_ROLE_KEY,
);
const profile = { select: { fullName: true } };
const proof = { select: { verifiedAt: true, email: true } };
const account = {
  select: { id: true, email: true, profile, proof, isActive: true },
};
type Identity = {
  email: string;
  proof: { email: string; verifiedAt: Date | null } | null;
};
const verified = (u: Identity, email: string) =>
  u.email === email && u.proof?.email === email && !!u.proof.verifiedAt;

export async function registration(
  tx: Tx,
  userId: string,
  team: WorkspaceTeam,
) {
  const records: {
    source: string;
    id: string;
    status: string;
    internshipId?: string;
  }[] = [];
  const scope = { userId, internshipId: team.internshipId ?? undefined };
  const select = { id: true, status: true, internshipId: true };
  const enrollments = await tx.enrollment.findMany({ where: scope, select });
  const apps = await tx.application.findMany({ where: scope, select });
  for (const e of enrollments) records.push({ ...e, source: "Enrollment" });
  for (const a of apps) records.push({ ...a, source: "Application" });
  if (
    !team.internshipId &&
    (process.env.ACADEMY_SUPABASE_URL ||
      process.env.ACADEMY_SUPABASE_SERVICE_ROLE_KEY)
  ) {
    if (!academy.configured) fail("Academy lookup unavailable", 503);
    for (const source of [
      "academy_enrollments",
      "academy_internship_enrollments",
    ]) {
      const rows = await academy
        .db<{ id: string; status: string }[]>(
          source,
          "select=id,status&student_id=eq." + encodeURIComponent(userId),
          { signal: AbortSignal.timeout(3000) },
        )
        .catch(() => fail("Academy lookup unavailable", 503));
      for (const r of rows)
        records.push({ source, id: r.id, status: r.status });
    }
  }
  const eligible =
    records.some(
      (r) =>
        r.status.toUpperCase() === "ACTIVE" &&
        !apps.some(
          (a) => a.internshipId === r.internshipId && a.status === "REJECTED",
        ),
    ) ||
    apps.some(
      (a) =>
        a.status === "APPROVED" &&
        !enrollments.some(
          (e) => e.internshipId === a.internshipId && e.status !== "ACTIVE",
        ),
    );
  return {
    records,
    match: eligible ? found : records.length ? review : missing,
  };
}
function valid(i: WorkspaceInvite & { team: WorkspaceTeam }) {
  return (
    i.team.active &&
    !i.revokedAt &&
    i.expiresAt > new Date() &&
    (!i.maxUses || i.uses < i.maxUses)
  );
}
export const workspace = Router(),
  management = Router();
workspace.use(requireAuth);
management.use(requireAuth, requireRole("ADMIN"));
type Handler = (tx: Tx, id: string, r: AuthedRequest) => Promise<unknown>;
const run = (fn: Handler) =>
  asyncHandler<AuthedRequest>(async (r, res) => {
    const id = r.user!.id;
    const data = await prisma.$transaction(
      async (tx) => {
        const actor = await tx.user.findFirst({
          where: { id, isActive: true, role: r.user!.role },
        });
        if (!actor) fail("Account unavailable", 403);
        return fn(tx, id, r);
      },
      { isolationLevel: "Serializable", timeout: 12000 },
    );
    res.set("Cache-Control", "no-store").json(data);
  });
const throttle = (limit: number) =>
  rateLimit({
    windowMs: 900000,
    limit,
    keyGenerator: (r: AuthedRequest) => r.user!.id,
    handler: asyncHandler<AuthedRequest>(async (r, res) => {
      await audit(prisma, r.user!.id, "RATE_LIMIT");
      res.status(429).json({ error: "Try again later" });
    }),
  });
workspace.use("/join", throttle(50));
management.get(
  "/pending",
  run(async (tx) => {
    const rows = await tx.workspaceRequest.findMany({
      where: { status: { in: [pending, waiting] } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        team: { select: { name: true } },
        user: { select: { profile } },
      },
    });
    return rows.map(({ user, ...q }) => ({
      ...q,
      name: user.profile?.fullName,
    }));
  }),
);
workspace.post(
  ["/join/request", "/join/validate-code"],
  throttle(15),
  asyncHandler<AuthedRequest>(async (r, res, next) => {
    await audit(prisma, r.user!.id, "CODE_ATTEMPT");
    next();
  }),
  run(async (tx, userId, r) => {
    const { code } = z
      .object({ code: z.string().trim().max(80) })
      .strict()
      .parse(r.body);
    const invite = await tx.workspaceInvite.findUnique({
      where: { hash: hash(code.toUpperCase()) },
      include: { team: true },
    });
    if (!invite || !valid(invite)) {
      await audit(tx, userId, "INVALID_CODE");
      return { valid: false };
    }
    if (r.path.endsWith("validate-code")) return { valid: true };
    const { teamId, team } = invite;
    const u = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: { proof, profile },
    });
    if (
      await tx.workspaceMembership.findFirst({
        where: { userId, teamId, removedAt: null },
      })
    )
      fail("Already a member");
    const check = await registration(tx, userId, team);
    const status = verified(u, u.email) ? pending : waiting;
    const q = await tx.workspaceRequest.create({
      data: {
        teamId,
        userId,
        inviteId: invite.id,
        email: u.email,
        status,
        ...check,
      },
    });
    await audit(tx, userId, "SUBMITTED", q.id);
    await audit(tx, userId, "MATCH", q.id + " " + check.match);
    const admins = await tx.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { id: true },
    });
    await tx.notification.createMany({
      data: admins.map((a) => ({
        userId: a.id,
        title: "Workspace request",
        body:
          (u.profile?.fullName || u.email) +
          " · " +
          team.name +
          " /admin/workspace/requests#" +
          q.id,
      })),
    });
    return { valid: true, status };
  }),
);
workspace.post(
  "/join/verify",
  throttle(8),
  run(async (tx, userId, r) => {
    const { token } = z
      .object({ token: z.string().trim().max(100) })
      .strict()
      .parse(r.body);
    const { email } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const ok = await tx.workspaceProof.updateMany({
      where: {
        userId,
        email,
        digest: hash(token),
        expiresAt: { gt: new Date() },
      },
      data: { digest: null, verifiedAt: new Date() },
    });
    await audit(tx, userId, ok.count ? "EMAIL_VERIFIED" : "INVALID_PROOF");
    if (ok.count)
      await tx.workspaceRequest.updateMany({
        where: { userId, email, status: waiting },
        data: { status: pending },
      });
    return { verified: !!ok.count };
  }),
);
workspace.get(
  ["/join/my-requests", "/join/status/:id"],
  run(async (tx, userId, r) => {
    const rows = await tx.workspaceRequest.findMany({
      where: { userId, id: r.params.id },
      select: {
        id: true,
        status: true,
        createdAt: true,
        reviewedAt: true,
        reason: true,
        email: true,
        user: account,
        team: { select: { name: true, active: true } },
        membership: { select: { removedAt: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const list = rows.map(({ user, email, ...q }) => ({
      ...q,
      emailVerified: verified(user, email),
    }));
    return r.params.id ? (list[0] ?? fail("Request unavailable", 404)) : list;
  }),
);
workspace.get(
  "/teams",
  run(async (tx, userId) => {
    const rows = await tx.workspaceMembership.findMany({
      where: { userId, removedAt: null, team: { active: true } },
      include: { team: true, user: account, request: true },
    });
    return rows
      .filter((m) => verified(m.user, m.request.email))
      .map((m) => ({ id: m.teamId, name: m.team.name }));
  }),
);
const chat = run(async (tx, userId, r) => {
  const teamId = r.params.id;
  const m = await tx.workspaceMembership.findFirst({
    where: { teamId, userId, removedAt: null, team: { active: true } },
    include: { user: account, request: true },
  });
  if (!m || !verified(m.user, m.request.email)) {
    await audit(prisma, userId, "CHAT_DENIED");
    fail("Membership required", 403);
  }
  if (r.method === "POST") {
    const body = z.string().trim().min(1).max(2000).parse(r.body.body);
    await tx.workspaceMessage.create({ data: { teamId, userId, body } });
  }
  return (
    await tx.workspaceMessage.findMany({
      where: { teamId },
      take: 60,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        body: true,
        createdAt: true,
        user: { select: { profile } },
      },
    })
  ).reverse();
});
workspace.route("/teams/:id/messages").get(chat).post(chat);

management.get(
  "/teams",
  run((tx) => tx.workspaceTeam.findMany()),
);
const positive = z.number().int().positive().max(1000000).nullable();
management.post(
  "/teams",
  run((tx, id, r) =>
    tx.workspaceTeam.create({
      data: z
        .object({
          name: z.string().trim().min(1).max(80),
          capacity: positive,
          internshipId: z.string().min(1).nullable(),
        })
        .strict()
        .parse(r.body),
    }),
  ),
);
management.patch(
  "/teams/:id",
  run((tx, id, r) =>
    tx.workspaceTeam.update({
      where: { id: r.params.id },
      data: { active: z.boolean().parse(r.body.active) },
    }),
  ),
);
management.get(
  "/invitations",
  run((tx) =>
    tx.workspaceInvite.findMany({
      select: {
        id: true,
        label: true,
        team: true,
        expiresAt: true,
        uses: true,
        maxUses: true,
        revokedAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ),
);
management.post(
  "/invitations",
  run(async (tx, createdBy, r) => {
    const b = z
      .object({
        teamId: z.string(),
        expiresAt: z.coerce.date().min(new Date()),
        maxUses: positive,
        replace: z.string().optional(),
      })
      .strict()
      .parse(r.body);
    const { teamId, expiresAt, maxUses } = b;
    await tx.workspaceTeam.findFirstOrThrow({
      where: { id: teamId, active: true },
    });
    if (b.replace) {
      await tx.workspaceInvite.update({
        where: { id: b.replace, teamId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await audit(tx, createdBy, "REVOKED", b.replace);
    }
    const code = "YDS-" + randomBytes(16).toString("hex").toUpperCase();
    const i = await tx.workspaceInvite.create({
      data: {
        teamId,
        createdBy,
        hash: hash(code),
        label: "YDS-…" + code.slice(-8),
        expiresAt,
        maxUses,
      },
    });
    await audit(tx, createdBy, "GENERATED", i.id);
    return { code };
  }),
);
management.patch(
  "/invitations/:id/revoke",
  run(async (tx, id, r) => {
    await tx.workspaceInvite.update({
      where: { id: r.params.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await audit(tx, id, "REVOKED", r.params.id);
    return { ok: true };
  }),
);
management.get(
  ["/requests", "/requests/:id"],
  run(async (tx, id, r) => {
    const rows = await tx.workspaceRequest.findMany({
      where: { id: r.params.id },
      orderBy: { createdAt: "desc" },
      include: {
        team: true,
        user: account,
        invite: {
          select: {
            label: true,
            expiresAt: true,
            revokedAt: true,
            maxUses: true,
            uses: true,
          },
        },
        membership: true,
      },
    });
    const list = rows.map(({ user, ...q }) => ({
      ...q,
      name: user.profile?.fullName,
      active: user.isActive,
      emailVerified: verified(user, q.email),
    }));
    if (!r.params.id) return list;
    const q = list[0] ?? fail("Unavailable", 404);
    const history = await tx.workspaceRequest.findMany({
      where: { userId: q.userId, teamId: q.teamId, id: { not: q.id } },
      select: { status: true, createdAt: true, membership: true },
    });
    return { ...q, history, current: await registration(tx, q.userId, q.team) };
  }),
);
management.post(
  "/requests/:id/:action",
  run(async (tx, id, r) => {
    const q = await tx.workspaceRequest.findUniqueOrThrow({
      where: { id: r.params.id },
      include: { user: account, invite: { include: { team: true } } },
    });
    const { userId, teamId, email, invite } = q;
    const { action } = r.params;
    const where = { id: q.id };
    const decision = { reviewedBy: id, reviewedAt: new Date() };
    if (id === userId) fail("Independent review required", 403);
    if (action === "note") {
      await tx.workspaceRequest.update({
        where,
        data: { note: z.string().trim().max(2000).parse(r.body.note) },
      });
    } else if (action === "remove") {
      await tx.workspaceMembership.update({
        where: { requestId: q.id, removedAt: null },
        data: { removedAt: new Date() },
      });
    } else {
      if (![pending, waiting].includes(q.status)) fail("Already reviewed");
      if (action === "request-verification") {
        if (!q.user.isActive || q.user.email !== email) fail("Account changed");
        const digest = z
          .string()
          .regex(/^[0-9a-f]{64}$/)
          .parse(r.body.digest);
        const prev = await tx.workspaceProof.findUnique({ where: { userId } });
        if (prev && Date.now() - prev.sentAt.getTime() < 60000)
          fail("Wait one minute before resending", 429);
        const data = {
          email,
          digest,
          sentAt: new Date(),
          expiresAt: new Date(Date.now() + 900000),
        };
        await tx.workspaceProof.upsert({
          where: { userId },
          create: { userId, ...data },
          update: data,
        });
        await tx.workspaceRequest.update({ where, data: { status: waiting } });
      } else if (action === "reject") {
        const reason = z.string().trim().min(1).max(500).parse(r.body.reason);
        await tx.workspaceRequest.update({
          where,
          data: { ...decision, status: "REJECTED", reason },
        });
      } else if (action === "approve") {
        if (
          q.status !== pending ||
          !q.user.isActive ||
          !verified(q.user, email) ||
          teamId !== invite.teamId ||
          !valid(invite)
        )
          fail("Verify account, invitation and team");
        const check = await registration(tx, userId, invite.team);
        if (check.match !== found) fail("Eligible registration required");
        const count = await tx.workspaceMembership.count({
          where: { teamId, removedAt: null },
        });
        if (invite.team.capacity && count >= invite.team.capacity)
          fail("Team full");
        await tx.workspaceInvite.update({
          where: {
            id: invite.id,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            uses: invite.uses,
          },
          data: { uses: { increment: 1 } },
        });
        await tx.workspaceMembership.create({
          data: { teamId, userId, requestId: q.id, approvedBy: id },
        });
        await tx.workspaceRequest.update({
          where,
          data: { ...decision, status: "APPROVED" },
        });
      } else fail("Unknown action", 404);
    }
    await audit(tx, id, action.toUpperCase(), q.id);
    return { ok: true };
  }),
);
workspace.post(
  "/join/cancel/:id",
  run(async (tx, userId, r) => {
    await tx.workspaceRequest.update({
      where: { id: r.params.id, userId, status: { in: [pending, waiting] } },
      data: { status: "CANCELLED" },
    });
    await audit(tx, userId, "CANCELLED", r.params.id);
    return { ok: true };
  }),
);
