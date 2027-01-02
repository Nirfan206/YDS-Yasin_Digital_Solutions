// Isolated browser fixture. No requests reach a mailbox or the YDS API.
const { chromium } = require("playwright-core");
const express = require("../server/node_modules/express");
const assert = require("node:assert/strict");
const path = require("node:path");
const app = express();
const dist = path.join(__dirname, "dist");
app.use(express.static(dist));
app.get("*", (_, res) => res.sendFile(path.join(dist, "index.html")));
const server = app.listen(0, "127.0.0.1", async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const page = await b.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(15000);
    await page.addInitScript(() =>
      localStorage.setItem("yds_token", "fixture"),
    );
    const writes = [];
    const me = { id: "sample", role: "ADMIN", email: "admin@example.org" };
    await page.route("**/api/**", (r) => {
      const key = new URL(r.request().url()).pathname.slice(4);
      if (["PATCH", "POST"].includes(r.request().method()))
        writes.push([key, r.request().postDataJSON()]);
      let json = [];
      if (key === "/admin/stats") json = { recent: [] };
      if (key === "/experience")
        json = { now: Date.parse("2027-02-01"), events: [] };
      if (key === "/auth/me") json = me;
      if (key === "/admin/applications")
        json = {
          total: 1,
          items: [
            {
              id: "a1",
              user: { email: "student@example.org" },
              internship: { title: "Engineering" },
              status: "PENDING",
              createdAt: new Date(),
            },
          ],
        };
      if (key === "/admin/email")
        json = {
          me,
          templates: ["APPROVED", "REJECTED", "Custom"].map((workflow) => ({
            workflow,
            subject: "Subject",
            body: "Dear {{studentName}}",
          })),
          stats: [],
          quota: { daily: 500, minute: 10 },
          drafts: [],
          worker: true,
        };
      if (key === "/admin/email/preview")
        json = { subject: "Subject", html: "Hello", text: "Hello" };
      return r.fulfill({
        json,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    page.on("dialog", (d) => d.accept());
    page.on("pageerror", (e) => console.error(e.message));
    await page.goto("http://127.0.0.1:" + server.address().port + "/admin");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).first().click();
    await click("Applications");
    await click("Approve");
    await click("Cancel");
    assert.equal(writes.length, 0);
    await click("Reject");
    await click("Preview");
    await click("Send Rejection Email");
    await page.locator("dialog").waitFor({ state: "detached" });
    assert.equal(writes.at(-1)[0], "/admin/applications/a1");
    assert.equal(writes.at(-1)[1].email.to, "student@example.org");
    await click("Email Management");
    await click("Email Settings");
    await page.getByText(/Database connected/).waitFor();
    await click("Compose Email");
    await page.getByLabel("To", { exact: true }).fill("recipient@example.org");
    await click("Save Draft");
    await page.getByText(/Draft saved/).waitFor();
    assert.equal(writes.at(-1)[0], "/admin/email/draft");
  } finally {
    await b.close();
    server.close();
  }
});
