/**
 * Web scout in the app (docs/web-scout-plan.md W3). "Caută pe site-uri" on a
 * deal starts a run: one background job per supplier with a website
 * (webScoutRun.ts) searches its site for every piece. When the last job is in,
 * the finds are ranked per piece (top 3), and:
 * - each supplier in a top 3 gets a price-request draft naming the products
 *   found on its site (added to its existing draft when it has one; requests
 *   already sent are left alone);
 * - each top-3 listed price becomes a proposed quote (source "web"), so it
 *   shows next to the prices that come back by email or phone.
 * Nothing is sent: the user checks the drafts and presses "Trimite" as before.
 * D12: public pages only, never a login, a cart or a payment.
 */
import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_readOnly";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireDeal, requireMember } from "./_owner";
import { latestRates } from "./fx";
import { insertDraft, refreshDraft, senderName, type FoundMap } from "./needs";
import { heldItems, requireDetails } from "./_needQuestions";
import { formatDateTime, formatMoney } from "../packages/core/src/format";
import { foundUrl } from "../packages/core/src/product_page";

/** A run older than this is considered dead (its jobs were killed), and a new one may start. */
const RUN_STALE_MS = 20 * 60_000;
/** Checks on the run: jobs that never reported are marked failed, so the ranking still happens. */
const WATCHDOG_MS = 12 * 60_000;
/** A site's profile is made again after a week, or when it wasn't usable. */
export const PROFILE_TTL_MS = 7 * 24 * 3600_000;
const MAX_SUPPLIERS = 40;
const NOTHING_FOUND = "nimic potrivit găsit pe site";
const FOUND_PREFIX = "găsit pe site: ";

const verdict = v.union(v.literal("yes"), v.literal("equivalent"), v.literal("no"), v.literal("unsure"));
const vatDefault = v.union(v.literal("cu"), v.literal("fara"), v.null());

export const findArg = v.object({
  needItemId: v.id("needItems"),
  url: v.string(),
  title: v.union(v.string(), v.null()),
  sku: v.union(v.string(), v.null()),
  gtin: v.union(v.string(), v.null()),
  brand: v.union(v.string(), v.null()),
  price: v.union(v.number(), v.null()),
  currency: v.union(v.string(), v.null()),
  vatIncluded: v.union(v.boolean(), v.null()),
  vatFrom: v.union(v.literal("data"), v.literal("page"), v.literal("site"), v.null()),
  availability: v.union(v.string(), v.null()),
  leadTimeDays: v.optional(v.union(v.number(), v.null())),
  leadTimeText: v.optional(v.union(v.string(), v.null())),
  packQty: v.union(v.number(), v.null()),
  packUnit: v.union(v.string(), v.null()),
  extractedBy: v.union(v.string(), v.null()),
  strategy: v.string(),
  verdict,
  score: v.number(),
  reasons: v.array(v.string()),
});

const resultArg = v.object({
  id: v.id("webFinds"),
  verdict,
  by: v.union(v.literal("rules"), v.literal("ai")),
  reasons: v.array(v.string()),
  rank: v.union(v.number(), v.null()),
  unitRonNet: v.union(v.number(), v.null()),
  totalRonNet: v.union(v.number(), v.null()),
  packs: v.union(v.number(), v.null()),
  flags: v.array(v.string()),
});

/** "livrare ~5 zile", "în stoc", or the site's words; null when the site said nothing. */
function leadText(f: Pick<Doc<"webFinds">, "leadTimeDays" | "leadTimeText" | "availability">): string | null {
  if (f.leadTimeDays != null) return f.leadTimeDays === 0 ? "livrare imediată" : `livrare ~${f.leadTimeDays} ${f.leadTimeDays === 1 ? "zi" : "zile"}`;
  if (f.leadTimeText) return clip(f.leadTimeText, 60);
  if (f.availability === "in_stock") return "în stoc";
  return null;
}

