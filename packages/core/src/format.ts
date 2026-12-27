// The Number-Is-Already-A-String rule (agent-vali ui): money, dates and any
// locale-sensitive figure are formatted once, on a server: Convex queries and
// Next server components (via apps/web/src/lib/format.ts, which is
// server-only). Never import this from a client component.

const LOCALE = "ro-RO";
const TIME_ZONE = "Europe/Bucharest";

const moneyFormatters = new Map<string, Intl.NumberFormat>();

/** An amount in currency units (the CRM stores decimals, e.g. 4200.5), not in bani. */
export function formatMoney(amount: number, currency = "RON"): string {
  let f = moneyFormatters.get(currency);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    moneyFormatters.set(currency, f);
  }
  return f.format(amount);
}

const dateFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
const longDateFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const integerFmt = new Intl.NumberFormat(LOCALE);

const toDate = (d: string | number | Date) => (d instanceof Date ? d : new Date(d));

/** "20 nov. 2026" */
export const formatDate = (d: string | number | Date) => dateFmt.format(toDate(d));
/** "joi, 20 noiembrie 2026" */
export const formatLongDate = (d: string | number | Date) => longDateFmt.format(toDate(d));
/** "20 nov. 2026, 14:05" */
export const formatDateTime = (d: string | number | Date) => dateTimeFmt.format(toDate(d));
export const formatInteger = (n: number) => integerFmt.format(n);

/** Figures the app computed rather than read from a document are labelled. */
export const formatEstimate = (formatted: string) => `~${formatted} (estimat)`;

const dayPartsFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The Bucharest calendar day ("YYYY-MM-DD") of a moment. */
export function bucharestDay(at: number | Date = Date.now()): string {
  return dayPartsFmt.format(typeof at === "number" ? new Date(at) : at);
}

// Calendar days are "YYYY-MM-DD"; noon UTC is the same day in Bucharest.
const atNoon = (day: string) => new Date(`${day}T12:00:00Z`);
const dayShortFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short" });
const dayLongFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, weekday: "long", day: "numeric", month: "long" });
const weekdayFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, weekday: "short" });
const monthTitleFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, month: "long", year: "numeric" });

/** "340 KB", "1,2 MB"; null when the size isn't known. */
export function formatFileSize(bytes: number): string | null {
  if (!(bytes > 0)) return null;
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "lun., 23 nov." */
export const formatDayShort = (day: string) => dayShortFmt.format(atNoon(day));
/** "luni, 23 noiembrie" */
export const formatDayLong = (day: string) => dayLongFmt.format(atNoon(day));
/** "lun." */
export const formatWeekday = (day: string) => weekdayFmt.format(atNoon(day));
/** "noiembrie 2026" */
export const formatMonthTitle = (day: string) => monthTitleFmt.format(atNoon(day));

const offsetFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Minutes Bucharest is ahead of UTC at `at` (120 in winter, 180 in summer). */
export function bucharestOffsetMin(at: number = Date.now()): number {
  const p: Record<string, number> = {};
  for (const part of offsetFmt.formatToParts(new Date(at))) p[part.type] = Number(part.value);
  const local = Date.UTC(p.year ?? 1970, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0);
  return Math.round((local - Math.floor(at / 60000) * 60000) / 60000);
}
