import { test } from "vitest";
import assert from "node:assert/strict";
import { bucharestLocalToIso, roCount, roNoun, roNumber } from "./ro_format";

test("numbers use dots for thousands and a comma for decimals", () => {
  assert.equal(roNumber(0), "0");
  assert.equal(roNumber(999), "999");
  assert.equal(roNumber(1234567), "1.234.567");
  assert.equal(roNumber(12.5), "12,5");
  assert.equal(roNumber(1234.5, 2), "1.234,50");
  assert.equal(roNumber(-1200), "−1.200");
});

test("counts take the singular, the plural, or 'de' from 20 up", () => {
  const leads = (n: number) => roCount(n, "lead", "leaduri");
  assert.equal(leads(0), "0 leaduri");
  assert.equal(leads(1), "1 lead");
  assert.equal(leads(2), "2 leaduri");
  assert.equal(leads(19), "19 leaduri");
  assert.equal(leads(20), "20 de leaduri");
  assert.equal(leads(100), "100 de leaduri");
  assert.equal(leads(101), "101 leaduri");
  assert.equal(leads(119), "119 leaduri");
  assert.equal(leads(120), "120 de leaduri");
  assert.equal(leads(1200), "1.200 de leaduri");
});

test("the noun can be used on its own", () => {
  assert.equal(roNoun(1, "zi", "zile"), "zi");
  assert.equal(roNoun(5, "zi", "zile"), "zile");
  assert.equal(roNoun(30, "zi", "zile"), "de zile");
});

// --- ui-ssot-plan.md, layer 2 -----------------------------------------------------
import { employeesText, eur, percent, placeText, roDate, roDateTime, roDuration, roRelative, roTime, ron, usd } from "./ro_format";

test("RON: full and compact, one minus sign", () => {
  assert.equal(ron(1_234_567), "1.234.567 RON");
  assert.equal(ron(1_234_567, { compact: true }), "1,2M RON");
  assert.equal(ron(12_345_678, { compact: true }), "12M RON");
  assert.equal(ron(450_000, { compact: true }), "450K RON");
  assert.equal(ron(999_600, { compact: true }), "1M RON");
  assert.equal(ron(1_000, { compact: true }), "1K RON");
  assert.equal(ron(1_234_000_000, { compact: true }), "1,2B RON");
  assert.equal(ron(12_400_000_000, { compact: true }), "12B RON");
  assert.equal(ron(999_600_000, { compact: true }), "1B RON");
  assert.equal(ron(800, { compact: true }), "800 RON");
  assert.equal(ron(-2_500_000, { compact: true }), "−2,5M RON");
  assert.equal(ron(-1200), "−1.200 RON");
  assert.equal(eur(1234.4), "1.234 €");
});

test("USD: comma decimals, symbol after, ~ only for estimates", () => {
  assert.equal(usd(0.06), "0,06 $");
  assert.equal(usd(12.4), "12,40 $");
  assert.equal(usd(0.0042), "0,0042 $");
  assert.equal(usd(0), "0 $");
  assert.equal(usd(0.06, { approx: true }), "~0,06 $");
  assert.equal(usd(0, { approx: true }), "0 $");
});

test("percent takes a ratio and drops trailing zeros", () => {
  assert.equal(percent(0.125), "12,5%");
  assert.equal(percent(0.12), "12%");
  assert.equal(percent(0.1234, { digits: 0 }), "12%");
  assert.equal(percent(1), "100%");
});

test("dates are Bucharest time, Romanian months", () => {
  const now = new Date("2026-11-14T10:00:00Z");
  assert.equal(roDate("2026-11-14T08:30:00Z"), "14 nov. 2026");
  assert.equal(roDate("2026-11-14T23:30:00Z"), "15 nov. 2026"); // already the 15th in Bucharest
  assert.equal(roDate("2026-11-04"), "4 nov. 2026");
  assert.equal(roDate("2026-03-04T10:00:00Z", { short: true, now }), "4 mar.");
  assert.equal(roDate("2025-03-04T10:00:00Z", { short: true, now }), "4 mar. 2025");
  assert.equal(roDate("2026-11-14T08:30:00Z", { long: true }), "14 noiembrie 2026");
  assert.equal(roTime("2026-11-14T08:05:00Z"), "10:05");
  assert.equal(roDateTime("2026-07-01T06:30:00Z"), "1 iul. 2026, 09:30"); // summer time
  assert.equal(roDate(null), "—");
  assert.equal(roDate("not a date"), "not a date");
  assert.equal(roRelative("2026-11-14T09:59:30Z", now.getTime()), "chiar acum");
  assert.equal(roRelative("2026-11-11T10:00:00Z", now.getTime()), "acum 3 zile");
  assert.equal(roRelative("2026-11-01T10:00:00Z", now.getTime()), "1 nov.");
});

test("durations, employees, places", () => {
  assert.equal(roDuration(45_000), "45 s");
  assert.equal(roDuration(80_000), "1 min 20 s");
  assert.equal(roDuration(2 * 3_600_000 + 5 * 60_000), "2 h 5 min");
  assert.equal(employeesText(1234), "1.234 ang.");
  assert.equal(employeesText(32, { long: true }), "32 de angajați");
  assert.equal(employeesText(0), null);
  assert.equal(employeesText(250_000), null);
  assert.equal(placeText({ city: "Cluj-Napoca", county: "CJ", country: "RO" }), "Cluj-Napoca, CJ");
  assert.equal(placeText({ county: "CJ" }), "CJ");
  assert.equal(placeText({}), null);
});

test("bucharestLocalToIso: a time without a zone is Bucharest time, in winter and summer", () => {
  assert.equal(bucharestLocalToIso("2026-11-19T10:00"), "2026-11-19T08:00:00.000Z");
  assert.equal(bucharestLocalToIso("2026-07-01T10:00"), "2026-07-01T07:00:00.000Z");
  assert.equal(bucharestLocalToIso("2026-11-19T10:00:00"), "2026-11-19T08:00:00.000Z");
  assert.equal(bucharestLocalToIso("2026-03-29T05:00"), "2026-03-29T02:00:00.000Z"); // after the spring change (03:00 → 04:00)
  assert.equal(bucharestLocalToIso("2026-10-25T02:30"), "2026-10-24T23:30:00.000Z"); // still summer time (UTC+3) before 04:00
});

test("bucharestLocalToIso: an explicit zone is kept; nonsense is null", () => {
  assert.equal(bucharestLocalToIso("2026-11-19T10:00:00Z"), "2026-11-19T10:00:00.000Z");
  assert.equal(bucharestLocalToIso("2026-11-19T10:00:00+02:00"), "2026-11-19T08:00:00.000Z");
  assert.equal(bucharestLocalToIso("mâine la 10"), null);
});
