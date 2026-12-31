import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ command, mode, isPreview }) => ({
  plugins: [react()],
  define: {
    // Temporary local testing only. Every build, including --mode development, stays gated.
    "import.meta.env.YDS_TEMPORARY_LAUNCH_BYPASS": JSON.stringify(
      command === "serve" &&
        !isPreview &&
        mode === "development" &&
        process.env.YDS_TEMPORARY_LAUNCH_BYPASS === "1",
    ),
  },
}));
