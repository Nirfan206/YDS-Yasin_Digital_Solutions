
import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { AuthedRequest, requireAuth, requireRole } from "./auth";
import { audit } from "./util";

export const aiWorkforceRouter = Router();

aiWorkforceRouter.use(requireAuth, requireRole("ADMIN"));

const agentDefinitions = [
  {
    agentKey: "business-research",
    name: "Business Research Agent",
    division: "Business & Operations",
    description: "Researches business opportunities, markets and competitors.",
  },
  {
    agentKey: "lead-generation",
    name: "Lead Generation Agent",
    division: "Business & Operations",
    description: "Finds potential customers and organizes business leads.",
  },
  {
    agentKey: "client-communication",
    name: "Client Communication Agent",
    division: "Business & Operations",
    description: "Prepares customer communication drafts.",
  },
  {
    agentKey: "proposal",
    name: "Proposal Agent",
    division: "Business & Operations",
    description: "Prepares project proposals and quotations.",
  },
  {
    agentKey: "project-manager",
    name: "Project Manager Agent",
    division: "Business & Operations",
    description: "Tracks projects, tasks and deadlines.",
  },
  {
    agentKey: "finance-analyst",
    name: "Finance Analyst Agent",
    division: "Business & Operations",
    description: "Organizes expenses, revenue and financial reports.",
  },
  {
    agentKey: "frontend-developer",
    name: "Frontend Developer Agent",
    division: "Technology & Development",
    description: "Assists with frontend development.",
  },
  {
    agentKey: "backend-developer",
    name: "Backend Developer Agent",
    division: "Technology & Development",
    description: "Assists with APIs and backend development.",
  },
  {
    agentKey: "ai-ml-engineer",
    name: "AI/ML Engineer Agent",
    division: "Technology & Development",
    description: "Assists with AI and machine learning projects.",
  },
  {
    agentKey: "testing-qa",
    name: "Testing & QA Agent",
    division: "Technology & Development",
    description: "Checks software quality and identifies defects.",
  },
  {
    agentKey: "devops",
    name: "DevOps Agent",
    division: "Technology & Development",
    description: "Assists with deployment and monitoring.",
  },
  {
    agentKey: "digital-marketing",
    name: "Digital Marketing Agent",
    division: "Marketing & Growth",
    description: "Plans digital marketing campaigns.",
  },
  {
    agentKey: "seo",
    name: "SEO Agent",
    division: "Marketing & Growth",
    description: "Researches keywords and SEO improvements.",
  },
  {
    agentKey: "content-creation",
    name: "Content Creation Agent",
    division: "Marketing & Growth",
    description: "Creates blogs, captions and marketing content.",
  },
  {
    agentKey: "social-media",
    name: "Social Media Agent",
    division: "Marketing & Growth",
    description: "Plans social media content and calendars.",
  },
  {
    agentKey: "youtube-manager",
    name: "YouTube Manager Agent",
    division: "Marketing & Growth",
    description: "Prepares YouTube video ideas, titles and descriptions.",
  },
];

async function ensureAgents() {
  for (const agent of agentDefinitions) {
    await prisma.agentDefinition.upsert({
      where: { agentKey: agent.agentKey },
      update: {
        name: agent.name,
        division: agent.division,
        description: agent.description,
      },
      create: {
        ...agent,
        enabled: false,
        dailyLimit: 3,
        autonomyLevel: "SUPERVISED",
      },
    });
  }
}

async function logEvent(data: {
  eventType: string;
  message: string;
  level?: "INFO" | "WARNING" | "ERROR";
  agentId?: string;
  taskId?: string;
}) {
  await prisma.agentEvent.create({
    data: {
      eventType: data.eventType,
      message: data.message,
      level: data.level ?? "INFO",
      agentId: data.agentId,
      taskId: data.taskId,
    },
  });
}

// --------------------------------------------------
// Dashboard overview
// --------------------------------------------------

aiWorkforceRouter.get(
  "/overview",
  asyncHandler(async (_req, res) => {
    await ensureAgents();

    const [
      totalAgents,
      enabledAgents,
      totalTasks,
      queuedTasks,
      runningTasks,
      waitingApprovals,
      successfulTasks,
      failedTasks,
    ] = await Promise.all([
      prisma.agentDefinition.count(),
      prisma.agentDefinition.count({ where: { enabled: true } }),
      prisma.agentTask.count(),
      prisma.agentTask.count({ where: { status: "QUEUED" } }),
      prisma.agentTask.count({ where: { status: "RUNNING" } }),
      prisma.agentTask.count({ where: { status: "WAITING_APPROVAL" } }),
      prisma.agentTask.count({ where: { status: "SUCCEEDED" } }),
      prisma.agentTask.count({ where: { status: "FAILED" } }),
    ]);

    res.json({
      totalAgents,
      enabledAgents,
      totalTasks,
      queuedTasks,
      runningTasks,
      waitingApprovals,
      successfulTasks,
      failedTasks,
    });
  })
);

