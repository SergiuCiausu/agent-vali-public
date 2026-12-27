/**
 * Rules for the automatic financials queue (convex/financialsQueue.ts). Pure.
 *
 * ANAF documents no daily quota, only 1 request per second per client, so leads
 * are fetched one at a time by a single worker.
 */

/** Same span as the Financials tab button. */
export const AUTO_FINANCIALS_YEARS = 10;

/** Stop picking up leads after this long, leaving time for the last one to finish. */
export const WORKER_BUDGET_MS = 8 * 60 * 1000;

/** Longer than Convex's 10-minute action limit, so an expired lease means the worker is gone. */
export const WORKER_LEASE_MS = 11 * 60 * 1000;

/** Gap between two leads, matching the gap between two years. */
export const BETWEEN_LEADS_MS = 1100;

const digits = (cui: string | null | undefined) => {
  const d = (cui ?? "").replace(/\D/g, "");
  return d ? String(Number(d)) : "";
};

/** A lead needs a fetch when it gains a CUI or its CUI changes, not on every edit. */
export function needsFinancials(before: string | null | undefined, after: string | null | undefined): boolean {
  const next = digits(after);
  return !!next && next !== digits(before);
}
