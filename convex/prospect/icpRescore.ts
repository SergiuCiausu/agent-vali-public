/**
 * ICP scoring inputs and the automatic rescore (pipeline-50-plan.md, Batch 1).
 *
 *  - `scoringInputsFor`: everything scoreLead reads besides the business payload
 *    (discovery facts, contacts, financials, ANAF status). Shared by score-icp,
 *    run-cold and the automatic rescore, so they all score the same way.
 *  - `scheduleRescore`: called when a lead's business record, a linked contact or
 *    its financials change. Debounced: at most one rescore per lead per hour, and
 *    a pending one picks up every change made before it runs.
 *  - The automatic rescore only writes a new `icp_score` record. It never moves
 *    the stage: only score-icp moves a `discovered` lead (#4).
 */
import { internalAction, internalMutation, internalQuery, query, type ActionCtx, type MutationCtx, type QueryCtx } from "../_readOnly";
import { skipsDiscovery } from "../../packages/prospect/core/contact_goals";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { access, requireLead, visibleLeads } from "./_access";
import {
  companyStatus, financialSignals, scoreLead,
  type AnafRawLike, type ContactSignal, type FinYear, type Qualification, type ScoreResult, type ScoringInputs, type ScoringSignals,
} from "../../packages/prospect/core/icp_score";
import type { BusinessPayload } from "../../packages/prospect/core/schemas";

function newUlid(): string {
  const t = Date.now().toString(36).toUpperCase().padStart(10, "0");
  const r = Array.from({ length: 16 }, () => Math.floor(Math.random() * 32).toString(32).toUpperCase()).join("");
  return (t + r).slice(0, 26);
}

/** Stages the automatic rescore leaves alone: not scored yet, or closed as not a fit. */
const NO_AUTO_RESCORE = new Set<string | null>([null, "discovered", "rejected", "audit_declined", "lost"]);

const MIN_DELAY_MS = 2 * 60_000;
const DEBOUNCE_MS = 60 * 60_000;

// --- inputs ------------------------------------------------------------------------

export const _contactsForLead = internalQuery({
  args: { leadId: v.string() },
  handler: async (ctx, { leadId }): Promise<ContactSignal[]> => {
    const all = await ctx.db.query("contacts").collect();
    return all
      .filter((c) => c.linkedLeadIds.includes(leadId))
      .map((c) => {
        const p = (c.profile ?? {}) as { kind?: string | null; role_group?: string | null; seniority?: string | null; title?: string | null };
        return { kind: p.kind ?? null, role_group: p.role_group ?? null, seniority: p.seniority ?? null, title: p.title ?? null };
      });
  },
});

/** Everything scoreLead reads for this lead, besides the business payload. */
export async function scoringInputsFor(ctx: ActionCtx, leadId: string, business: BusinessPayload): Promise<{ discovery: ScoringSignals | null; extra: Omit<ScoringInputs, "discovery"> }> {
  const cui = business.national_ids?.cui ?? null;
  const [found, jobs, contacts, sources, years] = await Promise.all([
    ctx.runQuery(internal.prospect.contactDiscovery.latestForLeadInternal, { leadId }) as Promise<ScoringSignals | null>,
    ctx.runQuery(internal.prospect.jobPostings.hiringFactsInternal, { leadId }),
    ctx.runQuery(internal.prospect.icpRescore._contactsForLead, { leadId }),
    cui ? ctx.runQuery(internal.prospect.leadSources.getInternal, { cui }) : Promise.resolve(null),
    cui ? ctx.runQuery(internal.prospect.financials.byCuiInternal, { cui }) : Promise.resolve([]),
  ]);
  // job-postings-plan.md, phase 3: once the lead's ads were checked, the stored open ads
  // decide hiring_for_* (and so hiring_signal), not the job-board titles discovery saw.
  const discovery: ScoringSignals | null = jobs.checkedAt
    ? { ...(found ?? {}), facts: [...(found?.facts ?? []).filter((f) => !f.startsWith("hiring_for_")), ...jobs.facts] }
    : found;
  const anaf = sources?.anaf as { raw?: AnafRawLike | null; mapped?: { vat_status?: string; dissolved?: boolean } | null } | null | undefined;
  return {
    discovery,
    extra: {
      contacts,
      financials: financialSignals(years as FinYear[], sources?.mfp ?? null),
      status: companyStatus(anaf?.raw ?? null, anaf?.mapped ?? null),
    },
  };
}

/** Scores one lead with every input. Null when the lead has no business payload. */
export async function scoreOne(ctx: ActionCtx, cfg: Qualification, leadId: string): Promise<{ stage: string | null; result: ScoreResult } | null> {
  const lead = await ctx.runQuery(internal.prospect.leads.getInternal, { id: leadId });
  const business = lead?.business as BusinessPayload | null | undefined;
  if (!lead || !business) return null;
  const { discovery, extra } = await scoringInputsFor(ctx, leadId, business);
  return { stage: lead.stage ?? null, result: scoreLead(business, cfg, discovery, extra) };
}

// --- debounced rescore -------------------------------------------------------------

