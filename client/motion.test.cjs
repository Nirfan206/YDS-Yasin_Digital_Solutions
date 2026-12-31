// Local, isolated browser checks. Run with the same setup as experience.test.cjs.
const { chromium } = require("playwright-core");
const express = require("../server/node_modules/express");
const path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const app = express(),
  dist = path.join(__dirname, "dist");
app.use(express.static(dist));
app.get("*", (_, res) => res.sendFile(path.join(dist, "index.html")));
const seed = fs.readFileSync(
  path.join(__dirname, "../server/prisma/seed.ts"),
  "utf8",
);
const services = Array.from(
  seed.matchAll(
    /slug: "([^"]+)", title: "([^"]+)", sortOrder: (\d+),\s+summary: "([^"]+)"/g,
  ),
  ([, slug, title, id, summary]) => ({ slug, title, id, summary }),
);
assert.equal(services.length, 5);
const server = app.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({
      channel: "chrome",
      headless: true,
      args: ["--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({
      reducedMotion: "no-preference",
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.text().includes("[yds-motion]"))
        errors.push("Diagnostics leaked into production");
      if (m.type() === "error") errors.push(m.text());
    });
    const preview = process.argv.includes("--preview-testing");
    const base = preview
      ? await require("./preview-fixture.cjs").mount(page)
      : "http://127.0.0.1:" + server.address().port;
    const go = async (route, selector) => {
      await page.goto(base + route);
      await page.waitForSelector(selector);
    };
    const shot = async (name) => {
      if (process.env.SHOTS)
        await page.screenshot({
          path: path.join(process.env.SHOTS, "studio-" + name + ".png"),
        });
    };
    const fit = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        page.url() + " overflows",
      );
    const now = Date.parse(
      preview ? "2026-12-30T00:00:00Z" : "2027-02-01T00:00:00Z",
    );
    const tasks = [
      "QUEUED",
      "RUNNING",
      "FAILED",
      "SUCCEEDED",
      "WAITING_APPROVAL",
    ].map((status, i) => ({
      id: "test" + i,
      title: "Test " + i,
      priority: 1,
      createdAt: new Date(now).toISOString(),
      status,
      agent: { agentKey: "agent" + (i % 3), name: "Fixture " + (i % 3) },
    }));
    let capture;
    await page.route("https://fixture.invalid/**", (route) =>
      route.fulfill({ body: capture, contentType: "image/png" }),
    );
    await page.route("**/api/**", (route) => {
      const key = new URL(route.request().url()).pathname.slice(4);
      const json =
        {
          "/experience": { events: [], now },
          "/auth/me": {
            role: "ADMIN",
            id: "fixture",
            email: "fixture@example.org",
          },
          "/services": services,
          "/settings": {},
          "/projects": capture
            ? [
                {
                  id: "test",
                  title: "Yasin Digital Solutions",
                  summary: "Website preview",
                  description: "Browser interaction fixture",
                  techStack: ["React", "TypeScript"],
                  imageUrl: "https://fixture.invalid/preview.png",
                },
              ]
            : [],
          "/ai-workforce/overview": {
            totalAgents: 3,
            enabledAgents: 3,
            runningTasks: 1,
            waitingApprovals: 1,
          },
          "/ai-workforce/tasks": { items: tasks, total: tasks.length },
        }[key] || [];
      return route.fulfill({
        json,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    await go("/", ".hero .word");
    await page.waitForSelector(".stage canvas");
    await page.waitForTimeout(1500);
    await fit();
    const frames = await page.evaluate(async () => {
      const times = [];
      const end = performance.now() + 1100;
      while (performance.now() < end)
        times.push(
          await new Promise((resolve) => requestAnimationFrame(resolve)),
        );
      return times.length;
    });
    console.log("Headless frame callbacks over 1.1 seconds", frames);
    capture = await page.screenshot();
    await shot("hero");
    const scene = page.locator(".stage");
    const first = await scene.screenshot();
    await scene.hover();
    await page.waitForTimeout(450);
    assert(!first.equals(await scene.screenshot()), "Network should move");
    for (let i = 0; i < 3; i++) {
      await page.locator("nav a[href='/services']").click();
      await page.waitForSelector(".service-grid");
      assert.equal(await page.locator("canvas").count(), 0);
      if (!i) {
        const card = page.locator(".capability").first();
        await card.hover({ position: { x: 80, y: 90 } });
        await page.waitForTimeout(750);
        assert.notEqual(
          await card.evaluate((e) => getComputedStyle(e).transform),
          "none",
        );
        await shot("services");
      }
      await page.locator(".logo").click();
      await page.waitForSelector(".stage canvas");
      assert.equal(await page.locator("canvas").count(), 1);
    }
    console.log("PASS network motion, hover and repeated client navigation");
    await go("/projects", ".project-window img");
    await page.locator("summary").first().click();
    await page.waitForSelector("details[open]");
    await page.waitForTimeout(850);
    const inside = await page.locator(".project-window").evaluate((el) => {
      const outer = el.getBoundingClientRect(),
        inner = el.querySelector("img").getBoundingClientRect();
      return (
        inner.top >= outer.top &&
        inner.left >= outer.left &&
        inner.bottom <= outer.bottom &&
        inner.right <= outer.right
      );
    });
    assert(inside, "Portfolio image stays inside the mask");
    await shot("portfolio");
    await go("/company", ".timeline");
    const progress = () =>
      getComputedStyle(
        document.querySelector(".story .timeline"),
      ).getPropertyValue("--read");
    const initial = await page.evaluate(progress);
    await page.locator(".timeline").scrollIntoViewIfNeeded();
    await page.waitForFunction(
      (start) =>
        Number(
          getComputedStyle(
            document.querySelector(".story .timeline"),
          ).getPropertyValue("--read"),
        ) > Number(start),
      initial,
    );
    await page.waitForSelector(".to-top");
    await page.locator(".to-top").click();
    await page.waitForFunction(() => scrollY < 3);
    await page.setViewportSize({ width: 390, height: 844 });
    await go("/", ".stage svg");
    await page.waitForTimeout(1150);
    await shot("mobile");
    await page.locator(".burger").click();
    await page.waitForTimeout(350);
    await shot("menu");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".links", { state: "hidden" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() =>
      localStorage.setItem("yds_token", "local-fixture"),
    );
    await go("/ai-workforce", ".task-map");
    await page.locator(".task-map").scrollIntoViewIfNeeded();
    assert.equal(await page.locator(".task-map .running").count(), 1);
    await page.locator(".agents button").first().click();
    assert.equal(await page.locator(".task-map .flow").count(), 0);
    await page.locator(".agents button").first().click();
    assert.equal(await page.locator(".task-map .flow").count(), 1);
    const offset = await page
      .locator(".task-map .flow")
      .evaluate((el) => getComputedStyle(el).strokeDashoffset);
    await page.waitForFunction(
      (start) =>
        getComputedStyle(document.querySelector(".task-map .flow"))
          .strokeDashoffset !== start,
      offset,
    );
    await shot("map-fixture");
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await fit();
      assert.equal(
        await page
          .locator(".running")
          .evaluate((el) => getComputedStyle(el).animationName),
        "none",
      );
      for (const [route, selector] of [
        ["/", ".stage svg"],
        ["/services", ".capability"],
        ["/projects", ".project-window"],
        ["/company", ".timeline"],
        ["/about", ".steps"],
        ["/internships", "input"],
        ["/contact", "form"],
        ["/academy", "h1"],
        ["/ai-workforce", ".task-map"],
      ]) {
        await go(route, selector);
        await fit();
        if (route === "/") {
          assert.equal(await page.locator("canvas").count(), 0);

          if (width < 1320) {
            await page.locator(".burger").focus();
            await page.keyboard.press("Enter");
            await page.waitForSelector(".links.open");
            await page.waitForFunction(() =>
              document.activeElement.closest("nav"),
            );
            await page.keyboard.press("Escape");
            await page.waitForSelector(".links", { state: "hidden" });
            assert(
              await page
                .locator(".burger")
                .evaluate((e) => document.activeElement === e),
            );
          }
        }
      }
      console.log("PASS responsive and reduced motion", width);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS project details, story navigation, status graph, keyboard and console",
    );
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
