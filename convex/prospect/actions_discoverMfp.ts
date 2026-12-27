/**
 * Convex-action port of src/lib/discovery/discover_mfp.ts.
 *
 * mfpCompanies (CAEN × size × revenue) → ANAF (name, county, VAT) → promote.
 *
 * The MFP dataset has no county, so rows get their county from ANAF the first
 * time they're looked up (written back to mfpCompanies.county). Search order:
 *   1. rows already resolved to a requested county   (cheap index hit)
 *   2. rows not resolved yet, nationwide              (each ANAF call teaches the
 *                                                      index ~100 more counties)
 * Pages through each CAEN prefix until `limit` leads are kept or the ANAF-call
 * budget is spent. Already-prospected CUIs are skipped before ANAF and never
 * count against the budget, so repeat runs keep finding new companies.
 */
import { roCount, roDate, roNumber } from "../../packages/prospect/core/ro_format";
import { COUNTY_NAMES } from "./_ro_counties";
import { internalAction, type ActionCtx } from "../_readOnly";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { makeConvexRunCtx } from "./_runCtx";
import { anafLookup, seedRows, ANAF_MAX_BATCH, type SeededCompany } from "./anaf";
import type { MfpCandidate } from "./mfp";
import { vatFlags, type AnafRawLike } from "../../packages/prospect/core/icp_score";
import { fetchListafirmeContacts, hasListafirmeKey } from "./listafirme";
import { DEFAULT_DISCOVERY_PREFIXES } from "../../packages/prospect/core/filter_template";

const DEFAULT_MAX_ANAF_CALLS = 30;   // ≤ 3,000 CUIs, ~35 s of ANAF time
const MAX_PAGES = 400;               // hard stop on index scanning per run
const DEFAULT_MAX_LISTAFIRME_CREDITS = 10;

/** The list a run's kept leads are saved as: "Descoperire · Brăila · 24 dec.", "Descoperire · Brăila, Galați și încă 2 · 24 dec.". */
function discoveryListName(counties: string[], now: Date = new Date()): string {
  const names = counties.map((c) => COUNTY_NAMES[c] ?? c);
  const where = names.length > 3 ? `${names.slice(0, 2).join(", ")} și încă ${names.length - 2}` : names.join(", ");
  return `Descoperire · ${where} · ${roDate(now, { short: true, now })}`;
}

function isPlaceholderAdmin(name: string): boolean {
  return name.startsWith("(") || name.toLowerCase().includes("fill from");
}

type Totals = {
  kept: number;
  cuisInspected: number;
  anafResolved: number;
  anafCalls: number;
  rowsScanned: number;
  countiesLearned: number;
  listafirmeCalls: number;
  listafirmeCacheHits: number;
  listafirmeCredits: number;
  contactsCreated: number;
  dropped: Record<string, number>;
  /** The leads kept, in order (the chat's card and the run's list show them). */
  keptLeadIds: string[];
};

