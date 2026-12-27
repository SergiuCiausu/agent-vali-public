import type { Lang } from "../../i18n";

const at = (day: string) => new Date(`${day}T12:00:00Z`);
const locale = (lang: Lang) => (lang === "ro" ? "ro-RO" : "en-GB");

/** "marți, 22 decembrie 2026" / "Tuesday, 22 December 2026" */
export const longDay = (day: string, lang: Lang) =>
  new Intl.DateTimeFormat(locale(lang), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(at(day));

/** "19 dec." / "19 Dec" */
export const shortDay = (day: string, lang: Lang) => new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "short", timeZone: "UTC" }).format(at(day));

/** "mar." / "Tue" */
export const weekdayShort = (day: string, lang: Lang) => new Intl.DateTimeFormat(locale(lang), { weekday: "short", timeZone: "UTC" }).format(at(day));

export const dayNum = (day: string) => at(day).getUTCDate();
