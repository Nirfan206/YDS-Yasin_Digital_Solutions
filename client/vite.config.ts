import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
if (
  process.env.RENDER &&
  (process.env.RENDER_GIT_BRANCH !== "staging/email-system" ||
    !/^https:\/\/yds-api-staging(?:-[a-z0-9]+)?\.onrender\.com$/.test(
      process.env.VITE_API_URL || "",
    ))
)
  throw Error("Invalid staging API target");
export default defineConfig({ plugins: [react()] });