const isOut = (r: Doc<"rfqs">) => r.status !== "draft" && r.status !== "failed";
const terminal = (s: Doc<"webScoutRuns">["perSupplier"][number]["status"]) => s === "done" || s === "failed";
const clip = (s: string | null | undefined, n: number) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : (s ?? ""));

async function latestRun(ctx: QueryCtx, dealId: Id<"deals">) {
  return await ctx.db.query("webScoutRuns").withIndex("by_deal", (q) => q.eq("dealId", dealId)).order("desc").first();
}
async function profileOf(ctx: QueryCtx, providerId: Id<"providers">) {
  return await ctx.db.query("siteProfiles").withIndex("by_provider", (q) => q.eq("providerId", providerId)).first();
}
/** How the supplier's site is searched, when that was found out recently, and the user's answer about its VAT. Also siteSearch.ts. */
export async function freshProfile(ctx: QueryCtx, p: Doc<"providers">): Promise<{ profile: unknown; vatDefault: "cu" | "fara" | null }> {
  const row = await profileOf(ctx, p._id);
  const usable =
    row?.profile && row.website === p.website && Date.now() - row.checkedAt < PROFILE_TTL_MS && (row.profile as { reachable?: string }).reachable === "ok";
  return { profile: usable ? row.profile : null, vatDefault: row?.vatDefault ?? null };
}
/** Keeps how the site was searched, for the next search. Also siteSearch.ts. */
export async function saveProfile(ctx: MutationCtx, p: Doc<"providers">, profile: unknown, problem: string | null) {
  const row = await profileOf(ctx, p._id);
  const fields = { website: p.website ?? "", profile, best: (profile as { best?: string | null }).best ?? null, checkedAt: Date.now(), lastError: problem };
  const [ok, bad] = problem === null ? [1, 0] : [0, 1];
  if (row) await ctx.db.patch(row._id, { ...fields, okCount: row.okCount + ok, failCount: row.failCount + bad });
  else await ctx.db.insert("siteProfiles", { ...fields, providerId: p._id, vatDefault: null, okCount: ok, failCount: bad });
}
async function itemsOf(ctx: QueryCtx, dealId: Id<"deals">) {
  return (await ctx.db.query("needItems").withIndex("by_deal", (q) => q.eq("dealId", dealId)).collect()).sort((a, b) => a.idx - b.idx);
}

// -----------------------------------------------------------------------------
// Public
// -----------------------------------------------------------------------------

/** "Caută pe site-uri". `ai`: Claude reads pages without structured data, searches sites that can't be searched, and judges borderline matches. */
export const start = mutation({
  args: { dealId: v.id("deals"), ai: v.optional(v.boolean()) },
  handler: async (ctx, { dealId, ai }) => {
    const { deal, email } = await requireDeal(ctx, dealId);
    const pieces = await itemsOf(ctx, dealId);
    if (!pieces.length) throw new ConvexError("Adaugă întâi piesele.");
    // The search words come from the specs: not while the client still has details to give.
    await requireDetails(ctx, dealId, pieces.map((i) => i._id));
    const last = await latestRun(ctx, dealId);
    if (last && (last.status === "running" || last.status === "ranking") && Date.now() - last.startedAt < RUN_STALE_MS) {
      throw new ConvexError("Căutarea pe site-uri rulează deja.");
    }
    const providers = (await ctx.db.query("providers").withIndex("by_active_name", (q) => q.eq("active", true)).take(5000)).filter((p) => p.website?.trim());
    if (!providers.length) throw new ConvexError("Niciun furnizor activ nu are site. Adaugă site-ul pe pagina furnizorului.");
    const picked = providers.slice(0, MAX_SUPPLIERS);
    const now = Date.now();
    const runId = await ctx.db.insert("webScoutRuns", {
      dealId,
      ownerEmail: deal.ownerEmail,
      startedBy: email,
      ai: !!ai,
      status: "running",
      perSupplier: picked.map((p) => ({ providerId: p._id, name: p.name, status: "queued" as const, finds: 0, pages: 0, note: null })),
      summary: null,
      error: null,
      startedAt: now,
      finishedAt: null,
    });
    for (const p of picked) await ctx.scheduler.runAfter(0, internal.webScoutRun.supplier, { runId, providerId: p._id });
    await ctx.scheduler.runAfter(WATCHDOG_MS, internal.webScout.watchdog, { runId });
    return { runId, suppliers: picked.length, skipped: providers.length - picked.length };
  },
});

