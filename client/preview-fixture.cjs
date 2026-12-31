// Serve the compiled artifact under simulated HTTPS origins without contacting Render.
const path = require("node:path");
const origin = "https://yds-launch-preview-fixture.onrender.com";
async function mount(page, site = origin) {
  await page.route(site + "/**", (route) => {
    const file = new URL(route.request().url()).pathname;
    const asset =
      /^\/assets\/[\w.-]+$/.test(file) ||
      /^\/[\w-]+\.(png|svg|ico)$/.test(file);
    return route.fulfill({
      path: path.join(__dirname, process.env.TEST_DIST || "dist", asset ? file : "index.html"),
    });
  });
  return site;
}
module.exports = { mount };
