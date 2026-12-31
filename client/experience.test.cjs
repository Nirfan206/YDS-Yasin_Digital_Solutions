// Run after building client. Uses local Chrome and isolated API fixtures.
const { chromium } = require("playwright-core"),
  express = require("../server/node_modules/express"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const app = express(),
  dir = path.resolve(__dirname, "dist");
app.use(express.static(dir));
app.get("*", (_, res) => res.sendFile(path.join(dir, "index.html")));
const server = app.listen(0, "127.0.0.1", async () => {
  let b;
  try {
    b = await chromium.launch({ channel: "chrome", headless: true });
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(10000);
    const base = "http://127.0.0.1:" + server.address().port;
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("ERR_FAILED"))
        errors.push(m.text());
    });
    const T = Date.parse("2026-12-31T18:30:00Z");
    let now = T - 60000,
      offline = false,
      slow = false,
      role = "ADMIN",
      status = "ASSIGNED",
      writes = 0;
    const event = {
      id: "launch",
      name: "New Year",
      start: new Date(T).toISOString(),
      end: new Date(T + 86400000).toISOString(),
      enabled: true,
      priority: 50,
      theme: "newyear",
      intensity: "medium",
      routes: ["*"],
      reduced: "static",
      decorations: true,
      announcement: "Happy New Year from Yasin Digital Solutions",
    };
    let events = [event];
    const course = {
      title: "Course fixture",
      id: "course",
      description: "Test",
      category: "Engineering",
      price: 100,
      modules: [{ title: "Outline", id: "m", lessons: [] }],
    };
    const adminRequests = [];
    let published = false,
      approved = false,
      assigned = [];
    await p.route("**/api/**", async (r) => {
      const req = r.request(),
        url = new URL(req.url()).pathname.slice(4);
      let json = [];
      if (url.startsWith("/admin/")) adminRequests.push(url);
      const internship = { title: "Test programme" };
      const user = { email: "test@example.org" };
      if (url === "/admin/internships")
        json = [
          {
            ...internship,
            id: "listing",
            mode: "ONLINE",
            durationMonths: 3,
            isPublished: published,
            _count: { applications: 1, enrollments: 0 },
          },
        ];
      if (url === "/admin/internships/listing" && req.method() === "PATCH")
        published = req.postDataJSON().isPublished;
      if (url === "/admin/applications")
        json = {
          items: approved
            ? []
            : [
                {
                  id: "candidate",
                  status: "PENDING",
                  user,
                  internship,
                  createdAt: new Date(now).toISOString(),
                },
              ],
          total: approved ? 0 : 1,
        };
      if (url === "/admin/applications/candidate" && req.method() === "PATCH")
        approved = req.postDataJSON().status === "APPROVED";
      if (url === "/admin/enrollments") json = { items: [], total: 0 };
      if (url === "/admin/internship-tasks/recipients")
        json = [{ id: "enrollment", user, internship }];
      if (url === "/admin/internship-tasks" && req.method() === "POST")
        assigned = req.postDataJSON().enrollmentIds;
      if (url === "/experience") {
        if (offline) return r.abort();
        if (slow) await new Promise((resolve) => setTimeout(resolve, 850));
        json = { now, events };
      }
      if (url === "/auth/login") json = { token: "fixture" };
      if (url === "/auth/me")
        json = { role, email: "test@example.org", id: "u" };
      if (url === "/admin/stats") json = { recent: [], users: 3 };
      if (url === "/admin/experience") {
        if (req.method() === "PUT") writes++;
        json = { events, revision: null, now };
      }
      if (url === "/academy/courses") json = [course];
      if (url === "/academy/courses/course") json = course;
      if (url.endsWith("/submit")) status = "SUBMITTED";
      if (url.endsWith("/review")) status = req.postDataJSON().status;
      if (url.endsWith("/internship-tasks"))
        json = {
          total: 1,
          approved: 0,
          items: [
            {
              id: "a",
              status,
              enrollment: {
                status: "ACTIVE",
                user: { email: "test@example.org" },
                internship: { title: "Internship" },
              },
              task: {
                title: "Assignment",
                instructions: "Instructions",
                resources: [],
                priority: "HIGH",
              },
              submissions:
                status === "ASSIGNED"
                  ? []
                  : [
                      {
                        id: "s",
                        description: "Submitted",
                        attachments: [],
                        status: status === "SUBMITTED" ? "PENDING" : status,
                      },
                    ],
            },
          ],
        };
      await r.fulfill({
        json,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    const go = (route) => p.goto(base + route);
    const wait = (sel) => p.waitForSelector(sel);
    const shot = async (name) => {
      if (process.env.SHOTS) {
        await p.waitForTimeout(580);
        await p.screenshot({
          path: path.join(process.env.SHOTS, name + ".png"),
        });
      }
    };
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    for (const route of ["/internships", "/internships/listing"]) {
      await go(route);
      await wait(".clock");
      assert.equal(await p.locator(".console,form,nav").count(), 0);
    }
    await go("/admin/internships");
    await p.waitForURL("**/login");
    await wait("input[name=email]");
    await go("/register");
    await wait("input[name=fullName]");
    assert.deepEqual(adminRequests, []);
    await go("/services");
    await wait(".clock");
    await p.waitForFunction(
      () => document.querySelectorAll(".clock b")[2].textContent === "01",
    );
    await p.reload();
    await wait(".clock");
    now = T - 7200000;
    await go("/");
    await wait(".clock");
    assert.equal(await p.locator("a, button, form").count(), 0);
    await shot("launch");
    await p.setViewportSize({ width: 360, height: 800 });
    await shot("mobile");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await p
        .locator(".orbits")
        .evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    now = T - 10000;
    await p.reload();
    await p.waitForFunction(
      () => document.querySelectorAll(".clock b")[3].textContent === "10",
    );
    now = T - 1000;
    await p.reload();
    await p.waitForFunction(
      () => document.querySelectorAll(".clock b")[3]?.textContent === "01",
    );
    await p.waitForTimeout(1250);
    await wait(".clock");
    assert.equal(await p.locator(".midnight,.hero").count(), 0);
    // An elapsed local second cannot substitute for a server response.
    offline = true;
    await p.getByText(/Reconnecting/).waitFor();
    await wait(".clock");
    assert.equal(await p.locator(".midnight,.hero").count(), 0);
    offline = false;
    now = T;
    await p.evaluate(() => window.dispatchEvent(new Event("online")));
    await wait(".midnight-services");
    await shot("static");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(await p.locator(".midnight canvas").count(), 0);
    await wait(".hero");
    assert.equal(await p.locator("canvas").count(), 0);
    await click("Menu");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".links.open").count(), 0);
    now = T + 1;
    await p.reload();
    await wait(".newyear");
    await wait(".hero");
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.emulateMedia({ reducedMotion: "no-preference" });
    now = T - 1500;
    await go("/projects");
    await wait(".clock");
    assert.equal(await p.locator("a, button, form").count(), 0);
    await p.waitForFunction(
      () => document.querySelectorAll(".clock b")[3]?.textContent === "01",
    );
    now = T;
    await wait(".midnight canvas");
    await shot("fireworks");
    await wait(".midnight-logo");
    await p.getByRole("heading", { name: "HAPPY NEW YEAR 2027" }).waitFor();
    await p.getByText("Welcome to a New Era of Digital Innovation").waitFor();
    await p.waitForTimeout(550);
    await shot("greeting");
    await wait(".midnight-services");
    assert.equal(await p.locator(".midnight-services li").count(), 8);
    await p.waitForTimeout(650);
    await shot("services");
    await wait(".hero");
    assert.equal(new URL(p.url()).pathname, "/");
    console.log(
      "PASS link-free countdown, reduced-motion greeting, fireworks, logo, greeting, services, automatic homepage",
    );
    await p.addInitScript(() => {
      const old = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (k, ...args) {
        return k === "webgl2" ? null : old.call(this, k, ...args);
      };
    });
    await p.emulateMedia({ reducedMotion: "no-preference" });
    now = T + 5000;
    await p.reload();
    await wait(".stage svg");
    await p.waitForTimeout(500);
    await shot("newyear");
    events = [
      event,
      {
        ...event,
        id: "overlap",
        theme: "pongal",
        announcement: "Happy Pongal",
        priority: 90,
        end: new Date(now + 2000).toISOString(),
      },
    ];
    await p.reload();
    await wait(".pongal");
    await shot("pongal");
    await wait(".newyear");
    now = T + 86400000;
    await p.reload();
    await wait(".hero");
    assert.equal(await p.locator(".season").count(), 0);
    offline = true;
    await p.reload();
    await p.getByText(/Reconnecting/).waitFor();
    offline = false;
    slow = true;
    await p.evaluate(() => window.dispatchEvent(new Event("online")));
    await wait(".hero");
    slow = false;
    console.log(
      "PASS gate, refresh, clock, event selection, expiration, offline recovery, slow sync, keyboard, reduced motion, WebGL fallback",
    );
    await go("/academy");
    await p.getByText("Course fixture").click();
    await p.locator("summary").click();
    await wait("details[open]");
    now = T - 90000;
    async function login(user) {
      role = user;
      await go("/login");
      await p.fill("input[name=email]", "test@example.org");
      await p.fill("input[name=password]", "fixture");
      await click("Login");
    }
    await login("INTERN");
    await p.fill("textarea[name=description]", "Work");
    await click("Submit work");
    await p.getByText("SUBMITTED", { exact: true }).waitFor();
    await go("/admin/internships");
    await p.waitForURL("**/portal");
    await go("/admin/experience");
    await wait("h1");
    await p.waitForURL("**/portal");
    async function assertGatedHome() {
      const auth = p.waitForResponse((r) => r.url().endsWith("/auth/me"));
      await go("/");
      await auth;
      await p.waitForFunction(
        () => document.querySelectorAll(".clock b")[2]?.textContent === "01",
      );
      await p.waitForTimeout(300);
      assert.equal(await p.locator(".hero, .midnight, .nav").count(), 0);
      await wait(".clock");
    }
    await assertGatedHome();
    await go("/portal");
    await click("Logout");
    assert.deepEqual(adminRequests, []);
    await login("ADMIN");
    await wait(".console");
    await p
      .locator("header")
      .getByRole("link", { name: "Internships", exact: true })
      .click();
    await p.waitForURL("**/admin/internships");
    await p.reload();
    await wait("input[name=title]");
    await click("Publish");
    await p.getByRole("button", { name: "Unpublish", exact: true }).waitFor();
    assert.equal(published, true);
    await click("Applications");
    await click("Approve");
    await p.getByText("Approved and enrolled", { exact: true }).waitFor();
    assert.equal(approved, true);
    await click("Enrollments");
    await p.waitForURL("**/admin/enrollments");
    await click("Tasks");
    await p.getByText("Assign a project or task").click();
    await p.fill("input[name=title]", "Review project");
    await p.fill("textarea[name=description]", "Build a page");
    await p.fill("textarea[name=instructions]", "Test responsive layout");
    await p.check("input[name=enrollmentIds]");
    await click("Assign work");
    await p.getByText("Work assigned", { exact: true }).waitFor();
    assert.deepEqual(assigned, ["enrollment"]);
    await click("Review submission");
    await p.fill("textarea[name=feedback]", "Changes");
    await click("Save review");
    await p.getByText("CHANGES REQUESTED", { exact: true }).waitFor();
    events = [event];
    await go("/admin/experience");
    await p
      .locator("article")
      .filter({ hasText: "New Year" })
      .getByRole("button", { name: "Edit" })
      .click();
    await click("Preview");
    await wait(".sample");
    assert.equal(writes, 0);
    await click("Publish");
    await p.waitForFunction(() => !document.querySelector(".sample"));
    assert.equal(writes, 1);
    await assertGatedHome();
    await go("/internships");
    await wait(".clock");
    assert.equal(await p.locator(".console").count(), 0);
    console.log(
      "PASS guest and intern restrictions, registration, admin listings, approval, enrollment navigation, assignment, review and public countdown",
    );
    await go("/admin");
    await wait(".console");
    await click("Logout");
    await go("/");
    await wait(".clock");
    assert.deepEqual(errors, []);
    console.log(
      "PASS Academy, login, logout, role checks, submission, review, admin preview, publish, admin and intern countdown, direct admin access, no unexpected console errors",
    );
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await b?.close();
    server.close();
  }
});
