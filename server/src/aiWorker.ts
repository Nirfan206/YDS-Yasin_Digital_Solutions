
import { prisma } from "./db";

// --------------------------------------------------
// Gemini configuration
// --------------------------------------------------

const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim();

const GEMINI_MODEL = (
  process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
).replace(/^models\//, "");

const POLL_INTERVAL_MS = 15000;
const MAX_OUTPUT_TOKENS = 4096;
const REQUEST_TIMEOUT_MS = 90000;
const MAX_RETRIES = 4;

let workerTimer: ReturnType<typeof setInterval> | null = null;
let processing = false;

type JsonResult = {
  text: string;
  provider: string;
  model: string;
};

// --------------------------------------------------
// Utility
// --------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unknown AI execution error";
}

// --------------------------------------------------
// Worker event logging
// --------------------------------------------------

async function logWorkerEvent(data: {
  eventType: string;
  message: string;
  level?: "INFO" | "WARNING" | "ERROR";
  agentId?: string;
  taskId?: string;
  runId?: string;
}) {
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
    console.error(
      "[AI Worker] Event logging failed:",
      getErrorMessage(error)
    );
  }
}

// --------------------------------------------------
// Gemini API with automatic retries
// --------------------------------------------------

async function callGemini(
  systemInstruction: string,
  userPrompt: string
): Promise<string> {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured in Render.");
  }

  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    `${encodeURIComponent(GEMINI_MODEL)}:generateContent`;

  const retryableStatuses = [429, 500, 502, 503, 504];

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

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

      const data: any = await response.json().catch(() => ({}));

      if (!response.ok) {
        const apiMessage =
          data?.error?.message ||
          `Gemini request failed with HTTP ${response.status}.`;

        const errorMessage =
          `Gemini API error (${response.status}): ${apiMessage}`;

        if (
          !retryableStatuses.includes(response.status) ||
          attempt === MAX_RETRIES
        ) {
          throw new Error(errorMessage);
        }

        const retryAfterHeader = response.headers.get("retry-after");
        const retryAfterSeconds = retryAfterHeader
          ? Number(retryAfterHeader)
          : NaN;

        const delay = Number.isFinite(retryAfterSeconds) &&
          retryAfterSeconds > 0
          ? Math.min(retryAfterSeconds * 1000, 60000)
          : Math.min(2000 * Math.pow(2, attempt - 1), 30000);

        console.warn(
          `[AI Worker] Gemini HTTP ${response.status}. ` +
          `Retry ${attempt}/${MAX_RETRIES - 1} ` +
          `in ${delay}ms.`
        );

        await sleep(delay);
        continue;
      }

      const text = data?.candidates?.[0]?.content?.parts
        ?.map((part: any) => part.text || "")
        .join("")
        .trim();

      if (!text) {
        const blockReason = data?.promptFeedback?.blockReason;

        throw new Error(
          blockReason
            ? `Gemini blocked the request: ${blockReason}`
            : "Gemini returned an empty response."
        );
      }

      return text;
    } catch (error) {
      const isTimeout =
        error instanceof Error && error.name === "AbortError";

      const isNetworkError =
        error instanceof TypeError;

      if (
        (isTimeout || isNetworkError) &&
        attempt < MAX_RETRIES
      ) {
        const delay = Math.min(
          2000 * Math.pow(2, attempt - 1),
          30000
        );

        console.warn(
          `[AI Worker] ${isTimeout ? "Request timeout" : "Network error"}. ` +
          `Retry ${attempt}/${MAX_RETRIES - 1} in ${delay}ms.`
        );

        await sleep(delay);
        continue;
      }

      if (isTimeout) {
        throw new Error(
          `Gemini request timed out after ${REQUEST_TIMEOUT_MS / 1000} seconds.`
        );
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error("Gemini request failed after all retry attempts.");
}

// --------------------------------------------------
// Process one AI task
// --------------------------------------------------

async function processTask(taskId: string) {
  const task = await prisma.agentTask.findUnique({
    where: { id: taskId },
    include: { agent: true },
  });

  if (!task || !task.agent.enabled) return;

  const now = new Date();

  const utcStart = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate()
    )
  );

  // Enforce the agent's daily execution limit.
  const runsToday = await prisma.agentRun.count({
    where: {
      agentId: task.agentId,
      createdAt: { gte: utcStart },
    },
  });

  if (runsToday >= task.agent.dailyLimit) {
    await logWorkerEvent({
      eventType: "DAILY_LIMIT_REACHED",
      message:
        `${task.agent.name} reached its daily execution limit. ` +
        "Task remains queued.",
      level: "WARNING",
      agentId: task.agentId,
      taskId: task.id,
    });

    return;
  }

  // Atomically claim the queued task.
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
      startedAt: now,
      errorMessage: null,
    },
  });

  if (claimed.count === 0) return;

  const previousRuns = await prisma.agentRun.count({
    where: {
      taskId: task.id,
    },
  });

  const run = await prisma.agentRun.create({
    data: {
      taskId: task.id,
      agentId: task.agentId,
      status: "RUNNING",
      attempt: previousRuns + 1,
      startedAt: now,
      input: {
        title: task.title,
        description: task.description,
        additionalInput: task.input ?? null,
      } as any,
    },
  });

  await logWorkerEvent({
    eventType: "TASK_EXECUTION_STARTED",
    message: `${task.agent.name} started: ${task.title}`,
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
      "Clearly identify assumptions and information that needs verification.",
      "Do not send emails, contact people, publish content, spend money,",
      "modify production systems or perform external actions.",
      "Only prepare work and recommendations for founder review.",
      "Return a structured, useful response with clear headings.",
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
      task.input ? JSON.stringify(task.input) : "None",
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

    // Save successful result.
    await prisma.$transaction([
      prisma.agentRun.update({
        where: {
          id: run.id,
        },
        data: {
          status: "SUCCEEDED",
          output: result as any,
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

    console.log(`[AI Worker] Completed task ${task.id}`);
  } catch (error) {
    const message = getErrorMessage(error);

    // Save failed result after all retries are exhausted.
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
          status: "FAILED",
          errorMessage: message.slice(0, 2000),
          completedAt: new Date(),
        },
      }),
    ]);

    await logWorkerEvent({
      eventType: "TASK_EXECUTION_FAILED",
      message: `${task.agent.name} failed: ${message}`,
      level: "ERROR",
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
  if (processing || !GEMINI_API_KEY) return;

  processing = true;

  try {
    const now = new Date();

    const queuedTasks = await prisma.agentTask.findMany({
      where: {
        status: "QUEUED",
        OR: [
          { scheduledAt: null },
          { scheduledAt: { lte: now } },
        ],
        agent: {
          enabled: true,
        },
      },
      include: {
        agent: true,
      },
      orderBy: [
        { priority: "asc" },
        { createdAt: "asc" },
      ],
      take: 10,
    });

    for (const task of queuedTasks) {
      if (!GEMINI_API_KEY) break;

      await processTask(task.id);
    }
  } catch (error) {
    console.error(
      "[AI Worker] Queue error:",
      getErrorMessage(error)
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
    console.log("[AI Worker] Already running.");
    return;
  }

  console.log("[AI Worker] Starting...");
  console.log(`[AI Worker] Model: ${GEMINI_MODEL}`);
  console.log(`[AI Worker] Poll interval: ${POLL_INTERVAL_MS}ms`);
  console.log(`[AI Worker] Maximum retries: ${MAX_RETRIES}`);

  void pollQueue();

  workerTimer = setInterval(() => {
    void pollQueue();
  }, POLL_INTERVAL_MS);
}

// --------------------------------------------------
// Stop worker
// --------------------------------------------------

export function stopAiWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }

  console.log("[AI Worker] Stopped.");
}
