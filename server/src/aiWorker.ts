
import { prisma } from "./db";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const GEMINI_MODEL =
  process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const POLL_INTERVAL_MS = 15000;
const REQUEST_TIMEOUT_MS = 90000;
const MAX_OUTPUT_TOKENS = 4096;
const MAX_RETRIES = 4;

// Retry delays: 30 seconds, 2 minutes, 5 minutes.
const RETRY_DELAYS_MS = [
  30_000,
  120_000,
  300_000,
];

let workerTimer: ReturnType<typeof setInterval> | null = null;
let processing = false;
let shuttingDown = false;

// --------------------------------------------------
// Types
// --------------------------------------------------

type JsonResult = {
  text: string;
  provider: string;
  model: string;
};

type WorkerEvent = {
  eventType: string;
  message: string;
  level?: "INFO" | "WARNING" | "ERROR";
  agentId?: string;
  taskId?: string;
  runId?: string;
};

class GeminiError extends Error {
  status?: number;
  retryable: boolean;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "GeminiError";
    this.status = status;

    this.retryable =
      status === 408 ||
      status === 429 ||
      status === 500 ||
      status === 502 ||
      status === 503 ||
      status === 504;
  }
}

// --------------------------------------------------
// India day boundary (IST)
// --------------------------------------------------

function getIndiaDayStart(): Date {
  const now = new Date();

  const indiaTime = new Date(
    now.getTime() + 330 * 60 * 1000
  );

  return new Date(
    Date.UTC(
      indiaTime.getUTCFullYear(),
      indiaTime.getUTCMonth(),
      indiaTime.getUTCDate()
    ) - 330 * 60 * 1000
  );
}

// --------------------------------------------------
// Event logging
// --------------------------------------------------

async function logWorkerEvent(data: WorkerEvent) {
  try {
    await prisma.agentEvent.create({
      data: {
        eventType: data.eventType,
        message: data.message,
        level: data.level || "INFO",
        agentId: data.agentId,
        taskId: data.taskId,
        runId: data.runId,
      },
    });
  } catch (error) {
    console.error("[AI Worker] Event logging failed:", error);
  }
}

// Log a daily-limit warning only once per agent per day.
async function logDailyLimitOnce(
  agentId: string,
  agentName: string,
  dailyLimit: number
) {
  const dayStart = getIndiaDayStart();

  const existing = await prisma.agentEvent.findFirst({
    where: {
      agentId,
      eventType: "DAILY_LIMIT_REACHED",
      createdAt: {
        gte: dayStart,
      },
    },
    select: {
      id: true,
    },
  });

  if (existing) return;

  await logWorkerEvent({
    eventType: "DAILY_LIMIT_REACHED",
    message:
      `${agentName} reached its daily execution limit ` +
      `of ${dailyLimit}. Queued tasks will wait until the next day.`,
    level: "WARNING",
    agentId,
  });
}

// --------------------------------------------------
// Gemini API
// --------------------------------------------------

async function callGemini(
  systemInstruction: string,
  userPrompt: string
): Promise<string> {
  if (!GEMINI_API_KEY) {
    throw new GeminiError(
      "GEMINI_API_KEY is not configured."
    );
  }

  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    `${encodeURIComponent(GEMINI_MODEL)}:generateContent`;

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY,
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        },
      }),
    });

    const data: any = await response
      .json()
      .catch(() => ({}));

    if (!response.ok) {
      const message =
        data?.error?.message ||
        `Gemini API request failed (${response.status})`;

      throw new GeminiError(message, response.status);
    }

    const output = data?.candidates?.[0]?.content?.parts
      ?.map((part: any) => part.text || "")
      .join("")
      .trim();

    if (!output) {
      const reason = data?.promptFeedback?.blockReason;

      throw new GeminiError(
        reason
          ? `Gemini blocked the request: ${reason}`
          : "Gemini returned an empty response."
      );
    }

    return output;
  } catch (error) {
    if (error instanceof GeminiError) {
      throw error;
    }

    if (
      error instanceof Error &&
      error.name === "AbortError"
    ) {
      throw new GeminiError(
        "Gemini request timed out.",
        408
      );
    }

    throw new GeminiError(
      error instanceof Error
        ? error.message
        : "Network error while contacting Gemini."
    );
  } finally {
    clearTimeout(timeout);
  }
}

