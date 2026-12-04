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

const env = z.object({
  DATABASE_URL: z.string().min(10),
  JWT_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.string().min(5),
  PORT: z.coerce.number().default(4000),
}).parse(process.env);

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin: env.CLIENT_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean),
  credentials: true,
}));
app.use(express.json({ limit: "100kb" }));

const fifteenMin = 15 * 60 * 1000;
app.use("/api", rateLimit({ windowMs: fifteenMin, limit: 300 }));
// Strict limit only on credential endpoints (NOT on /api/auth/me, which the frontend calls often).
app.use(["/api/auth/login", "/api/auth/register"], rateLimit({ windowMs: fifteenMin, limit: 20 }));

app.use(["/api/inquiries", "/api/contact"], rateLimit({ windowMs: fifteenMin, limit: 30 }));

// Liveness: does not touch the database, so a sleeping Neon DB cannot fail the health check.
app.get("/api/health", (_req, res) => { res.json({ ok: true }); });
// Readiness: checks the database.
app.get("/api/health/db", asyncHandler(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true, db: true });
}));

app.use("/api/auth", authRouter);
app.use("/api", publicRouter);
app.use("/api", publicInternships);
app.use("/api", publicContent);
app.use("/api/me", meRouter);
app.use("/api/admin", adminRouter);

app.use((_req: express.Request, res: express.Response) => { res.status(404).json({ error: "Not found" }); });

app.use((err: any, _req: express.Request, res: express.Response, _n: express.NextFunction) => {
  if (err?.name === "ZodError") return res.status(400).json({ error: "Invalid input", issues: err.issues });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Malformed JSON" });
  // Prisma known errors
  if (err?.code === "P2002") return res.status(409).json({ error: "Already exists (duplicate value)" });
  if (err?.code === "P2003") return res.status(400).json({ error: "Referenced record does not exist" });
  if (err?.code === "P2025") return res.status(404).json({ error: "Record not found" });
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

const server = app.listen(env.PORT, () => console.log(`API on :${env.PORT}`));

const shutdown = () => { server.close(() => { prisma.$disconnect().finally(() => process.exit(0)); }); };
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
