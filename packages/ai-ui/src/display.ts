import { answerDisplay, type ToolDisplay } from "@agent-vali/core/tool_display";
import { hasCard } from "./tool-part";
import type { UiMessage } from "./use-chat";

/**
 * card: the reply's cards carry it; its text is one spoken line, hidden
 * visually (kept for screen readers). docs/voice-kpis-plan.md §2.
 */
export function messageDisplay(m: UiMessage | undefined): ToolDisplay {
  if (!m || m.role !== "assistant") return "card+text";
  const tools = m.parts.flatMap((p) => (p.type === "tool" && !p.quiet ? [{ name: p.name, state: p.state, carded: p.state === "done" && hasCard(p.name, p.data) }] : []));
  return answerDisplay(tools);
}
