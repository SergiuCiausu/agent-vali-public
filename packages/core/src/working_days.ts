/**
 * Working days (D8): Monday–Friday, Romanian public holidays skipped.
 * Holidays per Codul muncii art. 139, including Bobotează and Sf. Ioan
 * (6 and 7 January, since 2024) and the Orthodox Easter and Rusalii days.
 */
import { addDays, weekdayOf } from "./days";

const pad = (n: number) => String(n).padStart(2, "0");

/** Orthodox Easter Sunday (Gregorian date), Meeus' Julian algorithm + 13 days; valid 1900–2099. */
export function orthodoxEaster(year: number): string {
  const a = year % 4, b = year % 7, c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  const julian = `${year}-${pad(month)}-${pad(day)}`;
  return addDays(julian, 13);
}

const FIXED = [
  ["01-01", "Anul Nou"],
  ["01-02", "Anul Nou"],
  ["01-06", "Bobotează"],
  ["01-07", "Sf. Ioan Botezătorul"],
  ["01-24", "Unirea Principatelor Române"],
  ["05-01", "Ziua Muncii"],
  ["06-01", "Ziua Copilului"],
  ["08-15", "Adormirea Maicii Domnului"],
  ["11-30", "Sf. Andrei"],
  ["12-01", "Ziua Națională"],
  ["12-25", "Crăciunul"],
  ["12-26", "Crăciunul"],
] as const;

const cache = new Map<number, Map<string, string>>();

/** Every public holiday in `year`: day → name. */
export function romanianHolidays(year: number): Map<string, string> {
  const hit = cache.get(year);
  if (hit) return hit;
  const out = new Map<string, string>();
  for (const [md, name] of FIXED) {
    // 6–7 January became holidays in 2024.
    if ((md === "01-06" || md === "01-07") && year < 2024) continue;
    out.set(`${year}-${md}`, name);
  }
  const easter = orthodoxEaster(year);
  const moving: Array<[number, string]> = [[-2, "Vinerea Mare"], [0, "Paștele"], [1, "Paștele"], [49, "Rusaliile"], [50, "Rusaliile"]];
  for (const [offset, name] of moving) {
    const day = addDays(easter, offset);
    if (!out.has(day)) out.set(day, name);
  }
  cache.set(year, out);
  return out;
}

export function holidayName(day: string): string | null {
  return romanianHolidays(Number(day.slice(0, 4))).get(day) ?? null;
}

export function isWorkingDay(day: string): boolean {
  return weekdayOf(day) < 5 && holidayName(day) === null;
}

/**
 * `n` working days after `day` (n ≥ 0). With n = 0, `day` itself if it is a
 * working day, otherwise the next one.
 */
export function addWorkingDays(day: string, n: number): string {
  if (n < 0) throw new Error("addWorkingDays: n must be ≥ 0");
  let d = day;
  while (!isWorkingDay(d)) d = addDays(d, 1);
  for (let left = n; left > 0; ) {
    d = addDays(d, 1);
    if (isWorkingDay(d)) left--;
  }
  return d;
}

/** Working days strictly after `from` up to and including `to`. 0 when `to` ≤ `from`. */
export function workingDaysBetween(from: string, to: string): number {
  let count = 0;
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) if (isWorkingDay(d)) count++;
  return count;
}
