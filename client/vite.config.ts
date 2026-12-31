import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => {
  const env = process.env;
  const preview = command === "build" && mode === "preview-testing";
  const host = env.RENDER_EXTERNAL_HOSTNAME || "";
  const service = "yds-launch-preview";
  const isolated =
    env.RENDER === "true" &&
    env.RENDER_SERVICE_TYPE === "static" &&
    env.RENDER_SERVICE_NAME === service &&
    env.RENDER_GIT_BRANCH === "feature/yds-render-launch-preview" &&
    /^yds-launch-preview(?:-[a-z0-9]+)?\.onrender\.com$/.test(host);

  if (preview) {
    if (!isolated)
      throw new Error("Preview requires the dedicated Render static site.");
    const api = new URL(env.VITE_API_URL || "");
    if (
      api.protocol !== "https:" ||
      api.origin !== env.VITE_API_URL ||
      api.hostname === host ||
      api.hostname === "yasin-digital-solutions-5qr2.onrender.com" ||
      /(^|\.)yasindigitalsolutions\.space$/.test(api.hostname)
    )
      throw new Error("Set VITE_API_URL to an isolated HTTPS test API origin.");
  }

  return {
    plugins: [react()],
    define: {
      // Only the permitted origin enters the bundle. No browser-controlled toggle.
      __YDS_PREVIEW_ORIGIN__: JSON.stringify(
        preview && isolated && env.YDS_TEMPORARY_LAUNCH_BYPASS === "1"
          ? "https://" + host
          : null,
      ),
    },
  };
});
