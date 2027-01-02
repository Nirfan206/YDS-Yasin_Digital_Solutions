import {assertStaging} from "./staging";
import {startMailWorker,stopMailWorker} from "./mailWorker";
import {unsubscribe} from "./mailRoutes";
import {experience,manage} from "./experience";

import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { prisma } from "./db";
import { asyncHandler } from "./http";
import { startAiWorker, stopAiWorker } from "./aiWorker";

import { authRouter } from "./auth";
import { publicRouter } from "./public";
import { adminRouter } from "./admin";
import { meRouter } from "./me";
import { publicInternships } from "./internships";
import { publicContent } from "./cms";
import { aiWorkforceRouter } from "./aiWorkforce";
import { academyRouter, academyAdminRouter } from "./academy";

// --------------------------------------------------
// Environment configuration
// --------------------------------------------------

// Until the static site is provisioned, allow only the API's own Render origin.
if (process.env.RENDER) {
  process.env.CLIENT_ORIGIN ||= process.env.RENDER_EXTERNAL_URL;
  process.env.SITE_URL ||= process.env.CLIENT_ORIGIN;
  process.env.EMAIL_PUBLIC_API_URL ||= process.env.RENDER_EXTERNAL_URL;
}
const env = z.object({
  DATABASE_URL: z.string().min(10),
  JWT_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.string().min(5),
  PORT: z.coerce.number().default(4000),
}).parse(process.env);

// --------------------------------------------------
// Express application
// --------------------------------------------------

assertStaging(process.env);
const app = express();

app.set("trust proxy", 1);

app.use(helmet());

app.use(
  cors({
    origin: env.CLIENT_ORIGIN
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
  })
);

app.use(express.json({ limit: "100kb" }));
// Private Academy uploads are raw bytes and are capped independently of JSON requests.
app.use("/api/academy/upload", express.raw({ type: ["image/*", "application/pdf", "video/*", "text/plain", "application/zip"], limit: "20mb" }));

// --------------------------------------------------
// Rate limiting
// --------------------------------------------------

const fifteenMin = 15 * 60 * 1000;

// General API rate limit
app.use(
  "/api",
  rateLimit({
    windowMs: fifteenMin,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  })
);

// Authentication rate limit
app.use(
  ["/api/auth/login", "/api/auth/register"],
  rateLimit({
    windowMs: fifteenMin,
    limit: 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  })
);

// Public inquiry and contact rate limit
app.use(
  ["/api/inquiries", "/api/contact"],
  rateLimit({
    windowMs: fifteenMin,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  })
);

// --------------------------------------------------
// Health checks
// --------------------------------------------------

// Liveness check
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "YDS API",
  });
});

// Database readiness check
app.get(
  "/api/health/db",
  asyncHandler(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      ok: true,
      db: true,
    });
  })
);

// --------------------------------------------------
// Existing YDS API routes
// --------------------------------------------------

app.use("/api/auth", authRouter);

app.use("/api", publicRouter);

app.use("/api", publicInternships);

app.use("/api", publicContent);
app.use("/api/experience",experience);
adminRouter.use("/experience",manage);

app.use("/api/unsubscribe",unsubscribe);
app.use("/api/me", meRouter);

app.use("/api/admin", adminRouter);
app.use("/api/admin/academy", academyAdminRouter);
app.use("/api/academy", academyRouter);

// --------------------------------------------------
// YDS AI Workforce API
// ADMIN authentication is enforced inside the router.
// --------------------------------------------------

app.use("/api/ai-workforce", aiWorkforceRouter);

// --------------------------------------------------
// 404 handler
// --------------------------------------------------

app.use(
  (
    _req: express.Request,
    res: express.Response
  ) => {
    res.status(404).json({
      error: "Not found",
    });
  }
);

// --------------------------------------------------
// Global error handler
// --------------------------------------------------

app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    // Zod validation errors
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        error: "Invalid input",
        issues: err.issues,
      });
    }

    // Invalid JSON
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({
        error: "Malformed JSON",
      });
    }

    if (err?.code === "P2034") return res.status(409).json({error:"Concurrent update. Refresh and review before trying again."});
    // Prisma duplicate record
    if (err?.code === "P2002") {
      return res.status(409).json({
        error: "Already exists (duplicate value)",
      });
    }

    // Prisma foreign key error
    if (err?.code === "P2003") {
      return res.status(400).json({
        error: "Referenced record does not exist",
      });
    }

    // Prisma record not found
    if (err?.code === "P2025") {
      return res.status(404).json({
        error: "Record not found",
      });
    }

    if (typeof err?.status === "number" && err.status >= 400 && err.status < 600) {
      return res.status(err.status).json({ error: err.message || "Academy request failed" });
    }

    // Log safe diagnostic identifiers only; never log SQL parameters, request
    // bodies, email contents, passwords, tokens, or connection strings.
    console.error("YDS API Error", {
      name: typeof err?.name === "string" ? err.name : "UnknownError",
      code: typeof err?.code === "string" ? err.code : undefined,
      model: typeof err?.meta?.modelName === "string" ? err.meta.modelName : undefined,
      target: Array.isArray(err?.meta?.target)
        ? err.meta.target.filter((v: unknown) => typeof v === "string").slice(0, 8)
        : undefined,
    });

    return res.status(500).json({
      error: "Server error",
    });
  }
);

// --------------------------------------------------
// Start server
// --------------------------------------------------

const server = app.listen(env.PORT, () => {
  console.log(`YDS API running on port ${env.PORT}`);

  // Start the AI task worker after the API starts.
  startAiWorker();
  startMailWorker();
});

// --------------------------------------------------
// Graceful shutdown
// --------------------------------------------------

let isShuttingDown = false;

const shutdown = () => {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log("Shutting down YDS API...");

  // Stop polling for new AI tasks.
  stopAiWorker();

  // Close the HTTP server and database connection.
  server.close(async () => {
    await stopMailWorker();
    prisma
      .$disconnect()
      .then(() => {
        console.log("YDS API shut down successfully.");
        process.exit(0);
      })
      .catch((error) => {
        console.error("Database disconnect error:", error);
        process.exit(1);
      });
  });
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