// --------------------------------------------------
// Agent directory
// --------------------------------------------------

aiWorkforceRouter.get(
  "/agents",
  asyncHandler(async (_req, res) => {
    await ensureAgents();

    const agents = await prisma.agentDefinition.findMany({
      orderBy: [{ division: "asc" }, { name: "asc" }],
      include: {
        _count: {
          select: {
            tasks: true,
            runs: true,
          },
        },
      },
    });

    res.json({ items: agents, total: agents.length });
  })
);

// --------------------------------------------------
// Update agent configuration
// --------------------------------------------------

aiWorkforceRouter.patch(
  "/agents/:id",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const body = z.object({
      enabled: z.boolean().optional(),
      instructions: z.string().max(10000).nullable().optional(),
      autonomyLevel: z.enum(["SUPERVISED", "SEMI_AUTONOMOUS"]).optional(),
      dailyLimit: z.number().int().min(1).max(100).optional(),
      modelProvider: z.string().max(100).nullable().optional(),
      modelName: z.string().max(150).nullable().optional(),
    }).strict().parse(req.body);

    if (Object.keys(body).length === 0) {
      return res.status(400).json({ error: "No configuration supplied" });
    }

    const agent = await prisma.agentDefinition.update({
      where: { id: String(req.params.id) },
      data: body,
    });

    await audit(req.user!.id, "AI_AGENT_UPDATED", agent.agentKey);

    await logEvent({
      eventType: "AGENT_CONFIGURATION_UPDATED",
      message: `${agent.name} configuration updated`,
      agentId: agent.id,
    });

    res.json(agent);
  })
);

// --------------------------------------------------
// Create task
// --------------------------------------------------

aiWorkforceRouter.post(
  "/tasks",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const body = z.object({
      agentId: z.string().min(1),
      title: z.string().min(3).max(200),
      description: z.string().min(3).max(10000),
      priority: z.number().int().min(1).max(5).default(3),
      input: z.any().optional(),
      scheduledAt: z.string().datetime().optional(),
    }).strict().parse(req.body);

    const agent = await prisma.agentDefinition.findUnique({
      where: { id: body.agentId },
    });

    if (!agent) {
      return res.status(404).json({ error: "Agent not found" });
    }

    if (!agent.enabled) {
      return res.status(400).json({
        error: "This agent is disabled. Enable it before assigning tasks.",
      });
    }

    const task = await prisma.agentTask.create({
      data: {
        agentId: agent.id,
        createdById: req.user!.id,
        title: body.title,
        description: body.description,
        priority: body.priority,
        input: body.input === undefined ? undefined : body.input,
        scheduledAt: body.scheduledAt
          ? new Date(body.scheduledAt)
          : undefined,
        status: "QUEUED",
      },
      include: {
        agent: true,
      },
    });

    await logEvent({
      eventType: "TASK_CREATED",
      message: `Task created: ${task.title}`,
      agentId: agent.id,
      taskId: task.id,
    });

    await audit(req.user!.id, "AI_TASK_CREATED", task.id);

    res.status(201).json(task);
  })
);

// --------------------------------------------------
// List tasks
// --------------------------------------------------

aiWorkforceRouter.get(
  "/tasks",
  asyncHandler(async (req, res) => {
    const query = z.object({
      status: z.enum([
        "QUEUED",
        "RUNNING",
        "WAITING_APPROVAL",
        "SUCCEEDED",
        "FAILED",
        "CANCELLED",
      ]).optional(),
      agentId: z.string().optional(),
      take: z.coerce.number().int().min(1).max(100).default(30),
      skip: z.coerce.number().int().min(0).default(0),
    }).parse(req.query);

    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.agentId ? { agentId: query.agentId } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.agentTask.findMany({
        where,
        include: {
          agent: true,
          runs: {
            orderBy: { createdAt: "desc" },
            take: 3,
          },
          approvals: {
            orderBy: { requestedAt: "desc" },
          },
        },
        orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
        take: query.take,
        skip: query.skip,
      }),
      prisma.agentTask.count({ where }),
    ]);

    res.json({ items, total });
  })
);

