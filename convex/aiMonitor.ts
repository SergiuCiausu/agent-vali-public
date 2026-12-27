/**
 * AI monitor (docs/ai-monitor-plan.md): one row per assistant turn, and the
 * background Claude calls from the cost ledger (claudeCalls).
 *
 * Who sees what: every member sees their own turns and calls; a supervisor
 * (SUPERVISOR_EMAILS) may also look at one person or the whole team. Only
 * metadata and a short redacted preview are stored, never the conversation.
 *
 * Writing: only the chat route, which holds AI_MONITOR_SECRET. The owner comes
 * from the session, never from the request.
 *
 * SECURITY (plan B4): the rows hold text written by users and, through the
 * signals, the names of tools that read outside text. Never send this data to a
 * model. If that is ever wanted, fence it (fenceUntrusted + UNTRUSTED_RULE) and give
 * that model no tools. The page shows it as plain text only.
 */
import { v, ConvexError } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internalMutation, mutation, query, type QueryCtx } from "./_readOnly";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { isSupervisor, memberEmail, requireMember } from "./_owner";
import { costUsd } from "./claudeLog";
import { sameSecret } from "../packages/core/src/google_oidc";
import { redactSecrets } from "../packages/core/src/secrets";
import { clampTurn, DIFFICULTY_VERSION, difficultyOf, percentile, type TurnRecord } from "../packages/core/src/ai_turn";
import { bucharestDay, formatDateTime, formatInteger } from "../packages/core/src/format";

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 90;
const PREVIEW_DAYS = 30;
/** The most rows one summary reads; at this team's size a month is far below it. */
const SUMMARY_CAP = 5000;
/** The ledger's chat rows: the turns already show them. */
const CHAT_PURPOSES = new Set(["assistant", "assistant_title"]);

const turnV = v.object({
  threadId: v.optional(v.string()),
  kind: v.union(v.literal("message"), v.literal("confirm")),
  surface: v.string(),
  at: v.number(),
  totalMs: v.number(),
  beginMs: v.number(),
  firstEventMs: v.optional(v.number()),
  modelMs: v.number(),
  toolMs: v.number(),
  titleMs: v.optional(v.number()),
  model: v.string(),
  tier: v.string(),
  effort: v.string(),
  steps: v.number(),
  stop: v.string(),
  contextTokens: v.number(),
  inputTokens: v.number(),
  cacheWriteTokens: v.number(),
  cacheReadTokens: v.number(),
  outputTokens: v.number(),
  historyMessages: v.number(),
  promptChars: v.number(),
  attachments: v.object({ files: v.number(), pageChars: v.number(), screen: v.boolean(), scope: v.boolean() }),
  tools: v.array(v.object({ tool: v.string(), ms: v.number(), ok: v.boolean(), step: v.number() })),
  toolErrors: v.number(),
  writesProposed: v.number(),
  writesApproved: v.number(),
  writesDeclined: v.number(),
  signals: v.array(v.object({ source: v.string(), signal: v.string() })),
  tainted: v.boolean(),
  preview: v.string(),
});

/** One turn, from the chat route. Refused without the server's secret. */
export const record = mutation({
  args: { secret: v.string(), turn: turnV },
  handler: async (ctx, { secret, turn }) => {
    if (!(await sameSecret(secret, process.env.AI_MONITOR_SECRET?.trim()))) throw new ConvexError("Nepermis.");
    const ownerEmail = await requireMember(ctx);
    const t = clampTurn(turn as TurnRecord);
    // A thread that isn't the caller's is dropped, not trusted.
    let threadId: Id<"aiThreads"> | undefined;
    if (t.threadId) {
      const id = ctx.db.normalizeId("aiThreads", t.threadId);
      const thread = id ? await ctx.db.get(id) : null;
      if (thread && thread.ownerEmail === ownerEmail) threadId = id!;
    }
    const { difficulty, score } = difficultyOf(t);
    const { threadId: _drop, ...rest } = t;
    await ctx.db.insert("aiTurns", {
      ...rest,
      ...(threadId ? { threadId } : {}),
      ownerEmail,
      toolCount: t.tools.length,
      difficulty,
      difficultyScore: score,
      difficultyVersion: DIFFICULTY_VERSION,
      // The turn's model only; the title (Haiku) is in the ledger as assistant_title.
      usd: costUsd(t.model, { input: t.inputTokens + t.cacheWriteTokens, output: t.outputTokens, cacheRead: t.cacheReadTokens }),
      flagged: t.signals.length > 0 || t.tainted,
      preview: redactSecrets(t.preview),
    });
  },
});