// --------------------------------------------------
// Daily execution limit
// --------------------------------------------------

async function getDailyRunCount(agentId: string) {
  return prisma.agentRun.count({
    where: {
      agentId,
      createdAt: {
        gte: getIndiaDayStart(),
      },
    },
  });
}

// --------------------------------------------------
// Process one task
// --------------------------------------------------

async function processTask(taskId: string) {
  const task = await prisma.agentTask.findUnique({
    where: {
      id: taskId,
    },
    include: {
      agent: true,
    },
  });

  if (!task || !task.agent.enabled) return;

  // Check daily limit before claiming the task.
  const runsToday = await getDailyRunCount(task.agentId);

  if (runsToday >= task.agent.dailyLimit) {
    await logDailyLimitOnce(
      task.agentId,
      task.agent.name,
      task.agent.dailyLimit
    );

    return;
  }

  // Atomically claim the task.
  const claimed = await prisma.agentTask.updateMany({
    where: {
      id: task.id,
      status: "QUEUED",
      agent: {
        enabled: true,
      },
    },
    data: {
      status: "RUNNING",
      startedAt: new Date(),
      errorMessage: null,
    },
  });

  if (claimed.count === 0) return;

  // Count previous attempts.
  const previousRuns = await prisma.agentRun.count({
    where: {
      taskId: task.id,
    },
  });

  const attempt = previousRuns + 1;

  const run = await prisma.agentRun.create({
    data: {
      taskId: task.id,
      agentId: task.agentId,
      status: "RUNNING",
      attempt,
      startedAt: new Date(),
      input: {
        title: task.title,
        description: task.description,
        additionalInput: task.input ?? null,
      } as any,
    },
  });

  await logWorkerEvent({
    eventType: "TASK_EXECUTION_STARTED",
    message:
      `${task.agent.name} started: ${task.title} ` +
      `(Attempt ${attempt}/${MAX_RETRIES})`,
    agentId: task.agentId,
    taskId: task.id,
    runId: run.id,
  });

  try {
    const systemInstruction = [
      `You are the ${task.agent.name} at Yasin Digital Solutions (YDS).`,
      `Division: ${task.agent.division}.`,
      `Role: ${task.agent.description}`,
      task.agent.instructions || "",
      "",
      "Complete the assigned task accurately and professionally.",
      "Do not invent facts, sources, contact details, prices or results.",
      "Clearly identify assumptions and information requiring verification.",
      "Do not send emails, contact people, publish content or spend money.",
      "Do not modify production systems or perform external actions.",
      "Prepare work and recommendations for founder review.",
      "Use clear headings and practical recommendations.",
    ]
      .filter(Boolean)
      .join("\n");

    const userPrompt = [
      `TASK: ${task.title}`,
      "",
      "TASK DESCRIPTION:",
      task.description,
      "",
      "ADDITIONAL INPUT:",
      task.input
        ? JSON.stringify(task.input)
        : "None",
      "",
      "Provide the completed work. Be specific and practical.",
    ].join("\n");

    const outputText = await callGemini(
      systemInstruction,
      userPrompt
    );

    const result: JsonResult = {
      text: outputText,
      provider: "google-gemini",
      model: GEMINI_MODEL,
    };

    await prisma.$transaction([
      prisma.agentRun.update({
        where: {
          id: run.id,
        },
        data: {
          status: "SUCCEEDED",
          output: result as any,
          errorMessage: null,
          completedAt: new Date(),
        },
      }),

      prisma.agentTask.update({
        where: {
          id: task.id,
        },
        data: {
          status: "SUCCEEDED",
          result: result as any,
          errorMessage: null,
          completedAt: new Date(),
        },
      }),
    ]);

    await logWorkerEvent({
      eventType: "TASK_EXECUTION_SUCCEEDED",
      message: `${task.agent.name} completed: ${task.title}`,
      agentId: task.agentId,
      taskId: task.id,
      runId: run.id,
    });

    console.log(
      `[AI Worker] Completed task ${task.id}`
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown AI execution error";

    const retryable =
      error instanceof GeminiError &&
      error.retryable;

    const shouldRetry =
      retryable && attempt < MAX_RETRIES;

    const retryDelay =
      RETRY_DELAYS_MS[
        Math.min(
          attempt - 1,
          RETRY_DELAYS_MS.length - 1
        )
      ];

    const nextRunAt = new Date(
      Date.now() + retryDelay
    );

    await prisma.$transaction([
      prisma.agentRun.update({
        where: {
          id: run.id,
        },
        data: {
          status: "FAILED",
          errorMessage: message.slice(0, 2000),
          completedAt: new Date(),
        },
      }),

      prisma.agentTask.update({
        where: {
          id: task.id,
        },
        data: {
          status: shouldRetry ? "QUEUED" : "FAILED",
          errorMessage: message.slice(0, 2000),
          scheduledAt: shouldRetry ? nextRunAt : null,
          completedAt: shouldRetry ? null : new Date(),
        },
      }),
    ]);

    await logWorkerEvent({
      eventType: shouldRetry
        ? "TASK_RETRY_SCHEDULED"
        : "TASK_EXECUTION_FAILED",
      message: shouldRetry
        ? `${task.agent.name} encountered an error. ` +
          `Retry ${attempt + 1}/${MAX_RETRIES} scheduled. ` +
          `Reason: ${message}`
        : `${task.agent.name} failed: ${message}`,
      level: shouldRetry ? "WARNING" : "ERROR",
      agentId: task.agentId,
      taskId: task.id,
      runId: run.id,
    });

    console.error(
      `[AI Worker] Task ${task.id} failed:`,
      message
    );
  }
}

// --------------------------------------------------
// Queue polling
// --------------------------------------------------

async function pollQueue() {
  if (
    processing ||
    shuttingDown ||
    !GEMINI_API_KEY
  ) {
    return;
  }

  processing = true;

  try {
    const now = new Date();

    const queuedTasks = await prisma.agentTask.findMany({
      where: {
        status: "QUEUED",
        OR: [
          {
            scheduledAt: null,
          },
          {
            scheduledAt: {
              lte: now,
            },
          },
        ],
        agent: {
          enabled: true,
        },
      },
      include: {
        agent: true,
      },
      orderBy: [
        {
          priority: "asc",
        },
        {
          createdAt: "asc",
        },
      ],
      take: 10,
    });

    for (const task of queuedTasks) {
      if (shuttingDown) break;

      if (!GEMINI_API_KEY) break;

      const runsToday = await getDailyRunCount(
        task.agentId
      );

      if (runsToday >= task.agent.dailyLimit) {
        await logDailyLimitOnce(
          task.agentId,
          task.agent.name,
          task.agent.dailyLimit
        );

        continue;
      }

      await processTask(task.id);
    }
  } catch (error) {
    console.error(
      "[AI Worker] Queue polling error:",
      error
    );
  } finally {
    processing = false;
  }
}

// --------------------------------------------------
// Start worker
// --------------------------------------------------

export function startAiWorker() {
  if (!GEMINI_API_KEY) {
    console.warn(
      "[AI Worker] GEMINI_API_KEY missing. Worker not started."
    );
    return;
  }

  if (workerTimer) {
    console.log(
      "[AI Worker] Already running."
    );
    return;
  }

  shuttingDown = false;

  console.log("[AI Worker] Starting...");
  console.log(`[AI Worker] Model: ${GEMINI_MODEL}`);
  console.log(
    `[AI Worker] Poll interval: ${POLL_INTERVAL_MS}ms`
  );
  console.log(
    `[AI Worker] Maximum retries: ${MAX_RETRIES}`
  );

  void pollQueue();

  workerTimer = setInterval(() => {
    void pollQueue();
  }, POLL_INTERVAL_MS);
}

// --------------------------------------------------
// Stop worker
// --------------------------------------------------

export async function stopAiWorker() {
  shuttingDown = true;

  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }

  // Allow the currently running task to finish.
  while (processing) {
    await new Promise((resolve) =>
      setTimeout(resolve, 500)
    );
  }

  console.log("[AI Worker] Stopped.");
}
