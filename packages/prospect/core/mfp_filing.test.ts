import { test } from "vitest";
import assert from "node:assert/strict";
import { mfpYearToStore } from "./mfp_filing";

const indicators = Array.from({ length: 20 }, (_, i) => i + 1);
const mfp = { fiscalYear: 2024, caen: "1061", indicators };
const years = [2025, 2024, 2023];

test("maps I1..I20 for a year not stored yet", () => {
  const row = mfpYearToStore(mfp, years, []);
  assert.equal(row?.year, 2024);
  assert.equal(row?.caen, "1061");
  assert.equal(row?.indicators.I1, 1);
  assert.equal(row?.indicators.I13, 13);
  assert.equal(row?.indicators.I20, 20);
});

test("fills a year ANAF returned empty", () => {
  assert.equal(mfpYearToStore(mfp, years, [{ year: 2024, empty: true }])?.year, 2024);
});

test("never replaces a stored filing", () => {
  assert.equal(mfpYearToStore(mfp, years, [{ year: 2024, empty: false }]), null);
});

test("ignores a year outside the requested span", () => {
  assert.equal(mfpYearToStore(mfp, [2025], []), null);
});

test("ignores rows without the full indicator list", () => {
  assert.equal(mfpYearToStore(null, years, []), null);
  assert.equal(mfpYearToStore({ ...mfp, indicators: null }, years, []), null);
  assert.equal(mfpYearToStore({ ...mfp, indicators: [1, 2, 3] }, years, []), null);
});
