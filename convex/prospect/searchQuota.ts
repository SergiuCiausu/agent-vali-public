/**
 * Free-allowance counters for the search engines the contact-source waterfall
 * rotates through (config/contact_sources.json → search_engines).
 *
 * Each engine has a limit per period ("day", "month" or "lifetime"). The
 * counter is bumped inside a mutation, so two actions can't both take the
 * last free query. Counts are our own bookkeeping, not the provider's: if you
 * used an account elsewhere, lower its limit in the config.
 */
import { available, DEFAULT_ENGINES } from "./cs_search";
import { nextSearch, type EngineInfo, type EngineUse } from "../../packages/prospect/core/search_status";
import { internalMutation, query } from "../_readOnly";
import { v } from "convex/values";
import { requireCaller } from "./_auth";

export type Period = "day" | "month" | "lifetime";

export function periodKey(period: Period, now = new Date()): string {
  const iso = now.toISOString();
  if (period === "day") return iso.slice(0, 10);   // UTC day
  if (period === "month") return iso.slice(0, 7);  // calendar month (approximates the billing cycle)
  return "all";
}

const PROVIDER = "search_quota";

/** Take one query from an engine's free allowance. Returns ok=false when it's used up. */
export const tryConsume = internalMutation({
  args: { engine: v.string(), period: v.string(), limit: v.number() },
  handler: async (ctx, { engine, period, limit }) => {
    const key = `${engine}:${periodKey(period as Period)}`;
    const row = await ctx.db
      .query("providerCache")
      .withIndex("by_provider_key", q => q.eq("provider", PROVIDER).eq("key", key))
      .unique();
    const used = (row?.value as { used?: number } | undefined)?.used ?? 0;
    if (used >= limit) return { ok: false, used, limit };
    const value = { used: used + 1, limit };
    if (row) await ctx.db.patch(row._id, { value, fetchedAt: Date.now() });
    else await ctx.db.insert("providerCache", { provider: PROVIDER, key, value, fetchedAt: Date.now() });
    return { ok: true, used: used + 1, limit };
  },
});

/** Mark an engine's allowance as spent for this period (it returned 402/429 or a quota error). */
export const markExhausted = internalMutation({
  args: { engine: v.string(), period: v.string(), limit: v.number() },
  handler: async (ctx, { engine, period, limit }) => {
    const key = `${engine}:${periodKey(period as Period)}`;
    const row = await ctx.db
      .query("providerCache")
      .withIndex("by_provider_key", q => q.eq("provider", PROVIDER).eq("key", key))
      .unique();
    const value = { used: limit, limit, exhaustedAt: new Date().toISOString() };
    if (row) await ctx.db.patch(row._id, { value, fetchedAt: Date.now() });
    else await ctx.db.insert("providerCache", { provider: PROVIDER, key, value, fetchedAt: Date.now() });
  },
});

/** Current-period usage per engine, for the Discovery page. */
export const usage = query({
  args: { engines: v.array(v.object({ engine: v.string(), period: v.string() })) },
  handler: async (ctx, { engines }) => {
    await requireCaller(ctx);
    const out: Array<{ engine: string; period: string; periodKey: string; used: number; limit: number | null }> = [];
    for (const e of engines) {
      const pk = periodKey(e.period as Period);
      const row = await ctx.db
        .query("providerCache")
        .withIndex("by_provider_key", q => q.eq("provider", PROVIDER).eq("key", `${e.engine}:${pk}`))
        .unique();
      const val = row?.value as { used?: number; limit?: number } | undefined;
      out.push({ engine: e.engine, period: e.period, periodKey: pk, used: val?.used ?? 0, limit: val?.limit ?? null });
    }
    return out;
  },
});

/** The service the next search will use, with queries left, for the lead page. */
export const status = query({
  args: {},
  handler: async (ctx) => {
    await requireCaller(ctx);
    const row = await ctx.db.query("config").withIndex("by_key", q => q.eq("key", "contact_sources")).unique();
    const cfg = row?.value as { search_engines?: EngineInfo[] } | undefined;
    const engines = cfg?.search_engines ?? DEFAULT_ENGINES;
    const use: EngineUse[] = [];
    for (const e of engines) {
      if (!e.period) continue;
      const q2 = await ctx.db
        .query("providerCache")
        .withIndex("by_provider_key", q => q.eq("provider", PROVIDER).eq("key", `${e.engine}:${periodKey(e.period as Period)}`))
        .unique();
      use.push({ engine: e.engine, used: (q2?.value as { used?: number } | undefined)?.used ?? 0 });
    }
    return nextSearch(engines, use, available);
  },
});
