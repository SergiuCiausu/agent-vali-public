/**
 * Per-lead financial history from ANAF's free `bilant` web service:
 *   GET https://webservicesp.anaf.ro/bilant?an=<year>&cui=<cui>
 * One call per year, I1..I20 of the filed balance sheet. No API key.
 *
 * A filed year never changes, so stored years are skipped. Years that came
 * back empty (not filed, or not yet published) are re-checked every 30 days:
 * the next fetch after 30 days asks ANAF again. After each run the lead's
 * employees / turnover / net result are refreshed from the newest filing.
 * ANAF asks for ≤1 request/second; we wait 1.1 s between calls.
 *
 * The MFP file holds the same I1..I20 as `bilant`, so that year is copied from
 * mfpCompanies instead of being requested, and it also fills an empty year.
 */
import { roCount } from "../../packages/prospect/core/ro_format";
import { internalAction } from "../_readOnly";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { makeConvexRunCtx } from "./_runCtx";
import { normalizeCui } from "./financials";
import { mfpYearToStore } from "../../packages/prospect/core/mfp_filing";

const BILANT_URL = "https://webservicesp.anaf.ro/bilant";
const EMPTY_RETRY_MS = 30 * 24 * 3600 * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type YearStatus = "filed" | "filed_other_template" | "from_mfp" | "empty" | "failed" | "stored" | "stored_empty";
interface YearResult {
  year: number;
  status: YearStatus;
  turnover?: number | null;
  employees?: number | null;
  error?: string;
  /** Empty years: when the next fetch will ask ANAF again. */
  retryAfter?: string;
}

/** [2016, 2017, 2018, 2020] → "2016–2018, 2020" */
function yearRanges(ys: number[]): string {
  const s = [...ys].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j]! + 1) j++;
    out.push(j > i ? `${s[i]}–${s[j]}` : String(s[i]));
    i = j;
  }
  return out.join(", ");
}

const formatDay = (iso: string) =>
  iso.slice(0, 10).split("-").reverse().join(".");

interface BilantResponse {
  an: number;
  cui: number;
  deni?: string;
  caen?: number;
  i?: Array<{ indicator: string; val_indicator: number | null; val_den_indicator?: string }>;
}

