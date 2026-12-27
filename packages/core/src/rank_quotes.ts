/**
 * Stage 3 comparison (plan.md §5 stage 3). Everything in lei (BNR rate),
 * transport counted once per supplier used. Options:
 *  - "recommended": the best weighted score (cost, lead time, supplier rating);
 *  - "cheapest": the lowest total, mixing suppliers;
 *  - "fastest": the shortest wait for the last piece, then cost;
 *  - "single": the cheapest single supplier for everything (one delivery).
 * Duplicate selections are merged; the top 3 are shown. Pure, tested.
 */
import { toRon, type Rates } from "./fx_rates";

export type RankItem = { id: string; description: string; qty: number | null };
export type RankQuote = {
  id: string;
  needItemId: string;
  providerId: string;
  unitPrice: number;
  currency: string;
  qty: number | null;
  deliveryCost: number | null;
  leadTimeDays: number | null;
};
export type RankProvider = { id: string; name: string; rating: number | null };
export type Weights = { price: number; time: number; rating: number };

export const DEFAULT_WEIGHTS: Weights = { price: 0.6, time: 0.25, rating: 0.15 };

export type OptionKey = "recommended" | "cheapest" | "fastest" | "single";

export const OPTION_TITLE: Record<OptionKey, string> = {
  recommended: "Recomandat",
  cheapest: "Cel mai mic cost",
  fastest: "Cel mai rapid",
  single: "Un singur furnizor",
};

export type OptionLine = { itemId: string; quoteId: string; providerId: string; qty: number; unitRon: number; lineRon: number; leadTimeDays: number | null };

export type RankOption = {
  key: OptionKey;
  /** Other names this same selection also wins under ("cheapest" when recommended is also the cheapest). */
  alsoKeys: OptionKey[];
  lines: OptionLine[];
  providerIds: string[];
  itemsRon: number;
  deliveryRon: number;
  totalRon: number;
  /** Days until the last piece is ready; null when a supplier gave no lead time. */
  maxLeadDays: number | null;
  avgRating: number | null;
  score: number;
};

export type Ranking = {
  options: RankOption[];
  /** Pieces with no usable confirmed price. */
  missing: string[];
  /** Quotes left out: currency without a BNR rate. */
  skipped: Array<{ quoteId: string; currency: string }>;
};

const MAX_PROVIDERS = 12;
const round2 = (n: number) => Math.round(n * 100) / 100;

type Priced = RankQuote & { unitRon: number; deliveryRon: number };

