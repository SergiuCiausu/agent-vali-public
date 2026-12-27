import assert from "node:assert/strict";
import { test } from "vitest";
import { applyMfp, refreshedBusiness } from "./lead_refresh";

const lead = {
  name: { raw: "OLD SRL", normalized: "old" },
  city: "Constanta",
  sub_jurisdiction: "CT",
  caen: "1071",
  domain: { raw: "firma.ro", normalized: "firma.ro" },
  domain_source: "manual",
  employees_estimate: 40,
  employees_source: "anaf",
  employees_year: 2023,
  revenue_ron: 5_000_000,
  profit_ron: 200_000,
  national_ids: { cui: "123", j: "J13/1/2000" },
  source_ids: { termene: "termene:cui:123", csv: "csv:9" },
};
// What a refresh from ANAF sends: identity only, no figures.
const anaf = {
  name: { raw: "NEW SRL", normalized: "new" },
  city: "Mangalia",
  sub_jurisdiction: "",
  caen: null,
  employees_estimate: null,
  revenue_ron: null,
  profit_ron: null,
  national_ids: { cui: "123" },
  source_ids: { termene: "termene:cui:123" },
};

test("a refresh updates what the source has", () => {
  const r = refreshedBusiness(lead, anaf);
  assert.equal(r.name.raw, "NEW SRL");
  assert.equal(r.city, "Mangalia");
});

test("a refresh can't erase anything with an empty value", () => {
  const r = refreshedBusiness(lead, anaf) as Record<string, unknown>;
  assert.equal(r.sub_jurisdiction, "CT");
  assert.equal(r.caen, "1071");
  assert.equal(r.employees_estimate, 40);
  assert.equal(r.revenue_ron, 5_000_000);
  assert.equal(r.profit_ron, 200_000);
});

test("fields the source doesn't send stay on the lead", () => {
  const r = refreshedBusiness(lead, anaf) as Record<string, unknown>;
  assert.equal(r.employees_source, "anaf");
  assert.equal(r.employees_year, 2023);
  assert.equal(r.domain_source, "manual");
  assert.deepEqual(r.national_ids, { cui: "123", j: "J13/1/2000" });
  assert.deepEqual(r.source_ids, { termene: "termene:cui:123", csv: "csv:9" });
});

test("figures from `financials` outrank an MFP value; MFP only fills gaps", () => {
  const withMfp = { ...anaf, employees_estimate: 99 as number | null, revenue_ron: 1 as number | null, profit_ron: 2 as number | null };
  assert.equal(refreshedBusiness(lead, withMfp).employees_estimate, 40);
  const blank = { ...lead, employees_estimate: null, revenue_ron: null, profit_ron: null };
  assert.equal(refreshedBusiness(blank, withMfp).employees_estimate, 99);
  assert.equal(refreshedBusiness(blank, withMfp).revenue_ron, 1);
});

test("a new lead is written as it came", () => {
  assert.equal(refreshedBusiness(null, anaf), anaf);
});

test("applyMfp fills empty figures and never overwrites", () => {
  const c = { employees: null, revenue_ron: 10, revenue_eur: null, profit_ron: null, caen_primary: "" };
  const r = applyMfp(c, { caen: "1071", employees: 12, revenueRon: 500, profitRon: -5 });
  assert.deepEqual(r, { employees: 12, revenue_ron: 10, revenue_eur: 100, profit_ron: -5, caen_primary: "1071" });
  assert.equal(applyMfp(c, undefined), c);
});