/** The last run on the deal: progress per supplier, and the top 3 per piece. */
export const forDeal = query({
  args: { dealId: v.id("deals") },
  handler: async (ctx, { dealId }) => {
    await requireDeal(ctx, dealId);
    const run = await latestRun(ctx, dealId);
    const withSite = (await ctx.db.query("providers").withIndex("by_active_name", (q) => q.eq("active", true)).take(5000)).filter((p) => p.website?.trim()).length;
    if (!run) return { run: null, pieces: [], suppliersWithSite: withSite };
    const items = await itemsOf(ctx, dealId);
    const live = new Set(items.map((i) => i._id as string));
    const finds = (await ctx.db.query("webFinds").withIndex("by_run", (q) => q.eq("runId", run._id)).collect()).filter((f) => live.has(f.needItemId));
    const names = new Map(run.perSupplier.map((s) => [s.providerId as string, s.name]));

    const show = (f: Doc<"webFinds">) => ({
      id: f._id,
      rank: f.rank,
      provider: names.get(f.providerId) ?? "?",
      providerId: f.providerId,
      title: f.title,
      sku: f.sku,
      url: f.url,
      listedText: f.price != null ? `${formatMoney(f.price, f.currency ?? "RON")}${f.packQty && f.packUnit ? ` / ${f.packQty} ${f.packUnit}` : ""}${f.vatIncluded === true ? " cu TVA" : f.vatIncluded === false ? " fără TVA" : ""}` : null,
      unitText: f.unitRonNet != null ? formatMoney(f.unitRonNet, "RON") : null,
      totalText: f.totalRonNet != null ? formatMoney(f.totalRonNet, "RON") : null,
      packsText: f.packs != null && f.packQty && f.packUnit ? `${f.packs} × ${f.packQty} ${f.packUnit}` : null,
      verdict: f.verdict,
      by: f.by,
      flags: f.flags,
      reasons: f.reasons,
      availability: f.availability,
      leadText: leadText(f),
      leadTitle: f.leadTimeText ?? null,
    });
    const status = run.perSupplier;
    const suppliers = await Promise.all(
      status.map(async (s) => ({ ...s, vatDefault: (await profileOf(ctx, s.providerId))?.vatDefault ?? null })),
    );
    return {
      run: {
        id: run._id,
        status: run.status,
        ai: run.ai,
        startedText: formatDateTime(run.startedAt),
        summary: run.summary,
        error: run.error,
        done: status.filter((s) => terminal(s.status)).length,
        total: status.length,
        suppliers,
      },
      pieces: items.map((i) => {
        const mine = finds.filter((f) => f.needItemId === i._id);
        const ranked = mine.filter((f) => f.rank != null).sort((a, b) => a.rank! - b.rank!);
        const others = mine.filter((f) => f.rank == null && f.verdict !== "no" && f.price != null);
        return {
          id: i._id,
          description: i.description,
          qty: i.qty,
          unit: i.unit,
          top: ranked.map(show),
          others: others.slice(0, 12).map(show),
          othersCount: others.length,
          rejectedCount: mine.filter((f) => f.verdict === "no").length,
        };
      }),
      suppliersWithSite: withSite,
    };
  },
});

/** The user says whether a supplier's site shows prices with or without VAT (when its pages don't say). Used from the next search. */
export const setVatDefault = mutation({
  args: { providerId: v.id("providers"), vat: vatDefault },
  handler: async (ctx, { providerId, vat }) => {
    await requireMember(ctx);
    const p = await ctx.db.get(providerId);
    if (!p) throw new ConvexError("Furnizorul nu există.");
    const row = await profileOf(ctx, providerId);
    if (row) await ctx.db.patch(row._id, { vatDefault: vat });
    else {
      await ctx.db.insert("siteProfiles", {
        providerId, website: p.website ?? "", profile: null, best: null, vatDefault: vat, checkedAt: 0, okCount: 0, failCount: 0, lastError: null,
      });
    }
  },
});

