import { parsePatch } from "./patch";
import {scheduleKey} from "./experience";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { AuthedRequest } from "./auth";
import { pg, audit } from "./util";

// ---------- Public read endpoints (published content only) ----------
export const publicContent = Router();

publicContent.get("/services", asyncHandler(async (_req, res) => {
  res.json(await prisma.service.findMany({ where: { isPublished: true }, orderBy: [{ sortOrder: "asc" }, { title: "asc" }] }));
}));
publicContent.get("/services/:slug", asyncHandler(async (req, res) => {
  const row = await prisma.service.findFirst({ where: { slug: String(req.params.slug), isPublished: true } });
  if (!row) return res.status(404).json({ error: "Service not found" });
  res.json(row);
}));
publicContent.get("/projects", asyncHandler(async (_req, res) => {
  res.json(await prisma.project.findMany({ where: { isPublished: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] }));
}));
publicContent.get("/testimonials", asyncHandler(async (_req, res) => {
  res.json(await prisma.testimonial.findMany({ where: { isPublished: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] }));
}));
publicContent.get("/blog", asyncHandler(async (_req, res) => {
  res.json(await prisma.blogPost.findMany({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, select: { slug: true, title: true, excerpt: true, publishedAt: true } }));
}));
publicContent.get("/blog/:slug", asyncHandler(async (req, res) => {
  const row = await prisma.blogPost.findFirst({ where: { slug: String(req.params.slug), status: "PUBLISHED" } });
  if (!row) return res.status(404).json({ error: "Post not found" });
  res.json(row);
}));
publicContent.get("/settings", asyncHandler(async (_req, res) => {
  const rows = await prisma.siteSetting.findMany({where:{key:{not:scheduleKey}}});
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}));

// ---------- Admin CRUD ----------
export const adminCms = Router();
const slug = z.string().min(2).max(100).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase letters, numbers and dashes");
const list = z.array(z.string().min(1).max(100)).max(50);

function crud(path: string, model: string, schema: z.ZodObject<any>, orderBy: any, pre?: (d: any, req: AuthedRequest) => any) {
  const d = () => (prisma as any)[model];
  adminCms.get(`/${path}`, asyncHandler(async (req, res) => {
    const { take, skip } = pg(req.query);
    const [items, total] = await Promise.all([d().findMany({ orderBy, take, skip }), d().count()]);
    res.json({ items, total });
  }));
  adminCms.post(`/${path}`, asyncHandler<AuthedRequest>(async (req, res) => {
    let data = schema.parse(req.body); if (pre) data = pre(data, req);
    const row = await d().create({ data });
    await audit(req.user!.id, `${model.toUpperCase()}_CREATED`, row.id);
    res.status(201).json(row);
  }));
  adminCms.patch(`/${path}/:id`, asyncHandler<AuthedRequest>(async (req, res) => {
    let data = parsePatch(schema.partial(), req.body); if (pre) data = pre(data, req);
    const row = await d().update({ where: { id: String(req.params.id) }, data });
    await audit(req.user!.id, `${model.toUpperCase()}_UPDATED`, row.id);
    res.json(row);
  }));
  adminCms.delete(`/${path}/:id`, asyncHandler<AuthedRequest>(async (req, res) => {
    await d().delete({ where: { id: String(req.params.id) } });
    await audit(req.user!.id, `${model.toUpperCase()}_DELETED`, String(req.params.id));
    res.json({ ok: true });
  }));
}

crud("services", "service", z.object({ slug, title: z.string().min(2).max(150), summary: z.string().min(5).max(500), description: z.string().min(5).max(10000),
  features: list, technologies: list, isPublished: z.boolean(), sortOrder: z.number().int() }), [{ sortOrder: "asc" }, { title: "asc" }]);
crud("projects", "project", z.object({ slug, title: z.string().min(2).max(150), summary: z.string().min(5).max(500), description: z.string().max(10000).optional(),
  imageUrl: z.string().url().optional(), liveUrl: z.string().url().optional(), techStack: list, serviceId: z.string().nullable().optional(),
  isPublished: z.boolean(), sortOrder: z.number().int() }), [{ sortOrder: "asc" }, { createdAt: "desc" }]);
crud("testimonials", "testimonial", z.object({ authorName: z.string().min(2).max(100), authorRole: z.string().max(100).optional(), quote: z.string().min(5).max(1000),
  projectId: z.string().nullable().optional(), isPublished: z.boolean(), sortOrder: z.number().int() }), [{ sortOrder: "asc" }, { createdAt: "desc" }]);
crud("blog", "blogPost", z.object({ slug, title: z.string().min(2).max(200), excerpt: z.string().max(500).optional(), content: z.string().min(5).max(50000),
  status: z.enum(["DRAFT", "PUBLISHED"]) }), { createdAt: "desc" },
  (d, req) => ({ ...d, ...(d.status === "PUBLISHED" ? { publishedAt: new Date() } : {}), ...(req.method === "POST" ? { authorId: req.user!.id } : {}) }));

adminCms.get("/settings", asyncHandler(async (_req, res) => { res.json(await prisma.siteSetting.findMany({where:{key:{not:scheduleKey}}, orderBy: { key: "asc" } })); }));
adminCms.put("/settings/:key", asyncHandler<AuthedRequest>(async (req, res) => {
  const key = z.string().regex(/^[a-z0-9_.-]{2,60}$/).parse(req.params.key);
  if (key===scheduleKey) return res.status(403).json({error:"Use Global Experience"});
  const { value } = z.object({ value: z.any() }).parse(req.body);
  const row = await prisma.siteSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
  await audit(req.user!.id, "SETTING_UPDATED", key);
  res.json(row);
}));
