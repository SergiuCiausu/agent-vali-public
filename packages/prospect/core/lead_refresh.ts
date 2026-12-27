/**
 * Rules for writing to a lead that already exists, shared by Convex and the CLI. Pure.
 *
 * A write replaces the whole record and the newest wins, so a source with thin
 * data (ANAF has no figures) would otherwise erase what's on the lead.
 */

export interface MfpFigures { caen: string; employees: number; revenueRon: number; profitRon: number }

/** Copy MFP financials onto a company (only where the company has none). */
export function applyMfp<C extends {
  employees: number | null; revenue_ron: number | null; revenue_eur: number | null;
  profit_ron: number | null; caen_primary: string;
}>(c: C, m: MfpFigures | undefined): C {
  if (!m) return c;
  return {
    ...c,
    employees: c.employees ?? m.employees,
    revenue_ron: c.revenue_ron ?? m.revenueRon,
    revenue_eur: c.revenue_eur ?? Math.round(m.revenueRon / 5),
    profit_ron: c.profit_ron ?? m.profitRon,
    caen_primary: c.caen_primary || m.caen,
  };
}

/** Set by `financials` from the best source, so an incoming value never replaces them. */
const FIGURES = ["employees_estimate", "revenue_ron", "profit_ron"];
const ID_MAPS = ["national_ids", "source_ids"];

const isEmpty = (v: unknown) => v == null || v === "";

/**
 * The record to write: the lead's current fields, updated with whatever the source
 * actually has. Empty incoming values change nothing, figures only fill gaps, and
 * fields the source doesn't know about (such as `employees_source`) are kept.
 */
export function refreshedBusiness<T extends Record<string, unknown>>(
  current: Record<string, unknown> | null | undefined,
  incoming: T,
): T {
  if (!current) return incoming;
  const out: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(incoming)) if (!isEmpty(v)) out[k] = v;
  for (const k of FIGURES) if (!isEmpty(current[k])) out[k] = current[k];
  for (const k of ID_MAPS) {
    out[k] = { ...(current[k] as object | null | undefined), ...(incoming[k] as object | null | undefined) };
  }
  return out as T;
}
