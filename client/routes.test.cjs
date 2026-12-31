// Run with local Chrome and playwright-core, as in experience.test.cjs.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

async function check() {
  const express = require("../server/node_modules/express");
  const app = express();
  const dist = path.join(__dirname, "dist");
  app.use(express.static(dist));
  app.get("*", (_, res) => res.sendFile(path.join(dist, "index.html")));
  const server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ channel: "chrome" });
  const errors = [];
  try {
    for (const launched of [false, true]) {
      const page = await browser.newPage({ reducedMotion: "reduce" });
      await page.clock.setFixedTime(new Date("2035-01-01T00:00:00Z"));
      page.setDefaultTimeout(10000);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("response", (r) => {
        if (r.status() >= 400) errors.push(r.url());
      });
      await page.route("**/api/**", (r) => {
        const key = new URL(r.request().url()).pathname.slice(4);
        let json = [];
        if (key.endsWith("/internship-tasks"))
          json = { total: 0, approved: 0, items: [] };
        if (key === "/auth/register") json = { token: "test-registration" };
        if (key === "/auth/me")
          json = { id: "sample", role: "INTERN", email: "sample@example.org" };
        if (key === "/experience")
          json = {
            now: Date.parse(
              launched ? "2027-02-01T00:00:00Z" : "2026-12-30T00:00:00Z",
            ),
            events: [],
          };
        if (key.startsWith("/services/"))
          json = { title: "Fixture", features: [], technologies: [] };
        if (key === "/internships/sample")
          json = { title: "Fixture", mode: "REMOTE", seats: 0 };
        if (key === "/blog/sample")
          json = { title: "Fixture", content: "Post" };
        if (key === "/academy/courses/sample")
          json = { title: "Fixture", modules: [], price: 100 };
        return r.fulfill({
          json,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      });
      const go = (route) => page.goto(new URL(route, base).href);
      {
        const protectedPaths = new Set([
          "/admin",
          "/admin/experience",
          "/ai-workforce",
          "/apply/:id",
          "/academy/dashboard",
          "/portal",
        ]);
        const source = fs.readFileSync(
          path.join(__dirname, "src/App.tsx"),
          "utf8",
        );
        const paths = [...source.matchAll(/\bpath="([^"]+)"/g)].map(
          (m) => m[1],
        );
        assert(paths.includes("/") && paths.includes("/internships"));
        for (const pattern of paths) {
          const route =
            pattern === "*"
              ? "/nonexistent"
              : pattern.replace(/:\w+/g, "sample");
          await go(route);
          if (
            !launched &&
            !protectedPaths.has(pattern) &&
            !/^\/(login|register|verify|academy\/verify)/.test(route)
          ) {
            await page.waitForSelector(".clock");
            assert.equal(await page.locator(".hero").count(), 0);
            continue;
          }
          if (protectedPaths.has(pattern)) {
            await page.waitForURL("**/login");
            await page.waitForSelector("input[name=email]");
          } else {
            await page.waitForSelector("#content h1, #content h2, .hero");
            if (route !== "/nonexistent")
              assert(
                !/page not found/i.test(
                  await page.locator("#content").innerText(),
                ),
                route,
              );
          }
          assert.equal(
            await page.locator(".clock, .midnight").count(),
            0,
            route,
          );
          console.log("PASS", route, new URL(page.url()).pathname);
        }
        if (!launched) {
          console.log("PASS prelaunch gates with browser clock set to 2035");
          await page.close();
          continue;
        }
        await go("/contact");
        await page.fill("input[name=name]", "Test Student");
        await page.fill("input[name=email]", "sample@example.org");
        await page.fill("textarea[name=message]", "Test inquiry");
        await page.getByRole("button", { name: "Send message" }).click();
        await page.getByText(/We received your message/).waitFor();
        await go("/register");
        await page.fill("input[name=fullName]", "Test Student");
        await page.fill("input[name=email]", "sample@example.org");
        await page.fill("input[name=password]", "fixture-only");
        await page.getByRole("button", { name: "Create account" }).click();
        await page.waitForURL("**/internships");
        await go("/apply/sample");
        await page
          .getByRole("button", { name: "Submit free application" })
          .click();
        await page.waitForURL("**/portal");
        await go("/admin");
        await page.waitForURL("**/portal");
        await page.getByRole("heading", { name: "Student Portal" }).waitFor();
        console.log("PASS registration and student role restriction");
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    server.close();
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
