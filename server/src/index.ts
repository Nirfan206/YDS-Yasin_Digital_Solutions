import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";

const env = z.object({
  DATABASE_URL: z.string().min(10),
  JWT_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.string().min(5),
  PORT: z.coerce.number().default(4000),
}).parse(process.env);

export const prisma = new PrismaClient();

import { authRouter } from "./auth";
import { publicRouter } from "./public";
import { adminRouter } from "./admin";
import { meRouter } from "./me";

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN.split(","), credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300 }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 }));

app.get("/api/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});
app.use("/api/auth", authRouter);
app.use("/api", publicRouter);
app.use("/api/me", meRouter);
app.use("/api/admin", adminRouter);
app.use((err: any, _req: express.Request, res: express.Response, _n: express.NextFunction) => {
  if (err?.name === "ZodError") return res.status(400).json({ error: "Invalid input", issues: err.issues });
  console.error(err);
  res.status(500).json({ error: "Server error" });
});
app.listen(env.PORT, () => console.log(`API on :${env.PORT}`));