export function rankQuotes(items: RankItem[], quotes: RankQuote[], providers: RankProvider[], rates: Rates, weights: Weights = DEFAULT_WEIGHTS): Ranking {
  const skipped: Ranking["skipped"] = [];
  const priced: Priced[] = [];
  for (const q of quotes) {
    // Lei pass through exactly: normalised prices (compare_quotes.ts) carry more than 2 decimals per unit.
    const lei = q.currency.toUpperCase() === "RON";
    const unitRon = lei ? q.unitPrice : toRon(q.unitPrice, q.currency, rates);
    const deliveryRon = q.deliveryCost ? (lei ? q.deliveryCost : toRon(q.deliveryCost, q.currency, rates)) : 0;
    if (unitRon === null || deliveryRon === null) {
      skipped.push({ quoteId: q.id, currency: q.currency });
      continue;
    }
    priced.push({ ...q, unitRon, deliveryRon });
  }
  const itemIds = new Set(items.map((i) => i.id));
  const byItem = new Map<string, Priced[]>();
  for (const q of priced) if (itemIds.has(q.needItemId)) byItem.set(q.needItemId, [...(byItem.get(q.needItemId) ?? []), q]);
  const missing = items.filter((i) => !byItem.get(i.id)?.length).map((i) => i.id);
  if (missing.length || items.length === 0) return { options: [], missing, skipped };

  const rating = new Map(providers.map((p) => [p.id, p.rating]));
  // Transport per supplier: the highest one quoted (it's usually per order, repeated on each line).
  const delivery = new Map<string, number>();
  for (const q of priced) delivery.set(q.providerId, Math.max(delivery.get(q.providerId) ?? 0, q.deliveryRon));
  const qtyOf = (i: RankItem, q: Priced) => i.qty ?? q.qty ?? 1;

  // Suppliers that priced at least one piece, cheapest first (cap keeps the subset search small).
  const supplierIds = [...new Set(priced.filter((q) => itemIds.has(q.needItemId)).map((q) => q.providerId))]
    .sort((a, b) => minUnit(priced, a) - minUnit(priced, b))
    .slice(0, MAX_PROVIDERS);

  type Pick = (i: RankItem, qs: Priced[]) => Priced;
  const cheapestPick: Pick = (i, qs) => qs.reduce((a, b) => (qtyOf(i, b) * b.unitRon < qtyOf(i, a) * a.unitRon ? b : a));
  const fastestPick: Pick = (i, qs) =>
    qs.reduce((a, b) => {
      const la = a.leadTimeDays ?? 9999;
      const lb = b.leadTimeDays ?? 9999;
      return lb < la || (lb === la && b.unitRon < a.unitRon) ? b : a;
    });

  function build(set: Set<string>, pick: Pick): Omit<RankOption, "key" | "alsoKeys" | "score"> | null {
    const lines: OptionLine[] = [];
    for (const i of items) {
      const qs = (byItem.get(i.id) ?? []).filter((q) => set.has(q.providerId));
      if (!qs.length) return null;
      const q = pick(i, qs);
      const qty = qtyOf(i, q);
      lines.push({ itemId: i.id, quoteId: q.id, providerId: q.providerId, qty, unitRon: q.unitRon, lineRon: round2(qty * q.unitRon), leadTimeDays: q.leadTimeDays });
    }
    const used = [...new Set(lines.map((l) => l.providerId))];
    const itemsRon = round2(lines.reduce((s, l) => s + l.lineRon, 0));
    const deliveryRon = round2(used.reduce((s, p) => s + (delivery.get(p) ?? 0), 0));
    const leads = lines.map((l) => l.leadTimeDays);
    const ratings = used.map((p) => rating.get(p)).filter((r): r is number => typeof r === "number");
    return {
      lines,
      providerIds: used,
      itemsRon,
      deliveryRon,
      totalRon: round2(itemsRon + deliveryRon),
      maxLeadDays: leads.some((l) => l === null) ? null : Math.max(...(leads as number[])),
      avgRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    };
  }

  const candidates: Array<Omit<RankOption, "key" | "alsoKeys" | "score">> = [];
  for (let mask = 1; mask < 1 << supplierIds.length; mask++) {
    const set = new Set(supplierIds.filter((_, i) => mask & (1 << i)));
    for (const pick of [cheapestPick, fastestPick]) {
      const c = build(set, pick);
      // Only selections that use every supplier in the set (otherwise a smaller set says the same).
      if (c && c.providerIds.length === set.size) candidates.push(c);
    }
  }
  if (!candidates.length) return { options: [], missing, skipped };

  const minTotal = Math.min(...candidates.map((c) => c.totalRon));
  const leadKnown = candidates.filter((c) => c.maxLeadDays !== null).map((c) => c.maxLeadDays as number);
  const minLead = leadKnown.length ? Math.max(1, Math.min(...leadKnown)) : null;
  const score = (c: (typeof candidates)[number]) => {
    const price = minTotal / c.totalRon;
    const time = minLead === null ? 0.5 : c.maxLeadDays === null ? 0.3 : minLead / Math.max(1, c.maxLeadDays);
    const rate = c.avgRating === null ? 0.5 : c.avgRating / 5;
    const w = weights.price + weights.time + weights.rating || 1;
    return Math.round(((weights.price * price + weights.time * time + weights.rating * rate) / w) * 1000) / 1000;
  };
  const scored = candidates.map((c) => ({ ...c, score: score(c) }));
  const sig = (c: { lines: OptionLine[] }) => c.lines.map((l) => l.quoteId).join(",");

  const best = (cmp: (a: (typeof scored)[number], b: (typeof scored)[number]) => number, list = scored) => [...list].sort(cmp)[0];
  const chosen: Array<[OptionKey, (typeof scored)[number] | undefined]> = [
    ["recommended", best((a, b) => b.score - a.score || a.totalRon - b.totalRon)],
    ["cheapest", best((a, b) => a.totalRon - b.totalRon || b.score - a.score)],
    ["fastest", best((a, b) => (a.maxLeadDays ?? 9999) - (b.maxLeadDays ?? 9999) || a.totalRon - b.totalRon)],
    ["single", best((a, b) => a.totalRon - b.totalRon, scored.filter((c) => c.providerIds.length === 1))],
  ];
  const options: RankOption[] = [];
  for (const [key, c] of chosen) {
    if (!c) continue;
    const same = options.find((o) => sig(o) === sig(c));
    if (same) same.alsoKeys.push(key);
    else options.push({ ...c, key, alsoKeys: [] });
  }
  return { options: options.slice(0, 3), missing, skipped };
}

function minUnit(quotes: Priced[], providerId: string) {
  return Math.min(...quotes.filter((q) => q.providerId === providerId).map((q) => q.unitRon));
}

/** Short Romanian reasons for an option card. */
export function optionReasons(o: RankOption, cheapestTotal: number): string[] {
  const out: string[] = [];
  const keys = [o.key, ...o.alsoKeys];
  if (keys.includes("cheapest")) out.push("cel mai mic cost total");
  else if (cheapestTotal > 0) out.push(`+${Math.round(((o.totalRon - cheapestTotal) / cheapestTotal) * 1000) / 10}% față de cel mai ieftin`);
  if (keys.includes("fastest")) out.push("cea mai scurtă așteptare");
  out.push(o.providerIds.length === 1 ? "o singură livrare" : `${o.providerIds.length} furnizori`);
  if (o.maxLeadDays === null) out.push("un furnizor nu a dat termenul");
  return out;
}
