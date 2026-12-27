/**
 * Romanian numbers and plurals, usable in the UI and in every Convex runtime
 * (so no dependence on which locales the runtime ships). Pure.
 */

/** 1.234.567,5: dots between thousands, a comma for decimals. */
export function roNumber(n: number, decimals?: number): string {
  const fixed = decimals === undefined ? String(Math.abs(n)) : Math.abs(n).toFixed(decimals);
  const [whole = "0", fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ".");
  return `${n < 0 ? "−" : ""}${grouped}${fraction ? `,${fraction}` : ""}`;
}

/** Romanian puts "de" between the number and the noun from 20 up: 19 leaduri, 20 de leaduri, 101 leaduri. */
export function needsDe(n: number): boolean {
  const lastTwo = Math.abs(n) % 100;
  return n !== 0 && (lastTwo === 0 || lastTwo >= 20);
}

/** The noun that follows a number: "lead", "leaduri" or "de leaduri". */
export function roNoun(n: number, singular: string, plural: string): string {
  if (n === 1) return singular;
  return needsDe(n) ? `de ${plural}` : plural;
}

/** "1 lead", "3 leaduri", "1.200 de leaduri". */
export function roCount(n: number, singular: string, plural: string): string {
  return `${roNumber(n)} ${roNoun(n, singular, plural)}`;
}

// --- one formatter per kind of value (ui-ssot-plan.md, layer 2) -------------------
// Every page writes money, costs, percentages, dates and counts through these.

const MINUS = "−";

/**
 * RON. Full: "1.234.567 RON". Compact (lists, rows, chips): "1,2B RON",
 * "1,2M RON", "12M RON", "450K RON", "800 RON". The minus is "−" (U+2212).
 */
export function ron(n: number, opts: { compact?: boolean } = {}): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? MINUS : "";
  if (opts.compact) {
    if (Math.round(abs / 1_000_000) >= 1_000) return `${sign}${roNumber(Number((abs / 1_000_000_000).toFixed(abs >= 9_950_000_000 ? 0 : 1)))}B RON`;
    const thousands = Math.round(abs / 1_000);
    if (thousands >= 1_000) return `${sign}${roNumber(Number((abs / 1_000_000).toFixed(abs >= 9_950_000 ? 0 : 1)))}M RON`;
    if (abs >= 1_000) return `${sign}${roNumber(thousands)}K RON`;
  }
  return `${sign}${roNumber(Math.round(abs))} RON`;
}

/** "1.234 €". */
export function eur(n: number): string {
  return `${n < 0 ? MINUS : ""}${roNumber(Math.round(Math.abs(n)))} €`;
}

/**
 * US dollars, for what Claude and search cost (D4): "0,06 $", "12,40 $", "0,0042 $"
 * under one cent, "0 $". `approx` marks an estimate made before a run: "~0,06 $".
 */
export function usd(n: number, opts: { approx?: boolean } = {}): string {
  const abs = Math.abs(n);
  const body = abs === 0 ? "0" : roNumber(Number(abs.toFixed(abs < 0.01 ? 4 : 2)), abs < 0.01 ? undefined : 2);
  return `${opts.approx && abs > 0 ? "~" : ""}${n < 0 ? MINUS : ""}${body} $`;
}

/** A ratio (0–1) as a percentage: "12,5%", "12%" with digits 0. Trailing zeros are dropped ("12%", not "12,0%"). */
export function percent(ratio: number, opts: { digits?: number } = {}): string {
  const v = Number((ratio * 100).toFixed(opts.digits ?? 1));
  return `${roNumber(v)}%`;
}

// Dates: always Bucharest time, so the server, the browser and Convex print the same thing.
const RO_MONTHS = ["ian.", "feb.", "mar.", "apr.", "mai", "iun.", "iul.", "aug.", "sept.", "oct.", "nov.", "dec."];
const RO_MONTHS_LONG = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
// Built on first use, so importing this file never depends on the runtime's time zone data.
let bucharestParts: Intl.DateTimeFormat | null = null;

type DateInput = string | number | Date | null | undefined;