export const run = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({
      counties: v.array(v.string()),
      caenPrefixes: v.optional(v.array(v.string())),
      limit: v.optional(v.number()),
      // Preset handling: UI route (ui/lib/preset.ts) expands presets into the
      // typed fields below before enqueue. `preset` is an ignored passthrough.
      preset: v.optional(v.string()),
      employeesMin: v.optional(v.number()),
      employeesMax: v.optional(v.number()),
      revenueRonMin: v.optional(v.number()),
      revenueRonMax: v.optional(v.number()),
      profitRonMin: v.optional(v.number()),
      profitRonMax: v.optional(v.number()),
      // Which filter template the run started from, for history ("Name *" when edited). Not used by the search.
      template: v.optional(v.object({ tid: v.string(), name: v.string(), version: v.number(), modified: v.boolean(), changed: v.array(v.string()) })),
      excludeDissolved: v.optional(v.boolean()),
      excludeVatCancelled: v.optional(v.boolean()),
      maxAnafCalls: v.optional(v.number()),
      // Paid: pull Administrators + Website (only) from listafirme for kept leads.
      fetchContacts: v.optional(v.boolean()),
      maxListafirmeCredits: v.optional(v.number()),
    }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    const rc = makeConvexRunCtx(ctx, runId);
    try {
      const counties = [...new Set((opts.counties ?? []).map(c => c.trim().toUpperCase()).filter(Boolean))];
      if (counties.length === 0) {
        await rc.flush();
        await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, {
          runId, status: "error", summary: "Nu au fost indicate județe.", data: null,
        });
        return;
      }
      const tableRows = await ctx.runQuery(internal.prospect.mfp.countInternal, {});
      if (tableRows === 0) {
        await rc.flush();
        await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, {
          runId, status: "error",
          summary: "mfpCompanies este gol pe acest deployment — rulați mai întâi `pnpm orchestrator import-mfp` pe el.",
          data: null,
        });
        return;
      }

      const limit = opts.limit ?? 20;
      const fetchContacts = opts.fetchContacts === true;
      const maxListafirmeCredits = opts.maxListafirmeCredits ?? DEFAULT_MAX_LISTAFIRME_CREDITS;
      if (fetchContacts && !hasListafirmeKey()) {
        await rc.flush();
        await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, {
          runId, status: "error",
          summary: "Opțiunea de aducere a contactelor este activă, dar LISTAFIRME_API_KEY nu este setată pe acest deployment Convex. Rulați `npx convex env set LISTAFIRME_API_KEY <key>` sau dezactivați opțiunea.",
          data: null,
        });
        return;
      }
      const maxAnafCalls = opts.maxAnafCalls ?? DEFAULT_MAX_ANAF_CALLS;
      const caenPrefixes = opts.caenPrefixes && opts.caenPrefixes.length > 0
        ? opts.caenPrefixes
        : [...DEFAULT_DISCOVERY_PREFIXES]; // manufacturing (CAEN 10–33)
      const countySet = new Set(counties);
      const filters = {
        ...(opts.employeesMin != null && { employeesMin: opts.employeesMin }),
        ...(opts.employeesMax != null && { employeesMax: opts.employeesMax }),
        ...(opts.revenueRonMin != null && { revenueRonMin: opts.revenueRonMin }),
        ...(opts.revenueRonMax != null && { revenueRonMax: opts.revenueRonMax }),
        ...(opts.profitRonMin != null && { profitRonMin: opts.profitRonMin }),
        ...(opts.profitRonMax != null && { profitRonMax: opts.profitRonMax }),
      };

      rc.log("info", "step", { id: "filter" });
      rc.log("info", "discover_mfp_start", {
        counties, caenPrefixes, limit, maxAnafCalls, filters, mfpRows: tableRows,
        ...(fetchContacts && { fetchContacts, maxListafirmeCredits }),
      });

      const totals: Totals = {
        kept: 0, cuisInspected: 0, anafResolved: 0, anafCalls: 0, rowsScanned: 0, countiesLearned: 0,
        listafirmeCalls: 0, listafirmeCacheHits: 0, listafirmeCredits: 0, contactsCreated: 0, keptLeadIds: [],
        dropped: {
          already_prospected: 0, owned_by_colleague: 0, anaf_not_found: 0, county_miss: 0,
          dissolved: 0, vat_cancelled: 0, placeholder_admins_only: 0,
          ...(fetchContacts && { listafirme_no_admins: 0, listafirme_failed: 0 }),
        },
      };
      let pages = 0;
      let stopReason = "exhausted";

      const sources: Array<{ label: string; county?: string; unresolved?: boolean }> = [
        ...counties.map(c => ({ label: `county:${c}`, county: c })),
        { label: "unresolved", unresolved: true },
      ];

      outer: for (const src of sources) {
        for (const prefix of caenPrefixes) {
          let cursor: string | null = null;
          for (;;) {
            if (totals.kept >= limit) { stopReason = "limit_reached"; break outer; }
            if (fetchContacts && totals.listafirmeCredits >= maxListafirmeCredits) { stopReason = "listafirme_budget_spent"; break outer; }
            if (totals.anafCalls >= maxAnafCalls) { stopReason = "anaf_budget_spent"; break outer; }
            if (pages >= MAX_PAGES) { stopReason = "page_budget_spent"; break outer; }
            if (await rc.isCancelled()) { stopReason = "cancelled"; break outer; }

            const page: { items: MfpCandidate[]; continueCursor: string; isDone: boolean; scanned: number } =
              await ctx.runQuery(internal.prospect.mfp.pageInternal, {
                caenPrefix: prefix,
                ...(src.county != null && { county: src.county }),
                ...(src.unresolved && { unresolved: true }),
                ...filters,
                cursor,
                numItems: ANAF_MAX_BATCH,
              });
            pages++;
            totals.rowsScanned += page.scanned;

            if (page.items.length > 0) {
              const fresh: string[] = await ctx.runQuery(internal.prospect.prospecting.filterUnprospectedInternal, {
                cuis: page.items.map(r => r.cui),
              });
              totals.dropped.already_prospected! += page.items.length - fresh.length;
              // Per-user isolation (plan D1a): a colleague's company is skipped before any spend.
              const taken = new Set<string>(fresh.length ? await ctx.runQuery(internal.prospect.ownership.takenByColleagueInternal, { runId, cuis: fresh }) : []);
              totals.dropped.owned_by_colleague! += taken.size;
              const mine = fresh.filter((c) => !taken.has(c));
              if (mine.length > 0) {
                const freshSet = new Set(mine);
                await processBatch(ctx, rc, runId, page.items.filter(r => freshSet.has(r.cui)), {
                  countySet, limit, opts, totals,
                  contacts: fetchContacts ? { maxCredits: maxListafirmeCredits } : null,
                });
              }
            }

            if (page.isDone) break;
            cursor = page.continueCursor;
          }
        }
        rc.log("info", "source_done", { source: src.label, kept: totals.kept, anafCalls: totals.anafCalls });
      }

      const hint =
        totals.kept >= limit ? "" :
        stopReason === "anaf_budget_spent" ? " — bugetul ANAF s-a epuizat; rulați din nou pentru a continua căutarea (fiecare rulare completează indexul județelor)." :
        stopReason === "listafirme_budget_spent" ? ` — plafonul de credite listafirme (${maxListafirmeCredits}) a fost atins; măriți-l sau rulați din nou.` :
        stopReason === "exhausted" ? " — nu mai sunt companii care să corespundă acestor filtre." : "";

      // The kept leads as a list of the run's owner, so "Vezi toate" opens exactly them on /leads.
      let listId: string | null = null;
      if (totals.keptLeadIds.length > 0) {
        try {
          listId = await ctx.runMutation(internal.prospect.leadLists.saveRunListInternal, {
            runId, name: discoveryListName(counties), leadIds: totals.keptLeadIds,
          });
        } catch (err) {
          rc.log("warn", "list_failed", { err: (err as Error).message });
        }
      }

      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, {
        runId,
        status: stopReason === "cancelled" ? "cancelled" : "ok",
        summary: `Descoperire MFP: ${roCount(totals.kept, "lead păstrat", "leaduri păstrate")} (CUI-uri verificate: ${totals.cuisInspected}, apeluri ANAF: ${totals.anafCalls}${
          fetchContacts ? `, ${roCount(totals.contactsCreated, "contact", "contacte")}, ${roNumber(totals.listafirmeCredits, 2)} credite listafirme` : ""
        })${totals.dropped.owned_by_colleague ? `. ${roCount(totals.dropped.owned_by_colleague, "firmă sărită", "firme sărite")}: deja la colegi` : ""}${hint}`,
        data: { ...totals, stopReason, listId },
      });
    } catch (err) {
      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, {
        runId, status: "error", summary: (err as Error).message, data: null,
      });
    }
  },
});

