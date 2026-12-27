import { isAiHiddenPath } from "@agent-vali/core/ai_turn";

/**
 * Only the app's own address is a link in the assistant's text: an address
 * planted in an email or a page could otherwise carry data out with one click
 * (docs/ai-guardrails-plan.md, step 4). Links on cards come from the tools.
 * Pages the AI side must not open (the AI monitor) are never links, even in the app.
 */
export function isAppLink(text: string, appUrl: string): boolean {
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) && !url.username && url.origin === new URL(appUrl).origin && !isAiHiddenPath(url.pathname);
  } catch {
    return false;
  }
}
