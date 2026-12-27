/**
 * Claude spend of the scout package's jobs (web scout, supplier finder) into
 * claudeLog, summed per purpose so one job writes a few rows, not one per call.
 * No Convex function definitions here.
 */
import type { ActionCtx } from "./_readOnly";
import { internal } from "./_generated/api";
import { costUsd } from "./claudeLog";
import type { AiUsage } from "../packages/scout/src/ai.ts";
import { SERPER_USD_PER_QUERY } from "../packages/scout/src/discover_input.ts";

/**
 * Logs and empties `usage`; returns the USD it cost (tokens + searches).
 * `google_search` rows are Serper queries: no tokens, their own price.
 */
export async function logScoutUsage(ctx: ActionCtx, ownerEmail: string, usage: AiUsage[], model: string, prefix = "scout"): Promise<number> {
  const by = new Map<string, AiUsage>();
  for (const u of usage) {
    const s = by.get(u.purpose) ?? { ...u, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, searches: 0, ok: true };
    s.inputTokens += u.inputTokens;
    s.outputTokens += u.outputTokens;
    s.cacheReadTokens += u.cacheReadTokens;
    s.searches += u.searches;
    s.ok &&= u.ok;
    by.set(u.purpose, s);
  }
  let usd = 0;
  for (const s of by.values()) {
    const google = s.purpose === "google_search";
    await ctx.runMutation(internal.claudeLog.log, {
      ownerEmail,
      purpose: `${prefix}_${s.purpose}`,
      model: google ? "serper" : model,
      inputTokens: s.inputTokens,
      outputTokens: s.outputTokens,
      cacheReadTokens: s.cacheReadTokens,
      ...(google ? { serperSearches: s.searches } : { webSearches: s.searches }),
      ok: s.ok,
    });
    usd += google ? s.searches * SERPER_USD_PER_QUERY : costUsd(model, { input: s.inputTokens, output: s.outputTokens, cacheRead: s.cacheReadTokens }) + s.searches * 0.01;
  }
  usage.length = 0;
  return usd;
}
