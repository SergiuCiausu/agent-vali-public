/**
 * Delivery time as a supplier's site writes it → days. Pure.
 *
 * "Livrare în 2-3 zile lucrătoare", "termen de livrare: 5 zile", "livrare 24-48h",
 * "Lieferzeit 2–3 Werktage", "delivery in 1-2 weeks", "livrare în ~6 zile".
 * Always the upper bound (what the client can be promised), in calendar days:
 * working days × 7/5, rounded up. "în stoc" alone is no delivery time.
 */
import { fold } from "./html.ts";

export type LeadTime = { days: number; text: string };

/** Above this it's not a delivery time ("garanție 24 luni", a year in a date). */
const MAX_DAYS = 180;

const NUM = String.raw`(\d{1,3})(?:\s*(?:-|–|—|/|la|pana la|bis|to)\s*(\d{1,3}))?`;
// Word that says the number is a delivery time, close before it.
const CUE = String.raw`(?:livrare|livram|livrat|livreaza|expediere|expediem|expediat|termen(?:ul)? de livrare|termen|disponibil(?:a|e)? in|lieferzeit|lieferbar in|lieferung in|versand in|versandfertig in|delivery|dispatch(?:ed)?|ships?|shipping|lead time|available in)`;
const UNIT = String.raw`(zile lucratoare|zile|zi|ore|h\b|saptamani|saptamana|werktagen?|arbeitstagen?|tagen?|stunden|wochen?|woche|working days|business days|days?|hours?|weeks?)`;

const RE = new RegExp(String.raw`${CUE}[^0-9.;\n]{0,30}?~?\s*${NUM}\s*(?:de\s+)?${UNIT}`, "i");

function toDays(n: number, unit: string): number {
  const u = unit.toLowerCase();
  if (/^(ore|h|stunden|hours?)/.test(u)) return Math.max(1, Math.ceil(n / 24));
  if (/^(saptaman|woche|wochen|weeks?)/.test(u)) return n * 7;
  if (/lucratoare|werktag|arbeitstag|working|business/.test(u)) return Math.ceil((n * 7) / 5);
  return n;
}

/** The first delivery time written in the text, or null. */
export function parseLeadTime(text: string | null | undefined): LeadTime | null {
  if (!text) return null;
  const folded = fold(text).replace(/\s+/g, " ");
  const m = RE.exec(folded);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] != null ? Number(m[2]) : null;
  const n = b != null && b >= a ? b : a;
  const days = toDays(n, m[3]!);
  if (!(days >= 0) || days > MAX_DAYS) return null;
  // The phrase as the page wrote it, roughly: the matched span of the original text when it lines up.
  const span = text.replace(/\s+/g, " ").trim().slice(m.index, m.index + m[0].length).trim();
  return { days, text: fold(span) === m[0].trim() ? span : m[0].trim() };
}

/** schema.org QuantitativeValue / ShippingDeliveryTime → days (maxValue, unitCode DAY/HUR/WEE). */
export function leadFromQuantity(q: unknown): number | null {
  if (!q || typeof q !== "object") return null;
  const o = q as Record<string, unknown>;
  const n = Number(o.maxValue ?? o.value ?? o.minValue);
  if (!Number.isFinite(n) || n < 0) return null;
  const unit = String(o.unitCode ?? o.unitText ?? "DAY").toUpperCase();
  const days = unit.startsWith("HUR") || unit.startsWith("H") ? Math.ceil(n / 24) : unit.startsWith("WEE") || unit.startsWith("W") ? n * 7 : n;
  return days <= MAX_DAYS ? days : null;
}