// -----------------------------------------------------------------------------
// Internal: the jobs (webScoutRun.ts)
// -----------------------------------------------------------------------------

export const supplierContext = internalQuery({
  args: { runId: v.id("webScoutRuns"), providerId: v.id("providers") },
  handler: async (ctx, { runId, providerId }) => {
    const run = await ctx.db.get(runId);
    const p = await ctx.db.get(providerId);
    const entry = run?.perSupplier.find((s) => s.providerId === providerId);
    if (!run || !p?.website || !entry || entry.status !== "queued" || run.status !== "running") return null;
    return {
      ownerEmail: run.ownerEmail,
      ai: run.ai,
      providerId,
      name: p.name,
      website: p.website,
      profile: (await freshProfile(ctx, p)).profile,
      pieces: (await itemsOf(ctx, run.dealId)).map((i) => ({
        id: i._id as string, description: i.description, brand: i.brand, specs: i.specs, qty: i.qty, unit: i.unit, searchTerms: i.searchTerms ?? null,
      })),
    };
  },
});

/** Keeps a piece's search words in a catalog's language, so the next run doesn't ask Claude again. */
export const saveSearchTerms = internalMutation({
  args: { needItemId: v.id("needItems"), lang: v.string(), for: v.string(), terms: v.array(v.string()) },
  handler: async (ctx, { needItemId, ...searchTerms }) => {
    if (!(await ctx.db.get(needItemId))) return;
    await ctx.db.patch(needItemId, { searchTerms: { ...searchTerms, terms: searchTerms.terms.slice(0, 6).map((t) => clip(t, 80)) } });
  },
});

async function setEntry(ctx: MutationCtx, run: Doc<"webScoutRuns">, providerId: Id<"providers">, patch: Partial<Doc<"webScoutRuns">["perSupplier"][number]>) {
  const perSupplier = run.perSupplier.map((s) => (s.providerId === providerId ? { ...s, ...patch } : s));
  await ctx.db.patch(run._id, { perSupplier });
  return perSupplier;
}

/** Claims the supplier's job: false when it was already claimed (a duplicate job) or the run is over. */
export const markSupplier = internalMutation({
  args: { runId: v.id("webScoutRuns"), providerId: v.id("providers") },
  handler: async (ctx, { runId, providerId }) => {
    const run = await ctx.db.get(runId);
    if (run?.status !== "running" || run.perSupplier.find((s) => s.providerId === providerId)?.status !== "queued") return false;
    await setEntry(ctx, run, providerId, { status: "running" });
    return true;
  },
});

/** Moves the run on to the ranking once every supplier is in. */
async function maybeRank(ctx: MutationCtx, runId: Id<"webScoutRuns">) {
  const run = (await ctx.db.get(runId))!;
  if (run.status !== "running" || !run.perSupplier.every((s) => terminal(s.status))) return;
  await ctx.db.patch(runId, { status: "ranking" });
  await ctx.scheduler.runAfter(0, internal.webScoutRun.finish, { runId });
}

