import { Router, Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";

export type AuthedRequest = Request & { user?: { id: string; role: "ADMIN" | "EMPLOYEE" | "INTERN" } };

const sign = (u: { id: string; role: string }) =>
  jwt.sign({ id: u.id, role: u.role }, process.env.JWT_SECRET!, { expiresIn: "8h", algorithm: "HS256" });

// Compared against when the email is unknown, so login timing does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

export const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) return res.status(401).json({ error: "Login required" });
  let payload: { id: string };
  try {
    payload = jwt.verify(h.slice(7), process.env.JWT_SECRET!, { algorithms: ["HS256"] }) as { id: string };
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
  try {
    // Re-check the database so deactivated users and role changes take effect immediately.
    const u = await prisma.user.findUnique({ where: { id: payload.id }, select: { id: true, role: true, isActive: true } });
    if (!u || !u.isActive) return res.status(401).json({ error: "Account unavailable" });
    req.user = { id: u.id, role: u.role };
  } catch (e) {
    return next(e);
  }
  next();
};

export const requireRole = (...roles: string[]) => (req: AuthedRequest, res: Response, next: NextFunction) =>
  req.user && roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Forbidden" });

export const authRouter = Router();

authRouter.post("/register", asyncHandler(async (req, res) => {
  const b = z.object({ email: z.string().email(), password: z.string().min(8).max(72),
    fullName: z.string().min(2).max(100), phone: z.string().max(20).optional(), college: z.string().max(150).optional() }).parse(req.body);
  const email = b.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return res.status(409).json({ error: "Email already registered" });
  const user = await prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(b.password, 12), role: "INTERN",
    profile: { create: { fullName: b.fullName, phone: b.phone, college: b.college } } } });
  res.status(201).json({ token: sign(user), role: user.role });
}));

authRouter.post("/login", asyncHandler(async (req, res) => {
  const b = z.object({ email: z.string().email(), password: z.string().min(1).max(200) }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: b.email.toLowerCase() } });
  const passwordOk = await bcrypt.compare(b.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.isActive || !passwordOk) return res.status(401).json({ error: "Invalid credentials" });
  await prisma.auditLog.create({ data: { userId: user.id, action: "LOGIN" } });
  res.json({ token: sign(user), role: user.role });
}));

authRouter.get("/me", requireAuth, asyncHandler<AuthedRequest>(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, email: true, role: true, profile: true } });
  res.json(u);
}));

authRouter.post("/change-password", requireAuth, asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(8).max(72) }).parse(req.body);
  const u = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!u || !(await bcrypt.compare(b.currentPassword, u.passwordHash))) return res.status(401).json({ error: "Current password is incorrect" });
  await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(b.newPassword, 12) } });
  await prisma.auditLog.create({ data: { userId: u.id, action: "PASSWORD_CHANGED" } });
  res.json({ ok: true });
}));
