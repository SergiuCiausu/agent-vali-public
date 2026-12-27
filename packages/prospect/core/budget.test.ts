import { test } from "vitest";
import assert from "node:assert/strict";
import { capCrossed, type Budgets } from "./budget";

const B: Budgets = { claude_usd: 5, serper_usd: 2, listafirme_credits: 100, total_usd: 6 };
const Z = { claude: 0, serper: 0, listafirme: 0 };

test("capCrossed: only the spend that takes it from under to at-or-over", () => {
  assert.equal(capCrossed({ ...Z, claude: 4 }, "claude", 0.5, B), null);
  assert.deepEqual(capCrossed({ ...Z, claude: 4.9 }, "claude", 0.2, B), { cap: "claude", spent: 5.1000000000000005, limit: 5 });
  assert.equal(capCrossed({ ...Z, claude: 5.1 }, "claude", 0.2, B), null, "already over: once a day");
  assert.deepEqual(capCrossed({ ...Z, listafirme: 99 }, "listafirme", 1, B), { cap: "listafirme", spent: 100, limit: 100 });
});

test("capCrossed: the total when the provider's own cap isn't reached", () => {
  assert.deepEqual(capCrossed({ ...Z, claude: 4.5, serper: 1.4 }, "serper", 0.2, B)?.cap, "total");
  assert.equal(capCrossed({ ...Z, claude: 4.5, listafirme: 0 }, "listafirme", 10, { ...B, total_usd: 4 }), null, "credits don't count to the dollar total");
});

test("capCrossed: a cap of 0 is never reached by spending", () => {
  assert.equal(capCrossed(Z, "claude", 1, { ...B, claude_usd: 0, total_usd: 0 }), null);
});