/** Queue a rescore for this lead. Cheap to call often: it schedules at most one per hour. */
export async function scheduleRescore(ctx: MutationCtx, leadId: string): Promise<void> {
  const lead = await ctx.db.query("leads").withIndex("by_ulid", (q) => q.eq("ulid", leadId)).unique();
  if (!lead || NO_AUTO_RESCORE.has(lead.stage)) return;
  const row = await ctx.db.query("icpRescores").withIndex("by_leadId", (q) => q.eq("leadId", leadId)).unique();
  const now = Date.now();
  // A pending run picks up this change too. One that never ran (lost or failed) expires after an hour.
  if (row?.pending && row.dueAt && Date.parse(row.dueAt) > now - DEBOUNCE_MS) return;
  const lastRan = row?.ranAt ? Date.parse(row.ranAt) : 0;
  const due = Math.max(now + MIN_DELAY_MS, lastRan + DEBOUNCE_MS);
  const dueAt = new Date(due).toISOString();
  if (row) await ctx.db.patch(row._id, { pending: true, dueAt });
  else await ctx.db.insert("icpRescores", { leadId, pending: true, dueAt });
  await ctx.scheduler.runAt(due, internal.prospect.icpRescore.run, { leadId });
}

/** For actions (financials) that can't call scheduleRescore directly. */
export const schedule = internalMutation({
  args: { leadId: v.string() },
  handler: (ctx, { leadId }) => scheduleRescore(ctx, leadId),
});

export const _markRan = internalMutation({
  args: { leadId: v.string() },
  handler: async (ctx, { leadId }) => {
    const row = await ctx.db.query("icpRescores").withIndex("by_leadId", (q) => q.eq("leadId", leadId)).unique();
    const ranAt = new Date().toISOString();
    if (row) await ctx.db.patch(row._id, { pending: false, ranAt });
  },
});

export const run = internalAction({
  args: { leadId: v.string() },
  handler: async (ctx, { leadId }): Promise<void> => {
    try {
      const cfg = (await ctx.runQuery(internal.prospect.config.getInternal, { key: "qualification" })) as Qualification | null;
      if (!cfg) return;
      const scored = await scoreOne(ctx, cfg, leadId);
      if (!scored || NO_AUTO_RESCORE.has(scored.stage)) return;
      await ctx.runMutation(internal.prospect.ledger.appendRecordInternal, {
        ulid: newUlid(), entityType: "lead", entityId: leadId, ledgerKind: "icp_score",
        ts: new Date().toISOString(), actor: "system", runId: `auto-rescore:${leadId}`, source: "system",
        payload: { ...scored.result, trigger: "auto" },
      });
    } finally {
      await ctx.runMutation(internal.prospect.icpRescore._markRan, { leadId });
    }
  },
});

// --- read --------------------------------------------------------------------------

/** The lead's newest score, for "why this tier" on the overview (#7). */
export const latestForLead = query({
  args: { leadId: v.string() },
  handler: async (ctx, { leadId }) => {
    await requireLead(ctx, leadId);
    const recs = await ctx.db
      .query("ledgerRecords")
      .withIndex("by_entity", (q) => q.eq("entityType", "lead").eq("entityId", leadId).eq("ledgerKind", "icp_score"))
      .order("desc")
      .take(5);
    const r = recs.find((x) => !x.deleted && x.status !== "superseded");
    if (!r) return null;
    const p = r.payload as ScoreResult & { trigger?: string };
    return { ts: r.ts, score: p.score, tier: p.tier, reasons: p.reasons ?? [], points: p.points ?? null, rejected: p.rejected === true, auto: p.trigger === "auto" };
  },
});

// --- tiers for contact discovery (pipeline-50-plan.md, #14) ------------------------

async function tierOf(ctx: QueryCtx, leadId: string): Promise<string | null> {
  const recs = await ctx.db
    .query("ledgerRecords")
    .withIndex("by_entity", (q) => q.eq("entityType", "lead").eq("entityId", leadId).eq("ledgerKind", "icp_score"))
    .order("desc")
    .take(5);
  const r = recs.find((x) => !x.deleted && x.status !== "superseded");
  return (r?.payload as { tier?: string } | undefined)?.tier ?? null;
}

/** Each lead's newest ICP tier; null when it was never scored. */
export const tiersFor = internalQuery({
  args: { leadIds: v.array(v.string()) },
  handler: async (ctx, { leadIds }) => {
    const out: Record<string, string | null> = {};
    for (const id of leadIds.slice(0, 1000)) out[id] = await tierOf(ctx, id);
    return out;
  },
});

/** For the bulk discovery wizard: how many open leads with a CUI are cold or nurture, so skipped by default. */
export const discoveryTierPreview = query({
  args: {},
  handler: async (ctx) => {
    const a = await access(ctx);
    const rows = a.all ? await ctx.db.query("leads").collect() : await visibleLeads(ctx, a);
    let open = 0, skipped = 0;
    for (const r of rows) {
      if (["rejected", "audit_declined", "offers_sent", "lost"].includes(r.stage ?? "")) continue;
      if (!(r.business as { national_ids?: { cui?: string } } | null)?.national_ids?.cui) continue;
      open++;
      if (skipsDiscovery(await tierOf(ctx, r.ulid), false)) skipped++;
    }
    return { open, skipped };
  },
});
