/** Messages between the panel, the background worker and the content script. */
export type PageContext = { url: string; title: string; text: string };

export type ToContent = { type: "toggle" } | { type: "close" } | { type: "get-page" };
export type FromPanel = { type: "close-panel" } | { type: "get-page" };

export const APP_URL = (import.meta.env.WXT_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
