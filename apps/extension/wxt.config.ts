import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";

// The assistant extension (docs/extension-plan.md §2a): a corner button on
// every site opening the chat panel (an iframe of panel.html), Alt+J and the
// toolbar icon to toggle it. The AI runs in the web app; this only sends the
// user's Clerk session token with each message.

const appUrl = (process.env.WXT_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Clerk's Frontend API host is encoded in the publishable key (pk_test_<base64 host$>). */
function clerkFrontendApi(key: string | undefined): string | null {
  const encoded = key?.split("_")[2];
  if (!encoded) return null;
  try {
    return Buffer.from(encoded, "base64").toString("utf8").replace(/\$$/, "");
  } catch {
    return null;
  }
}

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: () => {
    const fapi = clerkFrontendApi(process.env.WXT_CLERK_PUBLISHABLE_KEY);
    return {
      name: "Agent Vali",
      description: "Asistentul AI pentru oportunități.",
      // A fixed key keeps the extension id stable, so the web app's AI_ALLOWED_EXTENSION_ID matches.
      ...(process.env.WXT_CRX_PUBLIC_KEY ? { key: process.env.WXT_CRX_PUBLIC_KEY } : {}),
      // cookies + the app host: Clerk reads the web app's session (syncHost).
      // alarms + notifications: X10, the badge and Chrome notifications.
      permissions: ["storage", "cookies", "alarms", "notifications"],
      host_permissions: [`${appUrl}/*`, ...(fapi ? [`https://${fapi}/*`] : [])],
      action: { default_title: "Agent Vali (Alt+J)" },
      commands: {
        "toggle-assistant": {
          suggested_key: { default: "Alt+J" },
          description: "Deschide sau închide asistentul",
        },
      },
      web_accessible_resources: [{ resources: ["panel.html"], matches: ["<all_urls>"] }],
    };
  },
  webExt: {
    // `pnpm dev:ext` opens its own Chrome profile so the extension's sign-in persists there.
    chromiumArgs: ["--user-data-dir=./.wxt/chrome-data"],
  },
});
