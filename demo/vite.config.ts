import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The demo imports the real pipeline code from ../packages/prospect, the agent-vali rules from
// ../packages/core/src and the JSON config from ../config.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@prospect": fileURLToPath(new URL("../packages/prospect", import.meta.url)),
      "@config": fileURLToPath(new URL("../config", import.meta.url)),
      "@core": fileURLToPath(new URL("../packages/core/src", import.meta.url)),
    },
  },
  server: { fs: { allow: [".."] } },
});
