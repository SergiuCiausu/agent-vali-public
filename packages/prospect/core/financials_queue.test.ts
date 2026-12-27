import { test } from "vitest";
import assert from "node:assert/strict";
import { needsFinancials, WORKER_BUDGET_MS, WORKER_LEASE_MS } from "./financials_queue";

test("a new lead with a CUI needs a fetch", () => {
  assert.equal(needsFinancials(null, "11223342"), true);
  assert.equal(needsFinancials(undefined, "RO11223342"), true);
});

test("a lead that gains or changes its CUI needs a fetch", () => {
  assert.equal(needsFinancials("", "11223342"), true);
  assert.equal(needsFinancials("11223342", "160796"), true);
});

test("an edit that keeps the CUI does not", () => {
  assert.equal(needsFinancials("11223342", "11223342"), false);
  assert.equal(needsFinancials("RO 011223342", "11223342"), false);
});

test("a lead without a CUI does not", () => {
  assert.equal(needsFinancials(null, null), false);
  assert.equal(needsFinancials("11223342", ""), false);
});

test("the lease outlasts Convex's 10-minute action limit and the budget fits inside it", () => {
  const actionLimit = 10 * 60 * 1000;
  assert.ok(WORKER_LEASE_MS > actionLimit);
  assert.ok(WORKER_BUDGET_MS < actionLimit);
});
