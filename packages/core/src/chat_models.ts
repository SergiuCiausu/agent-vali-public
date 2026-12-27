/**
 * The chat's model and effort picker (docs/commander-plan.md step 6, from lead-discovery'
 * ai-assistant-tools-plan.md §9): Rapid (Haiku), Echilibrat (Sonnet, the default) and
 * Atent (Opus), each with an effort. Pure, safe in the browser and on the server.
 * Prices for these ids: convex/claudeLog.ts PRICES.
 */
export type ChatTier = "haiku" | "sonnet" | "opus";
export type ChatEffort = "low" | "medium" | "high";
export type ChatModel = { tier: ChatTier; effort: ChatEffort };

export const CHAT_TIERS: readonly ChatTier[] = ["haiku", "sonnet", "opus"];
export const CHAT_EFFORTS: readonly ChatEffort[] = ["low", "medium", "high"];

export const CHAT_MODEL_IDS: Record<ChatTier, string> = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" };

export const CHAT_TIER_LABELS: Record<ChatTier, { label: string; hint: string }> = {
  haiku: { label: "Rapid", hint: "Haiku · cel mai ieftin" },
  sonnet: { label: "Echilibrat", hint: "Sonnet · implicit" },
  opus: { label: "Atent", hint: "Opus · cel mai scump" },
};

export const EFFORT_LABELS: Record<ChatEffort, string> = { low: "Efort redus", medium: "Efort mediu", high: "Efort ridicat" };

/** The effort a tier starts at when picked: low for chat, medium on Opus. */
export const DEFAULT_EFFORT: Record<ChatTier, ChatEffort> = { haiku: "low", sonnet: "low", opus: "medium" };

export const DEFAULT_CHAT_MODEL: ChatModel = { tier: "sonnet", effort: "low" };

export const isChatTier = (x: unknown): x is ChatTier => typeof x === "string" && (CHAT_TIERS as readonly string[]).includes(x);
export const isChatEffort = (x: unknown): x is ChatEffort => typeof x === "string" && (CHAT_EFFORTS as readonly string[]).includes(x);

/** A stored or sent choice, or the default for what's missing or unknown. */
export function chatModelOf(x: unknown): ChatModel {
  const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  const tier = isChatTier(o.tier) ? o.tier : DEFAULT_CHAT_MODEL.tier;
  return { tier, effort: isChatEffort(o.effort) ? o.effort : DEFAULT_EFFORT[tier] };
}
