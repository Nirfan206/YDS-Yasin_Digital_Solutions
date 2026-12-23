
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { prisma } from "./db";
import { asyncHandler } from "./http";

import { authRouter } from "./auth";
import { publicRouter } from "./public";
import { adminRouter } from "./admin";
import { meRouter } from "./me";
import { publicInternships } from "./internships";
import { publicContent } from "./cms";
import { aiWorkforceRouter } from "./aiWorkforce";

// --------------------------------------------------
// Environment configuration
// --------------------------------------------------

const env = z.object({
  DATABASE_URL: z.string().min(10),
  JWT_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.string().min(5),
  PORT: z.coerce.number().default(4000),
}).parse(process.env);

// --------------------------------------------------
// Express application
// --------------------------------------------------

const app = express();

app.set("trust proxy", 1);

app.use(helmet());

app.use(cors({
  origin: env.CLIENT_ORIGIN
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  credentials: true,
}));

app.use(express.json({ limit: "100kb" }));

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

// Liveness: does not require database connection.
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "YDS API",
  });
});

// Readiness: verifies database connection.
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

app.use("/api/me", meRouter);

app.use("/api/admin", adminRouter);

// --------------------------------------------------
// YDS AI Workforce API
// All routes protected by ADMIN authentication
// inside aiWorkforceRouter.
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
    if (err?.name === "ZodError") {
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

    // Prisma known errors
    if (err?.code === "P2002") {
      return res.status(409).json({
        error: "Already exists (duplicate value)",
      });
    }

    if (err?.code === "P2003") {
      return res.status(400).json({
        error: "Referenced record does not exist",
      });
    }

    if (err?.code === "P2025") {
      return res.status(404).json({
        error: "Record not found",
      });
    }

    // Unexpected errors
    console.error("YDS API Error:", err);

    res.status(500).json({
      error: "Server error",
    });
  }
);

// --------------------------------------------------
// Start server
// --------------------------------------------------

const server = app.listen(env.PORT, () => {
  console.log(`YDS API running on port ${env.PORT}`);
});

// --------------------------------------------------
// Graceful shutdown
// --------------------------------------------------

const shutdown = () => {
  console.log("Shutting down YDS API...");

  server.close(() => {
    prisma.$disconnect().finally(() => {
      process.exit(0);
    });
  });
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
