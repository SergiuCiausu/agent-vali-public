/**
 * Stage 7 (plan.md §5: Recepționat furnizor → Livrat, D15). Pure; the
 * Convex side is convex/_orders.ts and convex/orders.ts.
 *
 * - Deliveries per line, partial quantities allowed; an order is delivered
 *   when every line is.
 * - The deal's figures: cost of all orders in lei, the day the last piece
 *   is expected, the margin against the client offer.
 * - Late: confirmed or shipped, promised day passed, not delivered.
 * - All delivered → Livrat, and the "goods arrived" email to the client.
 */
import { greeting } from "./rfq_text";
import type { OrderStatus } from "./order_rules";

export const LIVRAT_STAGE = "Livrat";

const EPS = 1e-9;

export type DeliveredLine = { qty: number; deliveredQty: number };

export const lineDone = (l: DeliveredLine) => l.deliveredQty + EPS >= l.qty;
export const orderDelivered = (lines: DeliveredLine[]) => lines.length > 0 && lines.every(lineDone);
export const partlyDelivered = (lines: DeliveredLine[]) => lines.some((l) => l.deliveredQty > EPS) && !orderDelivered(lines);

/**
 * The new delivered quantity of each line after a delivery. `delivered`
 * lists what arrived now per line id; no list = everything still missing.
 * Never more than ordered; quantities must be positive.
 */
export function applyDelivery(
  lines: Array<{ id: string; qty: number; deliveredQty: number }>,
  delivered: Array<{ id: string; qty: number }> | null,
): Array<{ id: string; deliveredQty: number }> {
  return lines.map((l) => {
    const now = delivered === null ? l.qty - l.deliveredQty : (delivered.find((d) => d.id === l.id)?.qty ?? 0);
    if (!(now >= 0)) throw new Error("Cantitatea livrată trebuie să fie pozitivă.");
    return { id: l.id, deliveredQty: Math.min(l.qty, Math.round((l.deliveredQty + now) * 1000) / 1000) };
  });
}

/** Every (not cancelled) order delivered: the deal can go to Livrat. */
export function allDelivered(statuses: readonly OrderStatus[]): boolean {
  const l = statuses.filter((s) => s !== "cancelled");
  return l.length > 0 && l.every((s) => s === "delivered");
}

/** Plan.md stage 7: past its promised day and not delivered. */
export function isLate(o: { status: OrderStatus; promisedDate: string | null }, today: string): boolean {
  return (o.status === "confirmed" || o.status === "shipped") && !!o.promisedDate && o.promisedDate < today;
}

/** The day the last piece is expected: the latest promised day of the orders not delivered; null if one has no date. */
export function lastExpected(orders: Array<{ status: OrderStatus; promisedDate: string | null }>): { day: string | null; unknown: boolean } {
  const open = orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled");
  if (!open.length) return { day: null, unknown: false };
  const unknown = open.some((o) => !o.promisedDate);
  const days = open.map((o) => o.promisedDate).filter((d): d is string => !!d).sort();
  return { day: days.at(-1) ?? null, unknown };
}

/** Margin of the client offer (net, lei) over the orders' cost (lei). */
export function margin(offerNetRon: number | null, costRon: number): { amount: number; pct: number } | null {
  if (offerNetRon === null || offerNetRon <= 0) return null;
  const amount = Math.round((offerNetRon - costRon) * 100) / 100;
  return { amount, pct: Math.round((amount / offerNetRon) * 1000) / 10 };
}

export type ArrivedInput = {
  contactName: string | null;
  items: Array<{ description: string; qty: number; unit: string }>;
  /** Already formatted, e.g. "marți, 25 noiembrie". */
  installDayText: string | null;
  offerNumber: string | null;
  senderName: string;
  senderPhone: string | null;
};

const qtyText = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace(".", ","));

/** D15: "all equipment has arrived and is ready to be installed", with the list and a proposed installation date. */
export function arrivedEmailTemplate(c: ArrivedInput): { subject: string; body: string } {
  const body = [
    greeting(c.contactName),
    "",
    `Vă anunțăm că toate echipamentele${c.offerNumber ? ` din oferta ${c.offerNumber}` : ""} au sosit și sunt pregătite pentru montaj:`,
    ...c.items.map((i, n) => `${n + 1}. ${i.description} – ${qtyText(i.qty)} ${i.unit}`),
    "",
    c.installDayText ? `Vă propunem montajul ${c.installDayText}. Vă rugăm să ne confirmați dacă data vă convine sau să ne propuneți alta.` : "Vă rugăm să ne spuneți când vă convine să facem montajul.",
    "",
    "Cu stimă,",
    c.senderName,
    c.senderPhone,
  ].filter((x): x is string => x !== null);
  return { subject: `Echipamentele au sosit${c.offerNumber ? ` (oferta ${c.offerNumber})` : ""}`, body: body.join("\n") };
}

