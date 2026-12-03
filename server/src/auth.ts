import { Router, Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "./index";

export type AuthedRequest = Request & { user?: { id: string; role: "ADMIN" | "EMPLOYEE" | "INTERN" } };
const sign = (u: { id: string; role: string }) =>
  jwt.sign({ id: u.id, role: u.role }, process.env.JWT_SECRET!, { expiresIn: "8h" });

export const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) return res.status(401).json({ error: "Login required" });
  try { req.user = jwt.verify(h.slice(7), process.env.JWT_SECRET!) as any; next(); }
  catch { res.status(401).json({ error: "Invalid or expired token" }); }
};
export const requireRole = (...roles: string[]) => (req: AuthedRequest, res: Response, next: NextFunction) =>
  roles.includes(req.user!.role) ? next() : res.status(403).json({ error: "Forbidden" });

export const authRouter = Router();

authRouter.post("/register", async (req, res, next) => {
  try {
    const b = z.object({ email: z.string().email(), password: z.string().min(8).max(72),
      fullName: z.string().min(2).max(100), phone: z.string().max(20).optional(), college: z.string().max(150).optional() }).parse(req.body);
    const email = b.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) return res.status(409).json({ error: "Email already registered" });
    const user = await prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(b.password, 12), role: "INTERN",
      profile: { create: { fullName: b.fullName, phone: b.phone, college: b.college } } } });
    res.status(201).json({ token: sign(user), role: user.role });
  } catch (e) { next(e); }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const b = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: b.email.toLowerCase() } });
    const ok = user && user.isActive && await bcrypt.compare(b.password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });
    await prisma.auditLog.create({ data: { userId: user.id, action: "LOGIN" } });
    res.json({ token: sign(user), role: user.role });
  } catch (e) { next(e); }
});

authRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, email: true, role: true, profile: true } });
  res.json(u);
});