/** Who is looking: their email and whether they may see the team. */
export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const email = await memberEmail(ctx);
    return email ? { email, supervisor: isSupervisor(email) } : null;
  },
});

/** "me" (default), "all", or one person's email. Only a supervisor gets anything but their own. */
type Who = { all: true } | { all: false; email: string };
function whoFor(email: string, who: string | undefined): Who {
  if (!who || who === "me" || !isSupervisor(email)) return { all: false, email };
  if (who === "all") return { all: true };
  return { all: false, email: who.trim().toLowerCase() };
}

function turnsSince(ctx: QueryCtx, who: Who, since: number) {
  return who.all
    ? ctx.db.query("aiTurns").withIndex("by_at", (q) => q.gte("at", since))
    : ctx.db.query("aiTurns").withIndex("by_owner_at", (q) => q.eq("ownerEmail", who.email).gte("at", since));
}

const daysV = v.number();
const sinceOf = (days: number) => Date.now() - Math.min(Math.max(1, Math.round(days)), KEEP_DAYS) * DAY_MS;

/** The turns table, newest first. */
export const list = query({
  args: {
    paginationOpts: paginationOptsValidator,
    days: daysV,
    who: v.optional(v.string()),
    flaggedOnly: v.optional(v.boolean()),
    difficulty: v.optional(v.string()),
    surface: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const email = await requireMember(ctx);
    let q = turnsSince(ctx, whoFor(email, a.who), sinceOf(a.days)).order("desc");
    if (a.flaggedOnly) q = q.filter((f) => f.eq(f.field("flagged"), true));
    if (a.difficulty) q = q.filter((f) => f.eq(f.field("difficulty"), a.difficulty!));
    if (a.surface) q = q.filter((f) => f.eq(f.field("surface"), a.surface!));
    const res = await q.paginate(a.paginationOpts);
    // Dates and numbers are formatted on the server (apps/web/src/lib/format.ts is server-only).
    return { ...res, page: res.page.map((r) => ({ ...r, atText: formatDateTime(r.at), contextText: formatInteger(r.contextTokens) })) };
  },
});

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** Figures, series and breakdowns for the range. */
export const summary = query({
  args: { days: daysV, who: v.optional(v.string()) },
  handler: async (ctx, { days, who }) => {
    const email = await memberEmail(ctx);
    if (!email) return null;
    const w = whoFor(email, who);
    const rows = await turnsSince(ctx, w, sinceOf(days)).order("desc").take(SUMMARY_CAP);
    const total = rows.map((r) => r.totalMs);
    const first = rows.flatMap((r) => (r.firstEventMs !== undefined ? [r.firstEventMs] : []));
    const context = rows.map((r) => r.contextTokens);
    const toolCount = rows.reduce((s, r) => s + r.toolCount, 0);
    const toolErrors = rows.reduce((s, r) => s + r.toolErrors, 0);

    const byDay = new Map<string, Doc<"aiTurns">[]>();
    for (const r of rows) {
      const d = bucharestDay(r.at);
      byDay.set(d, [...(byDay.get(d) ?? []), r]);
    }
    const tools = new Map<string, { n: number; ms: number; errors: number }>();
    for (const r of rows)
      for (const t of r.tools) {
        const s = tools.get(t.tool) ?? { n: 0, ms: 0, errors: 0 };
        tools.set(t.tool, { n: s.n + 1, ms: s.ms + t.ms, errors: s.errors + (t.ok ? 0 : 1) });
      }
    const count = <K extends string>(key: (r: Doc<"aiTurns">) => K) => {
      const m: Record<string, number> = {};
      for (const r of rows) m[key(r)] = (m[key(r)] ?? 0) + 1;
      return m;
    };

    return {
      me: email,
      supervisor: isSupervisor(email),
      scope: w.all ? "all" : w.email,
      capped: rows.length === SUMMARY_CAP,
      turns: rows.length,
      p50Ms: percentile(total, 50),
      p95Ms: percentile(total, 95),
      p50FirstMs: percentile(first, 50),
      avgContext: avg(context) === null ? null : round(avg(context)!),
      p95Context: percentile(context, 95),
      toolCount,
      toolErrorRate: toolCount ? round(toolErrors / toolCount, 3) : null,
      usd: round(rows.reduce((s, r) => s + r.usd, 0), 4),
      flagged: rows.filter((r) => r.flagged).length,
      tainted: rows.filter((r) => r.tainted).length,
      byDay: [...byDay]
        .map(([day, rs]) => ({ day, n: rs.length, p50: percentile(rs.map((r) => r.totalMs), 50)!, p95: percentile(rs.map((r) => r.totalMs), 95)! }))
        .sort((a, b) => a.day.localeCompare(b.day)),
      byDifficulty: count((r) => r.difficulty),
      byStop: count((r) => r.stop),
      bySurface: count((r) => r.surface),
      topTools: [...tools]
        .map(([tool, s]) => ({ tool, n: s.n, avgMs: round(s.ms / s.n), errors: s.errors }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 12),
      scatter: rows.slice(0, 500).map((r) => ({ context: r.contextTokens, ms: r.totalMs, difficulty: r.difficulty })),
      people: isSupervisor(email) ? [...new Set(rows.map((r) => r.ownerEmail))].sort() : [],
    };
  },
});

/** Background Claude calls (need splitting, email reading, offers, prospecting…), grouped by purpose. */
export const background = query({
  args: { days: daysV, who: v.optional(v.string()) },
  handler: async (ctx, { days, who }) => {
    const email = await memberEmail(ctx);
    if (!email) return null;
    const w = whoFor(email, who);
    const since = sinceOf(days);
    const all = w.all
      ? await ctx.db.query("claudeCalls").withIndex("by_at", (q) => q.gte("at", since)).order("desc").take(SUMMARY_CAP)
      : await ctx.db.query("claudeCalls").withIndex("by_owner_at", (q) => q.eq("ownerEmail", w.email).gte("at", since)).order("desc").take(SUMMARY_CAP);
    const rows = all.filter((r) => !CHAT_PURPOSES.has(r.purpose));
    const groups = new Map<string, Doc<"claudeCalls">[]>();
    for (const r of rows) groups.set(r.purpose, [...(groups.get(r.purpose) ?? []), r]);
    const timed = rows.flatMap((r) => (r.ms !== undefined ? [r.ms] : []));
    return {
      calls: rows.length,
      usd: round(rows.reduce((s, r) => s + r.usd, 0), 4),
      failures: rows.filter((r) => !r.ok).length,
      p50Ms: percentile(timed, 50),
      p95Ms: percentile(timed, 95),
      byPurpose: [...groups]
        .map(([purpose, rs]) => {
          const ms = rs.flatMap((r) => (r.ms !== undefined ? [r.ms] : []));
          return {
            purpose,
            n: rs.length,
            failures: rs.filter((r) => !r.ok).length,
            usd: round(rs.reduce((s, r) => s + r.usd, 0), 4),
            avgInput: round(avg(rs.map((r) => r.inputTokens + r.cacheReadTokens)) ?? 0),
            avgOutput: round(avg(rs.map((r) => r.outputTokens)) ?? 0),
            p50Ms: percentile(ms, 50),
            p95Ms: percentile(ms, 95),
          };
        })
        .sort((a, b) => b.n - a.n),
      recent: rows.slice(0, 40).map((r) => ({
        id: r._id,
        at: r.at,
        atText: formatDateTime(r.at),
        purpose: r.purpose,
        model: r.model,
        ownerEmail: r.ownerEmail,
        input: r.inputTokens + r.cacheReadTokens,
        output: r.outputTokens,
        ms: r.ms ?? null,
        usd: r.usd,
        ok: r.ok,
      })),
    };
  },
});

const PRUNE_BATCH = 500;

/** Daily: turns older than 90 days go; previews older than 30 days are cleared. */
export const prune = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const old = await ctx.db.query("aiTurns").withIndex("by_at", (q) => q.lt("at", now - KEEP_DAYS * DAY_MS)).take(PRUNE_BATCH);
    for (const r of old) await ctx.db.delete(r._id);
    const stale = await ctx.db
      .query("aiTurns")
      .withIndex("by_at", (q) => q.lt("at", now - PREVIEW_DAYS * DAY_MS))
      .filter((f) => f.neq(f.field("preview"), ""))
      .take(PRUNE_BATCH);
    for (const r of stale) await ctx.db.patch(r._id, { preview: "" });
    if (old.length === PRUNE_BATCH || stale.length === PRUNE_BATCH) await ctx.scheduler.runAfter(0, internal.aiMonitor.prune, {});
  },
});
