/**
 * Supplier orders (plan.md §5 stages 5–6, D12–D14). Pure; convex/orders.ts
 * applies it.
 *
 * - One order per supplier from the accepted offer; channel from the
 *   supplier's preferred one (email and site are automated, phone and message
 *   are recorded by hand, D12).
 * - The texts: the order email, the list to copy on the site, the call
 *   script, the WhatsApp text.
 * - A confirmation whose price or quantity differs from the order blocks it
 *   until the user accepts the difference.
 * - All placed → Comandă furnizor; all confirmed → Recepționat furnizor (D14).
 */
import { formatMoney } from "./format";
import { greeting } from "./rfq_text";
import { addWorkingDays } from "./working_days";

export const ORDER_CHANNELS = ["email", "site", "phone", "message"] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

export const ORDER_STATUSES = ["to_place", "placed", "confirmed", "shipped", "delivered", "problem", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_RO: Record<OrderStatus, string> = {
  to_place: "De plasat",
  placed: "Așteaptă confirmare",
  confirmed: "Confirmată",
  shipped: "Expediată",
  delivered: "Livrată",
  problem: "Problemă",
  cancelled: "Anulată",
};

export const CHANNEL_RO: Record<OrderChannel, string> = { email: "Email", site: "Pe site", phone: "Telefon", message: "Mesaj (WhatsApp)" };

/** The order's channel from the supplier's preferred one, falling back to what's possible. */
export function channelFor(p: { preferredChannel: "email" | "phone" | "whatsapp" | "web"; emails: string[]; website: string | null; phones: string[]; whatsapp: string | null }): OrderChannel {
  if (p.preferredChannel === "web" && p.website) return "site";
  if (p.preferredChannel === "whatsapp" && (p.whatsapp || p.phones.length)) return "message";
  if (p.preferredChannel === "phone" && p.phones.length) return "phone";
  if (p.emails.length) return "email";
  if (p.website) return "site";
  return p.whatsapp ? "message" : "phone";
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export type OrderLineIn = { description: string; partCode: string | null; qty: number; unit: string; unitPrice: number };

export function lineTotal(l: { qty: number; unitPrice: number }): number {
  return round2(l.qty * l.unitPrice);
}

export function orderSubtotal(lines: Array<{ qty: number; unitPrice: number }>): number {
  return round2(lines.reduce((s, l) => s + lineTotal(l), 0));
}

const qtyText = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace(".", ","));

function linesBlock(lines: OrderLineIn[], currency: string): string[] {
  return lines.map(
    (l, i) => `${i + 1}. ${l.description}${l.partCode ? ` (cod ${l.partCode})` : ""} – ${qtyText(l.qty)} ${l.unit} × ${formatMoney(l.unitPrice, currency)} = ${formatMoney(lineTotal(l), currency)}`,
  );
}

export type OrderTextInput = {
  supplierName: string;
  contactPerson: string | null;
  lines: OrderLineIn[];
  currency: string;
  deliveryCost: number;
  /** "oferta dvs. din 12 noiembrie" or the quote's subject; null when unknown. */
  quoteRef: string | null;
  deliveryAddress: string | null;
  /** Invoicing details: company name, CUI, Reg. Com., address. */
  billing: { name: string; cui: string | null; regCom: string | null; address: string | null } | null;
  senderName: string;
  senderPhone: string | null;
  /** Our reference for the order, e.g. the deal / client name. */
  reference: string | null;
};

export function orderTotalText(c: Pick<OrderTextInput, "lines" | "currency" | "deliveryCost">): string {
  return formatMoney(round2(orderSubtotal(c.lines) + c.deliveryCost), c.currency);
}

/** The order email (Claude may rewrite the wording; every figure must stay). */
export function orderEmailTemplate(c: OrderTextInput): { subject: string; body: string } {
  const billing = c.billing
    ? [c.billing.name, c.billing.cui ? `CUI ${c.billing.cui}` : null, c.billing.regCom ? `Reg. Com. ${c.billing.regCom}` : null, c.billing.address].filter(Boolean).join(", ")
    : null;
  const body = [
    greeting(c.contactPerson),
    "",
    `Vă rugăm să ne livrați, conform ${c.quoteRef ?? "ofertei dumneavoastră"}:`,
    ...linesBlock(c.lines, c.currency),
    c.deliveryCost > 0 ? `Transport: ${formatMoney(c.deliveryCost, c.currency)}` : null,
    `Total comandă: ${orderTotalText(c)} (fără TVA).`,
    "",
    c.deliveryAddress ? `Adresa de livrare: ${c.deliveryAddress}` : null,
    billing ? `Date de facturare: ${billing}` : null,
    "",
    "Vă rugăm să ne confirmați comanda, cu prețurile și data de livrare.",
    "",
    "Cu stimă,",
    c.senderName,
    c.senderPhone,
  ].filter((x): x is string => x !== null);
  return { subject: `Comandă${c.reference ? ` ${c.reference}` : ""} – ${c.supplierName}`.slice(0, 150), body: body.join("\n").replace(/\n{3,}/g, "\n\n") };
}

/** The list to copy into the supplier's site (D13): codes, quantities, address. */
export function siteList(c: OrderTextInput): string {
  return [
    ...c.lines.map((l) => `${l.partCode ? `${l.partCode} ` : ""}${l.description} – ${qtyText(l.qty)} ${l.unit}`),
    c.deliveryAddress ? `Livrare: ${c.deliveryAddress}` : null,
    c.billing ? `Facturare: ${c.billing.name}${c.billing.cui ? `, ${c.billing.cui}` : ""}` : null,
  ]
    .filter((x): x is string => x !== null)
    .join("\n");
}

export function orderCallScript(c: OrderTextInput): string {
  return [
    `Bună ziua, sunt ${c.senderName}. Aș vrea să plasez o comandă${c.quoteRef ? `, conform ${c.quoteRef}` : ""}:`,
    ...linesBlock(c.lines, c.currency),
    `Total: ${orderTotalText(c)} fără TVA.`,
    c.deliveryAddress ? `Livrare la: ${c.deliveryAddress}.` : null,
    "Întrebați: numărul comenzii, data de livrare, cine a preluat comanda. Cereți confirmarea și pe email.",
  ]
    .filter((x): x is string => x !== null)
    .join("\n");
}

export function orderMessageText(c: OrderTextInput): string {
  return [
    `${greeting(c.contactPerson)} sunt ${c.senderName}. Vă rog să plasați comanda${c.quoteRef ? ` conform ${c.quoteRef}` : ""}:`,
    ...linesBlock(c.lines, c.currency),
    `Total ${orderTotalText(c)} fără TVA.${c.deliveryAddress ? ` Livrare: ${c.deliveryAddress}.` : ""}`,
    "Vă rog confirmați cu data de livrare. Mulțumesc!",
  ].join("\n");
}

export type OrderedLine = { id: string; description: string; qty: number; unitPrice: number };
export type ConfirmedLine = { id: string; unitPrice: number | null; qty: number | null };
export type LineDifference = { id: string; description: string; orderedPrice: number; confirmedPrice: number | null; orderedQty: number; confirmedQty: number | null };

/**
 * Lines whose confirmed price or quantity differs from the order. Prices
 * within 0.5% (and 1 cent) count as the same; a missing value isn't a difference.
 */
export function findDifferences(ordered: OrderedLine[], confirmed: ConfirmedLine[]): LineDifference[] {
  const out: LineDifference[] = [];
  for (const o of ordered) {
    const c = confirmed.find((x) => x.id === o.id);
    if (!c) continue;
    const priceDiff = c.unitPrice !== null && Math.abs(c.unitPrice - o.unitPrice) > Math.max(0.01, o.unitPrice * 0.005);
    const qtyDiff = c.qty !== null && Math.abs(c.qty - o.qty) > 1e-9;
    if (priceDiff || qtyDiff) {
      out.push({ id: o.id, description: o.description, orderedPrice: o.unitPrice, confirmedPrice: priceDiff ? c.unitPrice : null, orderedQty: o.qty, confirmedQty: qtyDiff ? c.qty : null });
    }
  }
  return out;
}

const live = (statuses: readonly OrderStatus[]) => statuses.filter((s) => s !== "cancelled");
const AFTER_PLACED: readonly OrderStatus[] = ["placed", "confirmed", "shipped", "delivered"];
const AFTER_CONFIRMED: readonly OrderStatus[] = ["confirmed", "shipped", "delivered"];

/** Every (not cancelled) order is placed: the deal can go to Comandă furnizor. */
export function allPlaced(statuses: readonly OrderStatus[]): boolean {
  const l = live(statuses);
  return l.length > 0 && l.every((s) => AFTER_PLACED.includes(s));
}

/** Every (not cancelled) order is confirmed (D14): Recepționat furnizor. */
export function allConfirmed(statuses: readonly OrderStatus[]): boolean {
  const l = live(statuses);
  return l.length > 0 && l.every((s) => AFTER_CONFIRMED.includes(s));
}

/** Which /comenzi tab an order is on. "late": confirmed, promised day passed, not delivered. */
export function orderTab(o: { status: OrderStatus; promisedDate: string | null }, today: string): "to_place" | "waiting" | "transit" | "late" | "delivered" | null {
  if (o.status === "cancelled") return null;
  if (o.status === "to_place") return "to_place";
  if (o.status === "placed") return "waiting";
  if (o.status === "delivered") return "delivered";
  if (o.promisedDate && o.promisedDate < today) return "late";
  return "transit";
}

/** Plan.md stage 6: no confirmation 2 working days after placing → "Cere confirmarea". */
export function confirmationDue(placedDay: string, today: string): boolean {
  return today >= addWorkingDays(placedDay, 2);
}

/** Site orders: no confirmation email within an hour of opening the site → enter it by hand. */
export const SITE_WAIT_MS = 3_600_000;
