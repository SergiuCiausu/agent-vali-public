/** The real core code run over a deal from deals.ts. Pure; the panels only render it. */
import { compareQuotes, normalizedForRanking, type CmpOptions } from "@core/compare_quotes";
import { optionReasons, rankQuotes, DEFAULT_WEIGHTS, type RankOption, type Weights } from "@core/rank_quotes";
import { offerProgress } from "@core/offer_progress";
import { quotesReadiness, replyDeadline } from "@core/quote_rules";
import { DEFAULT_OFFER_SETTINGS, offerTotals, type Discount } from "@core/offer_math";
import { orderSubtotal } from "@core/order_rules";
import { isLate, lastExpected, margin, orderDelivered } from "@core/delivery_rules";
import { DEMO_TODAY, RATES, SITE_VAT } from "./agent";
import { SUPPLIERS, supplierName, type Deal, type Order } from "./deals";

export { DEFAULT_WEIGHTS };

export function comparison(d: Deal, weights: Weights = DEFAULT_WEIGHTS) {
  const items = d.items.map((i) => ({ id: i.id, qty: i.qty, unit: i.unit }));
  const quotes = d.quotes.filter((q) => q.status !== "rejected");
  const o: CmpOptions = {
    rates: RATES,
    vatPct: DEFAULT_OFFER_SETTINGS.vatPct,
    siteVat: SITE_VAT,
    ratings: Object.fromEntries(SUPPLIERS.map((p) => [p.id, p.rating])),
    weights,
    today: DEMO_TODAY,
  };
  const pieces = compareQuotes(items, quotes, o);
  const confirmed = quotes.filter((q) => q.status === "confirmed");
  const ranking = rankQuotes(
    d.items.map((i) => ({ id: i.id, description: i.description, qty: i.qty })),
    normalizedForRanking(items, confirmed, o),
    SUPPLIERS.map((p) => ({ id: p.id, name: p.name, rating: p.rating })),
    RATES,
    weights,
  );
  const cheapest = ranking.options.length ? Math.min(...ranking.options.map((x) => x.totalRon)) : 0;
  const options = ranking.options.map((x) => ({ ...x, reasons: optionReasons(x, cheapest) }));
  const left = d.rfqs.filter((r) => r.status !== "draft");
  const progress = offerProgress(d.items.map((i) => i.id), left, quotes.filter((q) => !q.superseded).map((q) => ({ providerId: q.providerId, needItemId: q.needItemId, status: q.status })), DEMO_TODAY);
  const readiness = quotesReadiness(d.items.map((i) => i.id), left, confirmed.filter((q) => !q.superseded), DEMO_TODAY);
  return { pieces, ranking: { ...ranking, options }, progress, readiness };
}

export type Option = ReturnType<typeof comparison>["ranking"]["options"][number];

export const replyBy = replyDeadline;

/** The offer's figures: the picked option, the margins, transport and discount, through offer_math.ts. */
export function offerFigures(d: Deal, weights: Weights = DEFAULT_WEIGHTS) {
  const offer = d.offer;
  const { ranking } = comparison(d, weights);
  const pick: (RankOption & { reasons: string[] }) | undefined = ranking.options.find((o) => o.key === offer?.optionKey) ?? ranking.options[0];
  if (!offer || !pick) return null;
  const margins = pick.lines.map((l) => offer.lineMargins[l.itemId] ?? offer.marginPct);
  const lines = pick.lines.map((l, i) => ({ costUnitRon: l.unitRon, qty: l.qty, marginPct: margins[i]! }));
  const discount: Discount | null = offer.discountPct > 0 ? { kind: "pct", value: offer.discountPct } : null;
  const transport = pick.deliveryRon;
  const totals = offerTotals(lines, offer.transportInPrice ? 0 : transport, DEFAULT_OFFER_SETTINGS.vatPct, transport, offer.transportInPrice ? transport : 0, discount);
  return { pick, margins, totals, discount, transport };
}

/** An order's value in lei, transport included. */
export const orderRon = (o: Order) => (orderSubtotal(o.lines) + o.deliveryCost) * (RATES[o.currency] ?? 1);
export const orderTotal = (o: Order) => orderSubtotal(o.lines) + o.deliveryCost;

/** Stage 7 figures: cost of the orders in lei, the last piece expected, the margin over the offer. */
export function deliverySummary(d: Deal) {
  const placed = d.orders.filter((o) => o.status !== "to_place" && o.status !== "cancelled");
  const costRon = Math.round(placed.reduce((s, o) => s + orderRon(o), 0) * 100) / 100;
  const last = lastExpected(placed);
  const late = placed.filter((o) => isLate(o, DEMO_TODAY));
  return {
    costRon,
    foreign: placed.some((o) => o.currency !== "RON"),
    last,
    late,
    delivered: placed.filter((o) => o.status === "delivered" || orderDelivered(o.lines)).length,
    orders: placed.length,
    margin: margin(d.offerNetRon, costRon),
    suppliers: [...new Set(d.orders.map((o) => supplierName(o.providerId)))],
    lateSuppliers: late.map((o) => supplierName(o.providerId)),
  };
}
