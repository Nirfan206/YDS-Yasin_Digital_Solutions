import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { parsePatch } from "../src/patch";
import { money } from "../src/util";
import { readFileSync } from "node:fs";

test("PATCH preserves omitted defaults and strips unknown fields", () => {
  const partial = z
    .object({
      title: z.string(),
      published: z.boolean().default(false),
      tags: z.array(z.string()).default([]),
    })
    .partial();
  assert.deepEqual(parsePatch(partial, { title: "Change", extra: true }), {
    title: "Change",
  });
  assert.deepEqual(parsePatch(partial, { published: false }), {
    published: false,
  });
  assert.throws(() => parsePatch(partial, { tags: 42 }));
});

test("default payslip components still produce decimal zero", () => {
  assert.ok(money.prefault("0").parse(undefined).isZero());
});

test("Render starts compiled API without database provisioning", () => {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(scripts["start:render"], "node dist/index.js");
});
