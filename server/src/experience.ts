import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db";
import { asyncHandler } from "./http";
import { requireRole } from "./auth";

export const scheduleKey = "experience.schedule";
const timestamp = z
  .string()
  .datetime({ offset: true })
  .refine((v) => Number.isFinite(Date.parse(v)));
export const eventSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,55}$/),
    name: z.string().trim().min(1).max(80),
    start: timestamp,
    end: timestamp,
    priority: z.number().int().min(0).max(100),
    theme: z.enum(["newyear", "pongal"]),
    enabled: z.boolean(),
    decorations: z.boolean(),
    intensity: z.enum(["low", "medium", "high"]),
    announcement: z.string().trim().max(140),
    routes: z
      .array(
        z.enum([
          "*",
          "/",
          "/services",
          "/projects",
          "/about",
          "/company",
          "/blog",
          "/internships",
          "/careers",
          "/products",
          "/contact",
          "/quote",
          "/academy",
        ]),
      )
      .min(1)
      .max(16),
    reduced: z.enum(["static", "off"]),
  })
  .strict()
  .refine(
    (e) => Date.parse(e.start) < Date.parse(e.end),
    "End must follow start",
  );
export const schedule = z
  .array(eventSchema)
  .max(40)
  .refine(
    (rows) => new Set(rows.map((e) => e.id)).size === rows.length,
    "Duplicate event ID",
  );
const base = {
  enabled: true,
  decorations: true,
  intensity: "medium",
  priority: 50,
  routes: ["*"],
  reduced: "static",
};
export const defaults = schedule.parse([
  {
    ...base,
    id: "new-year-2027",
    name: "New Year 2027",
    theme: "newyear",
    announcement: "Happy New Year from Yasin Digital Solutions",
    start: "2027-01-01T00:00:00+05:30",
    end: "2027-01-02T00:00:00+05:30",
  },
  {
    ...base,
    id: "pongal-2027",
    name: "Thai Pongal 2027",
    theme: "pongal",
    announcement: "Happy Pongal · Wishing you a plentiful harvest",
    start: "2027-01-15T00:00:00+05:30",
    end: "2027-01-16T00:00:00+05:30",
  },
]);
export function createExperienceRoutes(db = prisma.siteSetting) {
  async function load() {
    const row = await db.findUnique({
      where: { key: scheduleKey },
    });
    return {
      events: row ? schedule.parse(row.value) : defaults,
      revision: row?.updatedAt.toISOString() ?? null,
    };
  }
  const experience = Router(),
    manage = Router();
  experience.get(
    "/",
    asyncHandler(async (_req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const { events } = await load();
        res.json({
          now: Date.now(),
          events: events.filter(
            (e) => e.enabled && Date.parse(e.end) > Date.now(),
          ),
        });
      } catch {
        res.json({ now: Date.now(), events: null });
      }
    }),
  );
  manage.use(requireRole("ADMIN"));
  manage.get(
    "/",
    asyncHandler(async (_req, res) => {
      res
        .set("Cache-Control", "no-store")
        .json({ ...(await load()), now: Date.now() });
    }),
  );
  manage.put(
    "/",
    asyncHandler(async (req, res) => {
      const { events, revision } = z
        .object({ events: schedule, revision: timestamp.nullable() })
        .strict()
        .parse(req.body);
      if (revision) {
        const updated = await db.updateMany({
          where: { key: scheduleKey, updatedAt: new Date(revision) },
          data: { value: events },
        });
        if (!updated.count)
          return res
            .status(409)
            .json({ error: "Schedule changed. Reload before editing." });
      } else
        await db.create({
          data: { key: scheduleKey, value: events },
        });
      res.json({ ...(await load()), now: Date.now() });
    }),
  );

  return { experience, manage };
}
export const { experience, manage } = createExperienceRoutes();