export const saveSupplier = internalMutation({
  args: {
    runId: v.id("webScoutRuns"),
    providerId: v.id("providers"),
    finds: v.array(findArg),
    profile: v.any(),
    pages: v.number(),
    note: v.union(v.string(), v.null()),
    failed: v.boolean(),
  },
  handler: async (ctx, a) => {
    const run = await ctx.db.get(a.runId);
    if (!run || run.status !== "running") return;
    const live = new Set((await itemsOf(ctx, run.dealId)).map((i) => i._id as string));
    const now = Date.now();
    let n = 0;
    for (const f of a.finds.slice(0, 400)) {
      if (!live.has(f.needItemId)) continue;
      await ctx.db.insert("webFinds", {
        ...f,
        url: foundUrl(f.url),
        title: f.title ? clip(f.title, 300) : null,
        reasons: f.reasons.slice(0, 8).map((r) => clip(r, 200)),
        dealId: run.dealId,
        ownerEmail: run.ownerEmail,
        runId: a.runId,
        providerId: a.providerId,
        by: "rules",
        rank: null,
        unitRonNet: null,
        totalRonNet: null,
        packs: null,
        flags: [],
        createdAt: now,
      });
      if (f.verdict !== "no" && f.price != null) n++;
    }
    const p = await ctx.db.get(a.providerId);
    if (a.profile && p?.website) await saveProfile(ctx, p, a.profile, a.failed ? (a.note ?? "nu a mers") : null);
    await setEntry(ctx, run, a.providerId, { status: a.failed ? "failed" : "done", finds: n, pages: a.pages, note: a.note ? clip(a.note, 300) : null });
    await maybeRank(ctx, a.runId);
  },
});

/** Jobs that never reported (killed, timed out) are marked failed, so the run still finishes. */
export const watchdog = internalMutation({
  args: { runId: v.id("webScoutRuns") },
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run) return;
    if (run.status === "running") {
      await ctx.db.patch(runId, {
        perSupplier: run.perSupplier.map((s) => (terminal(s.status) ? s : { ...s, status: "failed" as const, note: "a durat prea mult; oprit" })),
      });
      await maybeRank(ctx, runId);
      await ctx.scheduler.runAfter(5 * 60_000, internal.webScout.watchdog, { runId });
    } else if (run.status === "ranking" && Date.now() - run.startedAt > RUN_STALE_MS) {
      await ctx.db.patch(runId, { status: "failed", error: "Clasamentul nu s-a terminat. Pornește căutarea din nou.", finishedAt: Date.now() });
    }
  },
});

export const finishContext = internalQuery({
  args: { runId: v.id("webScoutRuns") },
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.status !== "ranking") return null;
    const settings = await ctx.db.query("orgSettings").withIndex("by_key", (q) => q.eq("key", "main")).first();
    const vat: Record<string, "cu" | "fara" | null> = {};
    for (const s of run.perSupplier) vat[s.providerId] = (await profileOf(ctx, s.providerId))?.vatDefault ?? null;
    return {
      ownerEmail: run.ownerEmail,
      ai: run.ai,
      pieces: (await itemsOf(ctx, run.dealId)).map((i) => ({ id: i._id as string, description: i.description, brand: i.brand, specs: i.specs, qty: i.qty, unit: i.unit })),
      finds: await ctx.db.query("webFinds").withIndex("by_run", (q) => q.eq("runId", runId)).collect(),
      names: Object.fromEntries(run.perSupplier.map((s) => [s.providerId, s.name])),
      vatDefaults: vat,
      rates: (await latestRates(ctx))?.rates ?? {},
      vatPct: settings?.offer.vatPct ?? 21,
    };
  },
});

export const failRun = internalMutation({
  args: { runId: v.id("webScoutRuns"), error: v.string() },
  handler: async (ctx, { runId, error }) => {
    const run = await ctx.db.get(runId);
    if (run && run.status !== "done") await ctx.db.patch(runId, { status: "failed", error: clip(error, 300), finishedAt: Date.now() });
  },
});

/**
 * The ranking is in: store it, then the drafts and the proposed quotes.
 * Replaces what an earlier run on the deal proposed (its finds and its
 * unconfirmed web quotes); confirmed quotes and sent requests stay.
 */
