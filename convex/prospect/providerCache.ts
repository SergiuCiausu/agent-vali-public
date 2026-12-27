import { mutation, query, internalQuery, internalMutation, type QueryCtx, type MutationCtx } from "../_readOnly";
import { v } from "convex/values";
import { requireCaller } from "./_auth";
import type { ObjectType } from "convex/values";

/**
 * API-response cache for paid providers (listafirme). Replaces cache/<provider>/
 * on disk. Queries can't rely on Date.now(), so `get` returns fetchedAt and the
 * caller decides whether the entry is still fresh.
 */

const getArgs = { provider: v.string(), key: v.string() };
async function getHandler(ctx: QueryCtx, { provider, key }: ObjectType<typeof getArgs>) {
    const row = await ctx.db
      .query("providerCache")
      .withIndex("by_provider_key", (q) => q.eq("provider", provider).eq("key", key))
      .unique();
    return row ? { value: row.value, fetchedAt: row.fetchedAt } : null;
  }

export const get = query({
  args: getArgs,
  handler: async (ctx, a) => {
    await requireCaller(ctx);
    return getHandler(ctx, a);
  },
});

/** Same as `get`, for Convex's own jobs (which run without a signed-in user). */
export const getInternal = internalQuery({
  args: getArgs,
  handler: getHandler,
});

const setArgs = { provider: v.string(), key: v.string(), value: v.any() };
async function setHandler(ctx: MutationCtx, { provider, key, value }: ObjectType<typeof setArgs>) {
    const fetchedAt = Date.now();
    const existing = await ctx.db
      .query("providerCache")
      .withIndex("by_provider_key", (q) => q.eq("provider", provider).eq("key", key))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { value, fetchedAt });
      return existing._id;
    }
    return await ctx.db.insert("providerCache", { provider, key, value, fetchedAt });
  }

export const set = mutation({
  args: setArgs,
  handler: async (ctx, a) => {
    await requireCaller(ctx);
    return setHandler(ctx, a);
  },
});

/** Same as `set`, for Convex's own jobs (which run without a signed-in user). */
export const setInternal = internalMutation({
  args: setArgs,
  handler: setHandler,
});