async function processBatch(
  ctx: ActionCtx,
  rc: ReturnType<typeof makeConvexRunCtx>,
  runId: string,
  rows: MfpCandidate[],
  s: {
    countySet: Set<string>;
    limit: number;
    opts: { excludeDissolved?: boolean; excludeVatCancelled?: boolean };
    totals: Totals;
    /** Non-null = buy Administrators + Website from listafirme for kept leads. */
    contacts: { maxCredits: number } | null;
  },
): Promise<void> {
  const { totals } = s;
  totals.cuisInspected += rows.length;
  rc.log("info", "step", { id: "anaf" });
  totals.anafCalls++;

  let found: SeededCompany[];
  let notFound: string[];
  let raw: Record<string, unknown>;
  try {
    ({ found, notFound, raw } = await anafLookup(rows.map(r => r.cui)));
  } catch (err) {
    rc.log("warn", "anaf_batch_failed", { count: rows.length, err: (err as Error).message });
    return;
  }
  totals.anafResolved += found.length;
  totals.dropped.anaf_not_found! += notFound.length;

  // Teach the county index — every looked-up row, including ones we drop.
  const countyByCui = new Map(found.map(c => [String(Number(c.cui)), c.county]));
  const countyEntries = rows
    .map(r => ({ cui: r.cui, county: countyByCui.get(String(Number(r.cui))) ?? "" }))
    .filter((e, i) => rows[i]!.county !== e.county);
  if (countyEntries.length > 0) {
    await ctx.runMutation(internal.prospect.mfp.setCountiesInternal, { entries: countyEntries });
    totals.countiesLearned += countyEntries.length;
  }
  if (found.length > 0) {
    await ctx.runMutation(internal.prospect.companiesSeed.upsertManyInternal, { companies: seedRows(found, raw) });
  }

  const mfpByCui = new Map(rows.map(r => [String(Number(r.cui)), r]));
  rc.log("info", "step", { id: "keep" });
  for (const company of found) {
    if (totals.kept >= s.limit) break;
    if (s.contacts && totals.listafirmeCredits >= s.contacts.maxCredits) break;
    if (!s.countySet.has(company.county)) { totals.dropped.county_miss!++; continue; }
    if (s.opts.excludeDissolved && company.dissolved) { totals.dropped.dissolved!++; continue; }
    // #5: only a cancelled registration drops the company, not one that was never VAT-registered.
    if (s.opts.excludeVatCancelled && vatFlags((raw[company.cui] ?? raw[String(Number(company.cui))]) as AnafRawLike | undefined, company.vat_status).vat_cancelled === true) { totals.dropped.vat_cancelled!++; continue; }

    // Merge MFP financials (ANAF has none).
    const mfp = mfpByCui.get(String(Number(company.cui)));
    if (mfp) {
      company.employees = mfp.employees;
      company.revenue_ron = mfp.revenueRon;
      company.revenue_eur = Math.round(mfp.revenueRon / 5);
      company.profit_ron = mfp.profitRon;
      if (!company.caen_primary && mfp.caen) company.caen_primary = mfp.caen;
    }

    if (s.contacts) rc.log("info", "step", { id: "lf" });
    // Only now (every free filter passed) spend credits on people + website.
    if (s.contacts) {
      try {
        const res = await fetchListafirmeContacts(ctx, company.cui, runId);
        if (res.cached) totals.listafirmeCacheHits++; else totals.listafirmeCalls++;
        totals.listafirmeCredits += res.cost;
        if (res.website && !company.domain) company.domain = res.website;
        if (res.admins.length > 0) company.administrators = res.admins;
        else totals.dropped.listafirme_no_admins!++;
      } catch (err) {
        totals.dropped.listafirme_failed!++;
        rc.log("warn", "listafirme_failed", { cui: company.cui, err: (err as Error).message });
      }
    }

    await ctx.runMutation(internal.prospect.prospecting.recordInternal, { cui: company.cui, runId, source: "anaf" });
    rc.log("info", "step", { id: "leads" });
    const { leadUlid, skipped } = await ctx.runMutation(internal.prospect.leadUpsert.upsertLeadInternal, {
      company: company as never, runId, source: "anaf", leadSource: "mfp", skipIfColleague: true,
    });
    if (skipped) { totals.dropped.owned_by_colleague!++; continue; }

    let promotedAny = false;
    for (const admin of company.administrators) {
      if (isPlaceholderAdmin(admin.full_name)) continue;
      await ctx.runMutation(internal.prospect.leadUpsert.upsertAdministratorContactInternal, {
        company: company as never, admin, leadUlid, runId, source: s.contacts ? "listafirme" : "anaf",
      });
      promotedAny = true;
      totals.contactsCreated++;
    }
    if (!promotedAny) totals.dropped.placeholder_admins_only!++;
    totals.kept++;
    totals.keptLeadIds.push(leadUlid);

    if (totals.kept % 5 === 0 || totals.kept === s.limit) {
      const dropTotal = Object.values(totals.dropped).reduce((a, b) => a + b, 0);
      rc.log("info", "progress", {
        kept: totals.kept, limit: s.limit, dropped: dropTotal, anafCalls: totals.anafCalls,
        ...(s.contacts && { contacts: totals.contactsCreated, listafirmeCredits: Number(totals.listafirmeCredits.toFixed(2)) }),
      });
    }
  }
}