// --------------------------------------------------
// Get one task
// --------------------------------------------------

aiWorkforceRouter.get(
  "/tasks/:id",
  asyncHandler(async (req, res) => {
    const task = await prisma.agentTask.findUnique({
      where: { id: String(req.params.id) },
      include: {
        agent: true,
        runs: {
          orderBy: { createdAt: "desc" },
        },
        approvals: {
          orderBy: { requestedAt: "desc" },
        },
        events: {
          orderBy: { createdAt: "desc" },
          take: 100,
        },
      },
    });

    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }

    res.json(task);
  })
);

// --------------------------------------------------
// Cancel queued or waiting task
// --------------------------------------------------

aiWorkforceRouter.post(
  "/tasks/:id/cancel",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const taskId = String(req.params.id);

    const task = await prisma.agentTask.findUnique({
      where: { id: taskId },
    });

    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }

    if (!["QUEUED", "WAITING_APPROVAL"].includes(task.status)) {
      return res.status(409).json({
        error: "Only queued or approval-waiting tasks can be cancelled.",
      });
    }

    const updated = await prisma.agentTask.update({
      where: { id: taskId },
      data: {
        status: "CANCELLED",
        completedAt: new Date(),
      },
    });

    await logEvent({
      eventType: "TASK_CANCELLED",
      message: `Task cancelled: ${task.title}`,
      agentId: task.agentId,
      taskId: task.id,
      level: "WARNING",
    });

    await audit(req.user!.id, "AI_TASK_CANCELLED", task.id);

    res.json(updated);
  })
);

// --------------------------------------------------
// Approvals
// --------------------------------------------------

aiWorkforceRouter.get(
  "/approvals",
  asyncHandler(async (req, res) => {
    const status = z.enum(["PENDING", "APPROVED", "REJECTED"])
      .optional()
      .parse(req.query.status);

    const items = await prisma.agentApproval.findMany({
      where: status ? { status } : {},
      include: {
        task: {
          include: {
            agent: true,
          },
        },
        requestedBy: {
          select: { id: true, email: true },
        },
        reviewedBy: {
          select: { id: true, email: true },
        },
      },
      orderBy: { requestedAt: "desc" },
      take: 100,
    });

    res.json({ items });
  })
);

aiWorkforceRouter.post(
  "/approvals/:id/review",
  asyncHandler<AuthedRequest>(async (req, res) => {
    const body = z.object({
      decision: z.enum(["APPROVED", "REJECTED"]),
      reviewNote: z.string().max(2000).optional(),
    }).strict().parse(req.body);

    const approval = await prisma.agentApproval.findUnique({
      where: { id: String(req.params.id) },
    });

    if (!approval) {
      return res.status(404).json({ error: "Approval not found" });
    }

    if (approval.status !== "PENDING") {
      return res.status(409).json({
        error: "This approval has already been reviewed.",
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedApproval = await tx.agentApproval.update({
        where: { id: approval.id },
        data: {
          status: body.decision,
          reviewedAt: new Date(),
          reviewedById: req.user!.id,
          reviewNote: body.reviewNote,
        },
      });

      if (body.decision === "REJECTED") {
        await tx.agentTask.update({
          where: { id: approval.taskId },
          data: {
            status: "CANCELLED",
            completedAt: new Date(),
          },
        });
      } else {
        await tx.agentTask.update({
          where: { id: approval.taskId },
          data: {
            status: "QUEUED",
          },
        });
      }

      return updatedApproval;
    });

    await audit(
      req.user!.id,
      "AI_APPROVAL_REVIEWED",
      `${approval.id}:${body.decision}`
    );

    await logEvent({
      eventType: "APPROVAL_REVIEWED",
      message: `Approval ${body.decision.toLowerCase()}`,
      taskId: approval.taskId,
      level: body.decision === "REJECTED" ? "WARNING" : "INFO",
    });

    res.json(result);
  })
);

// --------------------------------------------------
// Activity events
// --------------------------------------------------

aiWorkforceRouter.get(
  "/events",
  asyncHandler(async (req, res) => {
    const take = z.coerce.number()
      .int()
      .min(1)
      .max(100)
      .default(50)
      .parse(req.query.take);

    const items = await prisma.agentEvent.findMany({
      include: {
        agent: {
          select: { id: true, name: true, agentKey: true },
        },
        task: {
          select: { id: true, title: true, status: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take,
    });

    res.json({ items });
  })
);
