/**
 * Stage 2 rules (plan.md §5): cleaning a price line, the 2-working-day reply
 * window, the reminder and when the deal may move to "Ofertă furnizor
 * primită". Pure, tested.
 */
import { addWorkingDays } from "./working_days";
import { fixDiacritics } from "./romanian";

export const REPLY_WORKING_DAYS = 2;

export type QuoteLineInput = {
  unitPrice: number;
  currency: string;
  qty: number | null;
  unit: string | null;
  deliveryCost: number | null;
  leadTimeDays: number | null;
  validUntil: string | null;
  warranty: string | null;
  notes: string | null;
  /** true = the price includes VAT, false = without, null = not said (W4 comparison flags it). */
  vatIncluded: boolean | null;
  /** The price is for a pack of this many of the unit (a 100 m roll → 100). */
  packQty: number | null;
};

const CURRENCY_ALIASES: Record<string, string> = { LEI: "RON", LEU: "RON", RON: "RON", "€": "EUR", EURO: "EUR", EUR: "EUR", $: "USD", USD: "USD", GBP: "GBP", "£": "GBP", CHF: "CHF", HUF: "HUF", PLN: "PLN" };

export function cleanCurrency(raw: unknown, fallback = "RON"): string {
  const s = String(raw ?? "").trim().toUpperCase().replace(/\.$/, "");
  if (!s) return fallback;
  if (CURRENCY_ALIASES[s]) return CURRENCY_ALIASES[s]!;
  return /^[A-Z]{3}$/.test(s) ? s : fallback;
}

/** "1.250,50" / "1,250.50" / "1250.5" / 1250.5 → 1250.5. Typed the Romanian way, "1.250" is 1250, never 1,25. */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  let s = String(raw ?? "").replace(/[^\d.,-]/g, "");
  if (!s) return null;
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const text = (v: unknown, max: number) => {
  const s = fixDiacritics(String(v ?? "").replace(/\s+/g, " ").trim());
  return s ? s.slice(0, max) : null;
};

const VAT_YES = /\b(cu tva|tva inclus|inclusiv tva|incl\.? ?tva|pret(ul)? contine tva)\b/;
const VAT_NO = /\b(fara tva|exclusiv tva|excl\.? ?tva|nu include tva|tva exclus)\b|\+ ?tva\b/;

/** "cu TVA" / "fără TVA" / "+TVA" in free text → true / false; null when it doesn't say or says both. */
export function vatFromText(raw: string | null | undefined): boolean | null {
  const t = (raw ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[şș]/gi, "s").replace(/[ţț]/gi, "t").toLowerCase();
  const yes = VAT_YES.test(t);
  const no = VAT_NO.test(t);
  return yes === no ? null : yes;
}

function cleanVat(raw: unknown, notes: string | null): boolean | null {
  if (typeof raw === "boolean") return raw;
  const s = String(raw ?? "").trim().toLowerCase();
  if (["true", "da", "cu", "yes"].includes(s)) return true;
  if (["false", "nu", "fara", "fără", "no"].includes(s)) return false;
  return vatFromText(notes);
}

export function cleanQuoteLine(raw: Partial<Record<keyof QuoteLineInput, unknown>>): { ok: true; value: QuoteLineInput } | { ok: false; error: string } {
  const price = parseAmount(raw.unitPrice);
  if (price === null || price <= 0 || price > 1e9) return { ok: false, error: "Prețul nu e valid." };
  const qty = parseAmount(raw.qty);
  const delivery = parseAmount(raw.deliveryCost);
  const lead = parseAmount(raw.leadTimeDays);
  const valid = String(raw.validUntil ?? "").trim();
  const notes = text(raw.notes, 1000);
  const pack = parseAmount(raw.packQty);
  return {
    ok: true,
    value: {
      unitPrice: Math.round(price * 10_000) / 10_000,
      currency: cleanCurrency(raw.currency),
      qty: qty !== null && qty > 0 ? qty : null,
      unit: text(raw.unit, 20),
      deliveryCost: delivery !== null && delivery >= 0 ? delivery : null,
      leadTimeDays: lead !== null && lead >= 0 && lead < 1000 ? Math.round(lead) : null,
      validUntil: /^\d{4}-\d{2}-\d{2}$/.test(valid) ? valid : null,
      warranty: text(raw.warranty, 120),
      notes,
      vatIncluded: cleanVat(raw.vatIncluded, notes),
      packQty: pack !== null && pack > 0 && pack < 1e6 && pack !== 1 ? pack : null,
    },
  };
}

/** The day by which a supplier should have answered. */
export const replyDeadline = (sentDay: string) => addWorkingDays(sentDay, REPLY_WORKING_DAYS);

export type RfqState = { id: string; status: string; sentDay: string | null };

const WAITING = new Set(["sent", "unknown"]);

/** "Revino la <furnizor>": still waiting, and the window has closed. */
export const reminderDue = (r: RfqState, today: string) => WAITING.has(r.status) && !!r.sentDay && replyDeadline(r.sentDay) <= today;

export type Readiness = {
  ready: boolean;
  /** Pieces without a confirmed price. */
  missing: string[];
  /** Requests still inside their reply window. */
  waiting: string[];
};

/**
 * plan.md §5: every piece has at least one confirmed price, and every request
 * that went out was answered or its window has closed. The app then asks the
 * user before moving the deal.
 */
export function quotesReadiness(
  itemIds: string[],
  rfqs: RfqState[],
  confirmed: Array<{ needItemId: string }>,
  today: string,
): Readiness {
  const priced = new Set(confirmed.map((q) => q.needItemId));
  const missing = itemIds.filter((id) => !priced.has(id));
  const waiting = rfqs.filter((r) => WAITING.has(r.status) && !!r.sentDay && replyDeadline(r.sentDay) > today).map((r) => r.id);
  return { ready: itemIds.length > 0 && missing.length === 0 && waiting.length === 0, missing, waiting };
}