export const applyResults = internalMutation({
  args: { runId: v.id("webScoutRuns"), results: v.array(resultArg) },
  handler: async (ctx, { runId, results }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.status !== "ranking") return;
    const deal = await ctx.db.get(run.dealId);
    if (!deal) return;
    const now = Date.now();

    for (const r of results) {
      const { id, ...patch } = r;
      const f = await ctx.db.get(id);
      if (f?.runId === runId) await ctx.db.patch(id, patch);
    }
    const finds = await ctx.db.query("webFinds").withIndex("by_run", (q) => q.eq("runId", runId)).collect();
    const top = finds.filter((f) => f.rank != null);

    // What earlier runs proposed goes.
    for (const old of await ctx.db.query("webFinds").withIndex("by_deal", (q) => q.eq("dealId", run.dealId)).collect()) {
      if (old.runId !== runId) await ctx.db.delete(old._id);
    }
    for (const q of await ctx.db.query("quotes").withIndex("by_deal", (q) => q.eq("dealId", run.dealId)).collect()) {
      if (q.source === "web" && q.status === "proposed" && q.webFindId) await ctx.db.delete(q._id);
    }

    // Drafts: one per supplier in a top 3, naming its products.
    const items = await itemsOf(ctx, run.dealId);
    const user = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", deal.ownerEmail)).first();
    const sender = senderName(deal, user);
    const rfqs = await ctx.db.query("rfqs").withIndex("by_deal", (q) => q.eq("dealId", run.dealId)).collect();
    const byProvider = new Map<string, Doc<"webFinds">[]>();
    // A piece whose details were reopened meanwhile gets no draft (the finds stay on the card).
    const held = await heldItems(ctx, run.dealId);
    for (const f of top) if (!held.all && !held.ids.has(f.needItemId)) byProvider.set(f.providerId, [...(byProvider.get(f.providerId) ?? []), f]);
    let created = 0;
    let completed = 0;
    let alreadySent = 0;
    let emailDrafts = 0;
    for (const [pid, picks] of byProvider) {
      const p = await ctx.db.get(pid as Id<"providers">);
      if (!p?.active) continue;
      const mine = rfqs.filter((r) => r.providerId === pid);
      if (mine.some(isOut)) {
        alreadySent++;
        continue;
      }
      const found: FoundMap = new Map(picks.map((f) => [f.needItemId as string, { title: f.title, sku: f.sku, url: f.url, equivalent: f.verdict === "equivalent" }]));
      const reasons = picks.map((f) => `${FOUND_PREFIX}${clip(f.title, 60) || "produs"}${f.totalRonNet != null ? `, ${formatMoney(f.totalRonNet, "RON")} fără TVA` : ""}`);
      const draft = mine.find((r) => r.status === "draft" || r.status === "failed");
      if (p.preferredChannel === "email") emailDrafts++;
      if (draft) {
        const keep = draft.reasons.filter((x) => !x.startsWith(FOUND_PREFIX) && x !== NOTHING_FOUND);
        await refreshDraft(ctx, deal, p, draft, {
          itemIds: [...new Set([...draft.itemIds, ...picks.map((f) => f.needItemId)])],
          webFindIds: picks.map((f) => f._id),
          reasons: [...keep, ...reasons],
        }, items, sender);
        completed++;
      } else {
        const its = items.filter((i) => found.has(i._id));
        await insertDraft(ctx, deal, p, its, reasons, sender, now, { findIds: picks.map((f) => f._id), found });
        created++;
      }
    }
    // Suppliers searched with nothing in a top 3: their drafts (from categories) stay, marked.
    for (const s of run.perSupplier) {
      if (byProvider.has(s.providerId)) continue;
      const draft = rfqs.find((r) => r.providerId === s.providerId && (r.status === "draft" || r.status === "failed"));
      if (!draft) continue;
      const p = await ctx.db.get(s.providerId);
      if (!p) continue;
      const keep = draft.reasons.filter((x) => !x.startsWith(FOUND_PREFIX) && x !== NOTHING_FOUND);
      await refreshDraft(ctx, deal, p, draft, { webFindIds: [], reasons: [...keep, NOTHING_FOUND] }, items, sender);
    }

    // The listed prices, next to the other channels' (proposed until the user confirms).
    let quotes = 0;
    // Supplier + piece pairs that already have the supplier's own answer: a listed price is superseded at once.
    // The price of a product the user picked on the supplier's site (siteSearch.ts) stands for that pair.
    const pickedPairs = new Set<string>();
    const answered = new Map<string, Id<"quotes">>();
    for (const q of await ctx.db.query("quotes").withIndex("by_deal", (x) => x.eq("dealId", run.dealId)).collect()) {
      if (q.source !== "web" && q.status !== "rejected") answered.set(`${q.providerId}|${q.needItemId}`, q._id);
      if (q.pickedOnRfq && q.status !== "rejected") pickedPairs.add(`${q.providerId}|${q.needItemId}`);
    }
    for (const f of top) {
      // Only prices that convert to the piece's unit (the ranking priced them); stored as listed, the comparison (W4) normalises them.
      if (f.unitRonNet == null || f.price == null) continue;
      if (pickedPairs.has(`${f.providerId}|${f.needItemId}`)) continue;
      const item = items.find((i) => i._id === f.needItemId);
      const listed = f.price != null ? formatMoney(f.price, f.currency ?? "RON") : "?";
      const vatText = f.vatIncluded === true ? "cu TVA" : f.vatIncluded === false ? "fără TVA" : "TVA nespecificat";
      const pack = f.packQty && f.packUnit ? ` / ${f.packQty} ${f.packUnit}` : "";
      const notes = `Preț listat pe site: ${listed}${pack}, ${vatText}.${f.flags.length ? ` De verificat: ${f.flags.join(", ")}.` : ""}${f.verdict === "equivalent" ? " Produs echivalent." : ""}${f.leadTimeText ? ` Pe site: ${clip(f.leadTimeText, 80)}.` : ""}`;
      const superseded = answered.get(`${f.providerId}|${f.needItemId}`);
      await ctx.db.insert("quotes", {
        ownerEmail: run.ownerEmail,
        dealId: run.dealId,
        // A listed price isn't the supplier's answer: confirming it mustn't mark the request answered.
        rfqId: null,
        providerId: f.providerId,
        needItemId: f.needItemId,
        unitPrice: f.price,
        currency: f.currency ?? "RON",
        vatIncluded: f.vatIncluded,
        packQty: f.packQty && f.packQty !== 1 ? f.packQty : null,
        qty: item?.qty ?? null,
        unit: item?.unit ?? null,
        deliveryCost: null,
        leadTimeDays: f.leadTimeDays ?? null,
        validUntil: null,
        warranty: null,
        notes: clip(notes, 500),
        source: "web",
        evidence: clip(`${f.title ?? ""} ${f.url}`.trim(), 500),
        messageId: null,
        confidence: f.score,
        status: "proposed",
        recordedBy: run.startedBy,
        confirmedBy: null,
        confirmedAt: null,
        createdAt: now,
        webFindId: f._id,
        ...(f.url ? { productUrl: f.url } : {}),
        ...(superseded ? { supersededBy: superseded } : {}),
      });
      quotes++;
    }

    const covered = new Set(top.map((f) => f.needItemId as string)).size;
    const parts = [
      `${covered} din ${items.length} ${items.length === 1 ? "piesă" : "piese"} cu produse găsite`,
      created && `${created} ${created === 1 ? "cerere nouă" : "cereri noi"}`,
      completed && `${completed} ${completed === 1 ? "cerere completată" : "cereri completate"}`,
      alreadySent && `${alreadySent} ${alreadySent === 1 ? "furnizor întrebat deja" : "furnizori întrebați deja"}`,
      quotes && `${quotes} ${quotes === 1 ? "preț listat propus" : "prețuri listate propuse"}`,
    ].filter(Boolean);
    await ctx.db.patch(runId, { status: "done", summary: parts.join(" · "), finishedAt: now });
    await ctx.db.insert("dealEvents", { dealId: run.dealId, ownerEmail: run.ownerEmail, at: now, kind: "web_scout", actor: run.startedBy, data: { summary: parts.join(" · ") } });
    // Claude polishes the new email drafts only when the user asked for Claude on this run.
    if (run.ai && emailDrafts) await ctx.scheduler.runAfter(0, internal.claude.draftEmails, { dealId: run.dealId });
  },
});
