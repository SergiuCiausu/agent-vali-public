/**
 * Calendar days as "YYYY-MM-DD" strings, Monday first (from agent-vali's
 * src/core/calendar_layout.ts). String maths only, no time zones and no locale
 * formatting, so client components can use it too (`@agent-vali/core/days`).
 */

export const DAY_MS = 24 * 3600 * 1000;

const pad = (n: number) => String(n).padStart(2, "0");
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);

export function addDays(day: string, n: number): string {
  return new Date(noon(day) + n * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(day: string): number {
  return (new Date(noon(day)).getUTCDay() + 6) % 7;
}

export function mondayOf(day: string): string {
  return addDays(day, -weekdayOf(day));
}

export function startOfMonth(day: string): string {
  return `${day.slice(0, 8)}01`;
}

/** The first day of the month `n` months from `day`'s month. */
export function addMonths(day: string, n: number): string {
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)) - 1 + n;
  const year = y + Math.floor(m / 12), month = ((m % 12) + 12) % 12;
  return `${year}-${pad(month + 1)}-01`;
}

export const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);

/** A real calendar day in YYYY-MM-DD form (rejects 2026-02-30). */
export function isDay(s: string | null | undefined): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = noon(s);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/** "HH:MM", 00:00–23:59. */
export const isTime = (s: string | null | undefined): s is string =>
  typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** The 42 days (6 weeks, Monday first) that show the month of `day`. */
export function monthGrid(day: string): { monthStart: string; days: string[] } {
  const monthStart = startOfMonth(day);
  const first = mondayOf(monthStart);
  return { monthStart, days: Array.from({ length: 42 }, (_, i) => addDays(first, i)) };
}

/** Monday to Sunday of `day`'s week. */
export function weekDays(day: string): string[] {
  const first = mondayOf(day);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/** Whole days from `a` to `b` (negative when b is earlier). */
export function daysBetween(a: string, b: string): number {
  return Math.round((noon(b) - noon(a)) / DAY_MS);
}

/** Weekday headers, Monday first. Fixed words, not locale formatting. */
export const WEEKDAYS_SHORT = ["Lu", "Ma", "Mi", "Jo", "Vi", "Sâ", "Du"] as const;