function toDate(v: DateInput): Date | null {
  if (v == null || v === "") return null;
  const d = v instanceof Date ? v : new Date(typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The calendar parts of a moment in Bucharest. */
export function bucharestOf(d: Date): { year: number; month: number; day: number; hour: string; minute: string } {
  bucharestParts ??= new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Bucharest", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(bucharestParts.formatToParts(d).map((x) => [x.type, x.value]));
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: p.hour ?? "00", minute: p.minute ?? "00" };
}

/**
 * A date-time to UTC ISO. With a zone ("Z", "+02:00") it is taken as written; without one
 * ("2026-11-19T10:00") it is Bucharest wall-clock time, never the server's own zone (the
 * assistant writes times as the user says them, and Netlify runs in UTC). Null if invalid.
 */
export function bucharestLocalToIso(s: string): string | null {
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s.trim())) {
    const t = Date.parse(s);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, sec] = m.slice(1).map((x) => Number(x ?? 0));
  const wall = Date.UTC(y!, mo! - 1, d!, h!, mi!, sec ?? 0);
  // Bucharest's offset at that moment, found from the wall time itself (and once more near DST changes).
  const offsetAt = (t: number) => {
    const b = bucharestOf(new Date(t));
    return Date.UTC(b.year, b.month - 1, b.day, Number(b.hour), Number(b.minute)) - Math.floor(t / 60_000) * 60_000;
  };
  let utc = wall - offsetAt(wall);
  utc = wall - offsetAt(utc);
  return Number.isNaN(utc) ? null : new Date(utc).toISOString();
}

/**
 * "14 nov. 2026". `short` drops the year when it's this year ("14 nov."), for
 * dense lists; `long` writes the month out ("14 noiembrie 2026"). "—" when missing.
 */
export function roDate(v: DateInput, opts: { short?: boolean; long?: boolean; now?: Date } = {}): string {
  const d = toDate(v);
  if (!d) return typeof v === "string" && v ? v : "—";
  const p = bucharestOf(d);
  const month = (opts.long ? RO_MONTHS_LONG : RO_MONTHS)[p.month - 1];
  const sameYear = opts.short && p.year === bucharestOf(opts.now ?? new Date()).year;
  return `${p.day} ${month}${sameYear ? "" : ` ${p.year}`}`;
}

/**
 * Labels for a calendar day ("2026-11-17", no time zone), for the calendar views:
 * `long` "marți, 17 noiembrie", `short` "mar., 17 nov.", `weekday` "mar.", `month` "noiembrie 2026".
 */
const DAY_FORMATS = {
  long: new Intl.DateTimeFormat("ro-RO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }),
  short: new Intl.DateTimeFormat("ro-RO", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
  weekday: new Intl.DateTimeFormat("ro-RO", { timeZone: "UTC", weekday: "short" }),
  month: new Intl.DateTimeFormat("ro-RO", { timeZone: "UTC", month: "long", year: "numeric" }),
};
export function roDayLabel(day: string, style: keyof typeof DAY_FORMATS): string {
  return DAY_FORMATS[style].format(new Date(`${day}T12:00:00Z`));
}

/** "09:30". */
export function roTime(v: DateInput): string {
  const d = toDate(v);
  if (!d) return "—";
  const p = bucharestOf(d);
  return `${p.hour}:${p.minute}`;
}

/** "14 nov. 2026, 09:30"; `short` as for roDate. */
export function roDateTime(v: DateInput, opts: { short?: boolean; now?: Date } = {}): string {
  const d = toDate(v);
  if (!d) return typeof v === "string" && v ? v : "—";
  return `${roDate(d, opts)}, ${roTime(d)}`;
}

/** "chiar acum", "acum 5 min", "acum 3 ore", "peste 2 zile"; the date after a week. */
export function roRelative(v: DateInput, now: number = Date.now()): string {
  const d = toDate(v);
  if (!d) return "—";
  const diff = now - d.getTime();
  const abs = Math.abs(diff);
  const minute = 60_000, hour = 3_600_000, day = 86_400_000;
  const prefix = diff >= 0 ? "acum" : "peste";
  if (abs < minute) return "chiar acum";
  if (abs < hour) return `${prefix} ${Math.round(abs / minute)} min`;
  if (abs < day) return `${prefix} ${roCount(Math.round(abs / hour), "oră", "ore")}`;
  if (abs < day * 7) return `${prefix} ${roCount(Math.round(abs / day), "zi", "zile")}`;
  return roDate(d, { short: true, now: new Date(now) });
}

/** "45 s", "1 min 20 s", "2 h 5 min". */
export function roDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** An employee count no real company has (an old MFP parse bug) or none at all is not shown. */
export const plausibleEmployees = (n: number | null | undefined): n is number => n != null && n > 0 && n <= 100_000;

/** "1.234 ang." in rows; "1.234 de angajați" with `long`. Null when there's nothing believable to show. */
export function employeesText(n: number | null | undefined, opts: { long?: boolean } = {}): string | null {
  if (!plausibleEmployees(n)) return null;
  return opts.long ? roCount(n, "angajat", "angajați") : `${roNumber(n)} ang.`;
}

/** "Cluj-Napoca, CJ"; the country only when it isn't Romania. Null when nothing is known. */
export function placeText(p: { city?: string | null; county?: string | null; country?: string | null }): string | null {
  const parts = [p.city, p.county, p.country && p.country !== "RO" ? p.country : null].filter((x): x is string => !!x && x.trim() !== "");
  return parts.length ? parts.join(", ") : null;
}
