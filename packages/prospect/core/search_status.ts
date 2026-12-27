/**
 * Which search service runs, in words a person reads. Shared by Convex and the UI. Pure.
 *
 * Search walks config/contact_sources.json → search_engines: Serper's free queries,
 * then Brave up to its monthly cap, with no approval step and nothing paid for.
 */

import { roNumber } from "./ro_format";

export interface EngineInfo { engine: string; limit: number | null; period: string | null }
export interface EngineUse { engine: string; used: number }

/** The service behind a search, for a contact or a run that came from a saved result. */
export const SAVED_SEARCH = "saved";

const NAMES: Record<string, string> = {
  serper_free: "Serper", serper_paid: "Serper", brave: "Brave", google_cse: "Google", [SAVED_SEARCH]: "Căutare salvată",
};

export function engineName(engine: string): string {
  return NAMES[engine] ?? engine;
}

/** { serper_free: 6, brave: 4 } → "Serper 6, Brave 4". Null when nothing was searched live. */
export function enginesUsed(byEngine: Record<string, number | undefined> | null | undefined): string | null {
  const parts = Object.entries(byEngine ?? {}).filter(([, n]) => (n ?? 0) > 0).map(([e, n]) => `${engineName(e)} ${n}`);
  return parts.length ? parts.join(", ") : null;
}

/** What to store on a contact found through this search result. */
export function searchVia(res: { cached: boolean; engine: string }): string | null {
  if (res.cached) return SAVED_SEARCH;
  return res.engine === "none" ? null : res.engine;
}

export function foundThrough(via: string): string {
  return via === SAVED_SEARCH ? "Căutare salvată" : `Găsit prin ${engineName(via)}`;
}

export interface NextSearch { engine: string; left: number | null; label: string }

/** The service the next search will use, or null when none is left. */
export function nextSearch(
  engines: EngineInfo[], usage: EngineUse[], available: (engine: string) => boolean,
): NextSearch | null {
  for (const e of engines) {
    if (e.engine === "serper_paid" || !available(e.engine)) continue;
    const left = e.limit == null ? null : Math.max(0, e.limit - (usage.find((u) => u.engine === e.engine)?.used ?? 0));
    if (left === 0) continue;
    const count = left == null ? "" : roNumber(left);
    const name = engineName(e.engine);
    const label =
      e.engine === "serper_free" ? `Serper gratuit, încă ${count}`
      : left == null ? name
      : `${name}, încă ${count}${e.period === "month" ? " luna aceasta" : e.period === "day" ? " azi" : ""}`;
    return { engine: e.engine, left, label };
  }
  return null;
}

/** Why search stopped. `failure` is an error that wasn't simply running out of queries. */
export function searchStoppedMessage(failure: string | null): string {
  return failure
    ? `căutare oprită: ${failure}`
    : "căutare indisponibilă până luna viitoare: interogările gratuite Serper și limita lunară Brave sunt epuizate";
}