/** Standard SRL/SA layout: I13 is net turnover, I20 is average employees. */
function templateOf(i: NonNullable<BilantResponse["i"]>): "standard" | "other" {
  const label = (code: string) =>
    (i.find((x) => x.indicator === code)?.val_den_indicator ?? "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return label("I13").includes("cifra de afaceri") && label("I20").includes("salariati") ? "standard" : "other";
}

async function fetchYear(cui: string, year: number): Promise<BilantResponse> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BILANT_URL}?an=${year}&cui=${cui}`, { headers: { Accept: "application/json" } });
      if (res.status === 429 || res.status >= 500) throw new Error(`ANAF HTTP ${res.status}`);
      if (!res.ok) throw new Error(`ANAF HTTP ${res.status}`);
      return (await res.json()) as BilantResponse;
    } catch (err) {
      lastErr = err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export const run = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({ leadId: v.string(), years: v.optional(v.number()) }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    const rc = makeConvexRunCtx(ctx, runId);
    const done = async (status: "ok" | "error" | "cancelled", summary: string, data: unknown = null) => {
      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status, summary, data });
    };
    try {
      const lead = await ctx.runQuery(internal.prospect.leads.getInternal, { id: opts.leadId });
      const b = lead?.business as { national_ids?: Record<string, string | null> } | null | undefined;
      const cui = normalizeCui(b?.national_ids?.cui ?? "");
      if (!lead || !cui) return await done("error", `Leadul ${opts.leadId} nu a fost găsit sau nu are CUI.`);

      rc.log("info", "step", { id: "years" });
      const span = Math.min(Math.max(Math.round(opts.years ?? 10), 1), 15);
      const latest = new Date().getFullYear() - 1;
      const years = Array.from({ length: span }, (_, k) => latest - k);

      rc.log("info", "step", { id: "skip" });
      const sources = await ctx.runQuery(internal.prospect.leadSources.getInternal, { cui });
      const fromMfp = mfpYearToStore(
        sources.mfp,
        years,
        await ctx.runQuery(internal.prospect.financials._storedYears, { cui }),
      );
      if (fromMfp) {
        await ctx.runMutation(internal.prospect.financials._upsertYear, {
          cui, ...fromMfp, template: "standard", empty: false, source: "mfp",
        });
        rc.log("info", "financials_year_from_mfp", { year: fromMfp.year });
      }
      const stored = await ctx.runQuery(internal.prospect.financials._storedYears, { cui });
      const now = Date.now();
      const skip = new Set(
        stored
          .filter((s) => !s.empty || now - Date.parse(s.fetchedAt) < EMPTY_RETRY_MS)
          .map((s) => s.year),
      );
      const todo = years.filter((y) => !skip.has(y));
      const storedByYear = new Map(stored.map((s) => [s.year, s]));
      rc.log("info", "financials_plan", {
        cui, years: `${years[years.length - 1]}–${latest}`,
        alreadyStored: years.length - todo.length, toRequest: todo.length,
        note: "Anii cu bilanț depus nu se schimbă și sunt omiși. Anii goi se reverifică la fiecare 30 de zile.",
      });

      const perYear: YearResult[] = [];
      for (const y of years) {
        if (!skip.has(y)) continue;
        const s = storedByYear.get(y)!;
        if (y === fromMfp?.year) {
          perYear.push({ year: y, status: "from_mfp", turnover: fromMfp.indicators.I13 ?? null, employees: fromMfp.indicators.I20 ?? null });
          continue;
        }
        perYear.push(s.empty
          ? { year: y, status: "stored_empty", retryAfter: new Date(Date.parse(s.fetchedAt) + EMPTY_RETRY_MS).toISOString() }
          : { year: y, status: "stored" });
      }

      rc.log("info", "step", { id: "anaf" });
      for (const [k, year] of todo.entries()) {
        if (await rc.isCancelled()) return await done("cancelled", `Anulat după ${k} din ${roCount(todo.length, "an", "ani")}.`);
        if (k > 0) await sleep(1100);
        try {
          const r = await fetchYear(cui, year);
          const list = (r.i ?? []).filter((x) => /^I\d+$/.test(x.indicator));
          const indicators: Record<string, number> = {};
          for (const x of list) indicators[x.indicator] = Number(x.val_indicator ?? 0);
          const isEmpty = list.length === 0;
          const template = isEmpty ? "standard" : templateOf(list);
          await ctx.runMutation(internal.prospect.financials._upsertYear, {
            cui, year, indicators, template, empty: isEmpty,
            caen: r.caen ? String(r.caen).padStart(4, "0") : null,
            source: "anaf",
          });
          if (isEmpty) {
            const retryAfter = new Date(Date.now() + EMPTY_RETRY_MS).toISOString();
            perYear.push({ year, status: "empty", retryAfter });
            rc.log("info", "financials_year_empty", {
              year,
              meaning: "ANAF nu a returnat bilanț: nu a fost depus sau nu a fost publicat de ANAF.",
              retryAfter: retryAfter.slice(0, 10),
            });
          } else {
            const std = template === "standard";
            const turnover = std ? (indicators.I13 ?? null) : null;
            const employees = std ? (indicators.I20 ?? null) : null;
            perYear.push({ year, status: std ? "filed" : "filed_other_template", turnover, employees });
            rc.log("info", "financials_year", { year, indicators: list.length, template, turnover, employees });
          }
        } catch (err) {
          perYear.push({ year, status: "failed", error: (err as Error).message });
          rc.log("warn", "financials_year_failed", { year, error: (err as Error).message });
        }
      }
      perYear.sort((a, b) => a.year - b.year);

      const yearsOf = (...st: YearStatus[]) => perYear.filter((p) => st.includes(p.status)).map((p) => p.year);
      const filedYears = yearsOf("filed", "filed_other_template", "from_mfp", "stored");
      const emptyYears = yearsOf("empty", "stored_empty");
      const failedYears = yearsOf("failed");
      const otherYears = yearsOf("filed_other_template");
      const nextRetry = perYear.map((p) => p.retryAfter).filter((x): x is string => !!x).sort()[0];

      rc.log("info", "step", { id: "save" });
      // Keep the lead header (employees / turnover / net result) in step with the newest filing.
      const fig = await ctx.runMutation(internal.prospect.leads._syncFigures, { leadId: opts.leadId, runId });
      await ctx.runMutation(internal.prospect.icpRescore.schedule, { leadId: opts.leadId });
      if (fig) rc.log("info", "lead_figures_updated", { employeesFrom: fig.from, employeesTo: fig.to });

      const parts = [
        `verificat ${years[years.length - 1]}–${latest} (${roCount(years.length, "an", "ani")}: ceruți acum de la ANAF: ${todo.length}, deja existenți: ${years.length - todo.length})`,
        `cu bilanț depus: ${filedYears.length}${filedYears.length ? ` (${yearRanges(filedYears)})` : ""}`,
        fromMfp ? `${fromMfp.year} copiat din MFP` : null,
        emptyYears.length
          ? `goi: ${emptyYears.length} (${yearRanges(emptyYears)}): ANAF nu are bilanț publicat pentru ${emptyYears.length === 1 ? "acel an" : "acei ani"}. Anii goi se reverifică la fiecare 30 de zile, la următoarea aducere${nextRetry ? ` după ${formatDay(nextRetry)}` : ""}`
          : null,
        otherYears.length ? `pe șablon nestandard: ${otherYears.length} (${yearRanges(otherYears)})` : null,
        failedYears.length ? `eșuați: ${failedYears.length} (${yearRanges(failedYears)}), rulați din nou pentru reîncercare` : null,
      ].filter(Boolean);
      await done(
        failedYears.length && !filedYears.length ? "error" : "ok",
        `Date financiare: ${parts.join(". ")}.`,
        { cui, years: perYear, filed: filedYears.length, empty: emptyYears.length, failed: failedYears.length, other: otherYears.length },
      );
    } catch (err) {
      await done("error", (err as Error).message ?? String(err));
    }
  },
});
