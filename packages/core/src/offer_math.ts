/**
 * The client offer's numbers (plan.md §5 stage 3): cost per line in lei,
 * margin per line, transport, VAT. Everything rounded to bani. Pure, tested.
 * Transport goes into the products' prices, without margin, each line taking a
 * share by its cost; `transportRon` is a separate row, only on older offers.
 * A line with the user's own price (`sellUnitRon`) has no known cost: the price
 * stays exactly as given, and the offer's cost and profit are unknown. A line
 * with a supplier's cost and a fixed price (`fixedUnitRon`) keeps both: the
 * price is the user's, the cost and profit stay known. The discount comes off
 * the total, before VAT.
 */

export type OfferLineInput = { costUnitRon: number | null; qty: number; marginPct: number; sellUnitRon?: number; fixedUnitRon?: number };
/** `value`: percent, or lei without VAT. */
export type Discount = { kind: "pct" | "lei"; value: number };

export type OfferSettings = {
  marginPct: number;
  vatPct: number;
  validityDays: number;
  paymentTerms: string;
  weights: { price: number; time: number; rating: number };
};

/** Romania's standard VAT since 1 August 2025. */
export const DEFAULT_OFFER_SETTINGS: OfferSettings = {
  marginPct: 20,
  vatPct: 21,
  validityDays: 15,
  paymentTerms: "OP la 30 zile.",
  weights: { price: 0.6, time: 0.25, rating: 0.15 },
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Selling price per unit: cost plus margin on cost. */
export const sellUnit = (costUnitRon: number, marginPct: number) => round2(costUnitRon * (1 + marginPct / 100));

export type OfferTotals = {
  lines: Array<{ sellUnitRon: number; totalRon: number; costRon: number | null }>;
  itemsRon: number;
  transportRon: number;
  /** Products and transport, before the discount. */
  beforeRon: number;
  discountRon: number;
  /** After the discount. */
  netRon: number;
  vatRon: number;
  grossRon: number;
  /** Null when a line's cost isn't known; then the profit isn't either. */
  costRon: number | null;
  profitRon: number | null;
  /** Profit as a share of the net price. */
  marginOnSalePct: number | null;
};

export function offerTotals(lines: OfferLineInput[], transportRon: number, vatPct: number, transportCostRon = transportRon, transportInPriceRon = 0, discount: Discount | null = null): OfferTotals {
  // A price the user gave takes no share of the transport; the others carry all of it.
  const costed = lines.flatMap((l) => (l.sellUnitRon === undefined && l.fixedUnitRon === undefined ? [(l.costUnitRon ?? 0) * l.qty] : []));
  const all = costed.reduce((s, x) => s + x, 0);
  const share = (cost: number, qty: number) => (qty > 0 ? (Math.max(0, transportInPriceRon) * (all > 0 ? (cost * qty) / all : 1 / costed.length)) / qty : 0);
  const rows = lines.map((l) => {
    const sellUnitRon = l.sellUnitRon ?? l.fixedUnitRon ?? round2((l.costUnitRon ?? 0) * (1 + l.marginPct / 100) + share(l.costUnitRon ?? 0, l.qty));
    return { sellUnitRon, totalRon: round2(sellUnitRon * l.qty), costRon: l.costUnitRon === null ? null : round2(l.costUnitRon * l.qty) };
  });
  const itemsRon = round2(rows.reduce((s, r) => s + r.totalRon, 0));
  const transport = round2(Math.max(0, transportRon));
  const beforeRon = round2(itemsRon + transport);
  const discountRon = discount ? Math.min(beforeRon, round2(discount.kind === "pct" ? (beforeRon * discount.value) / 100 : discount.value)) : 0;
  const netRon = round2(beforeRon - discountRon);
  const vatRon = round2((netRon * vatPct) / 100);
  const costRon = rows.some((r) => r.costRon === null) ? null : round2(rows.reduce((s, r) => s + r.costRon!, 0) + Math.max(0, transportCostRon));
  const profitRon = costRon === null ? null : round2(netRon - costRon);
  return {
    lines: rows,
    itemsRon,
    transportRon: transport,
    beforeRon,
    discountRon,
    netRon,
    vatRon,
    grossRon: round2(netRon + vatRon),
    costRon,
    profitRon,
    marginOnSalePct: profitRon === null ? null : netRon > 0 ? Math.round((profitRon / netRon) * 1000) / 10 : 0,
  };
}

/**
 * A selling price in lei, or null when it isn't one. More than 2 decimals is
 * refused, not rounded: the client would get another price than the user said.
 */
export function cleanPrice(n: number): number | null {
  const v = round2(n);
  return Number.isFinite(n) && v > 0 && v < 1e8 && Math.abs(n - v) < 1e-6 ? v : null;
}

/** A discount that leaves something to pay, or why not. `beforeRon`: the total it comes off. */
export function discountProblem(d: Discount, beforeRon: number): string | null {
  if (!Number.isFinite(d.value) || Math.abs(d.value - round2(d.value)) > 1e-6) return "Discountul are cel mult 2 zecimale.";
  if (d.kind === "pct") return d.value > 0 && d.value <= 90 ? null : "Discountul: între 0 și 90%.";
  return d.value > 0 && d.value < beforeRon ? null : "Discountul în lei trebuie să fie mai mic decât totalul ofertei.";
}

export const discountText = (d: Discount) => (d.kind === "pct" ? `${String(d.value).replace(".", ",")}%` : "");

export function cleanMargin(n: unknown): number | null {
  const v = typeof n === "number" ? n : Number(String(n ?? "").replace(",", "."));
  return Number.isFinite(v) && v >= -50 && v <= 500 ? Math.round(v * 100) / 100 : null;
}
