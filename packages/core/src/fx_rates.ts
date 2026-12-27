/**
 * BNR's reference rates (curs.bnr.ro/nbrfxrates.xml), as lei per one
 * unit of each currency. Pure: Convex fetches and caches the XML once a day.
 */

/** curs.bnr.ro since 2026 (www.bnr.ro/nbrfxrates.xml now redirects to the home page). */
export const BNR_URLS = ["https://curs.bnr.ro/nbrfxrates.xml", "https://www.bnr.ro/nbrfxrates.xml"];

export type Rates = Record<string, number>;

/** `<Cube date="2026-11-20"><Rate currency="EUR">4.9765</Rate><Rate currency="HUF" multiplier="100">1.2345</Rate>…` */
export function parseBnrXml(xml: string): { day: string; rates: Rates } | null {
  const day = /<Cube\s+date="(\d{4}-\d{2}-\d{2})"/.exec(xml)?.[1];
  if (!day) return null;
  const rates: Rates = { RON: 1 };
  for (const m of xml.matchAll(/<Rate\s+([^>]*)>\s*([\d.]+)\s*<\/Rate>/g)) {
    const attrs = m[1] ?? "";
    const currency = /currency="([A-Z]{3})"/.exec(attrs)?.[1];
    const multiplier = Number(/multiplier="(\d+)"/.exec(attrs)?.[1] ?? 1);
    const value = Number(m[2]);
    if (!currency || !Number.isFinite(value) || value <= 0 || !multiplier) continue;
    rates[currency] = value / multiplier;
  }
  return Object.keys(rates).length > 1 ? { day, rates } : null;
}

/** An amount in lei, or null when the currency has no rate. */
export function toRon(amount: number, currency: string, rates: Rates): number | null {
  const r = rates[currency.toUpperCase()];
  return r ? Math.round(amount * r * 100) / 100 : null;
}
