import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export const pg = (q: any) => {
  const take = Math.min(100, Math.max(1, Number(q?.limit) || 20));
  const page = Math.max(1, Number(q?.page) || 1);
  return { take, skip: (page - 1) * take, page };
};

export const audit = (userId: string, action: string, detail?: string) =>
  prisma.auditLog.create({ data: { userId, action, detail } });

// Money accepted as a number or decimal string with up to 2 places; computed with Decimal, never floats.
export const money = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const s = String(v);
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) {
    ctx.addIssue({ code: "custom", message: "Invalid amount (max 2 decimals)" });
    return z.NEVER;
  }
  return new Prisma.Decimal(s);
});

// "YYYY-MM-DD" -> Date at UTC midnight (matches Postgres DATE columns).
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((s) => new Date(`${s}T00:00:00.000Z`));
export const todayUtc = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
export const addMonths = (d: Date, m: number) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + m); return x; };
