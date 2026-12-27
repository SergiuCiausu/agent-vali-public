import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { companyStatus, financialSignals, legalFormFrom, rejectReasons, scoreLead, tierFor, titleSeniority, vatFlags, type Qualification } from "../../packages/prospect/core/icp_score";
import type { BusinessPayload } from "../../packages/prospect/core/schemas";

const cfg = JSON.parse(readFileSync(new URL("../../config/qualification.json", import.meta.url), "utf8")) as Qualification;

const biz = (o: Partial<BusinessPayload>): BusinessPayload => ({
  name: { raw: "Alfa Prod SRL", normalized: "alfa prod" }, country: "RO", sub_jurisdiction: "CT", legal_suffix: "SRL",
  domain: null, industry: "Food production", employees_estimate: 80, employees_range: null,
  national_ids: { cui: "123" }, canonical_key: null, source_ids: {}, ...o,
});

test("base rules: industry, size, location", () => {
  const r = scoreLead(biz({}), cfg);
  assert.deepEqual(r.reasons.sort(), ["industry_match", "location_match", "size_in_range"].sort());
  assert.equal(r.score, cfg.scoring.industry_match + cfg.scoring.size_in_range + cfg.scoring.location_match);
});

test("discovery signals add points once each", () => {
  const plain = scoreLead(biz({}), cfg).score;
  const r = scoreLead(biz({}), cfg, { facts: ["hiring_for_maintenance", "hiring_for_production", "verified_role_inbox:general", "verified_role_inbox:maintenance"] });
  assert.equal(r.score, plain + (cfg.scoring.hiring_signal ?? 10) + (cfg.scoring.verified_role_inbox ?? 3));
  assert.ok(r.reasons.includes("hiring_for_maintenance") && r.reasons.includes("verified_role_inbox"));
});

test("hiring for other departments is not a buying signal", () => {
  const plain = scoreLead(biz({}), cfg).score;
  assert.equal(scoreLead(biz({}), cfg, { facts: ["hiring_for_commercial_finance_hr"] }).score, plain);
});

// --- Batch 1 (pipeline-50-plan.md) ------------------------------------------------

const factory = (o: Partial<BusinessPayload> = {}) => biz({ industry: null, caen: "2511", legal_suffix: "SRL", revenue_ron: 8_000_000, ...o });
const flat = { turnover_growth_pct: 0, net_result_positive: true, fixed_assets_growth_pct: 0, turnover_ron: 8e6 };

test("#1 industry comes from the CAEN division when the industry text is empty", () => {
  assert.ok(scoreLead(factory(), cfg).reasons.includes("industry_match"));
  assert.ok(!scoreLead(factory({ caen: "4711" }), cfg).reasons.includes("industry_match"));
  // 111 is 0111 (agriculture), not division 11.
  assert.ok(!scoreLead(factory({ caen: "111" }), cfg).reasons.includes("industry_match"));
});

test("#1 contacts award title, seniority and department once each", () => {
  const plain = scoreLead(factory(), cfg).score;
  const r = scoreLead(factory(), cfg, null, { contacts: [
    { kind: "person", role_group: "maintenance", title: "Șef mentenanță" },
    { kind: "person", role_group: "production", title: "Director producție" },
  ] });
  assert.equal(r.score, plain + cfg.scoring.title_match + cfg.scoring.seniority_match + cfg.scoring.department_match);
  assert.equal(r.points.title_match, cfg.scoring.title_match);
});

test("#1 role inboxes and the company line are not people", () => {
  const plain = scoreLead(factory(), cfg).score;
  const r = scoreLead(factory(), cfg, null, { contacts: [
    { kind: "role_inbox", role_group: "maintenance" },
    { kind: "company_line", role_group: null },
  ] });
  assert.equal(r.score, plain);
});

test("#1 a listafirme administrator counts as a decider but not the right role", () => {
  const r = scoreLead(factory(), cfg, null, { contacts: [{ kind: "person", seniority: "owner", role_group: null }] });
  assert.ok(r.reasons.includes("seniority_match"));
  assert.ok(!r.reasons.includes("title_match"));
});

test("#1 tiers: a company that fits is warm, the right person makes it hot", () => {
  assert.equal(scoreLead(factory(), cfg, null, { financials: flat }).tier, "warm");
  const withPerson = scoreLead(factory(), cfg, null, {
    contacts: [{ kind: "person", role_group: "maintenance", title: "Manager mentenanță" }],
    financials: flat,
  });
  assert.equal(withPerson.tier, "hot");
  assert.equal(scoreLead(factory({ caen: "4711", employees_estimate: 5000 }), cfg).tier, "nurture");
  assert.equal(tierFor(cfg.tiers.hot, cfg), "hot");
  assert.equal(tierFor(cfg.tiers.warm - 1, cfg), "cold");
});

test("titleSeniority reads Romanian and English titles", () => {
  assert.equal(titleSeniority("Director General"), "director");
  assert.equal(titleSeniority("Sef sectie productie"), "manager");
  assert.equal(titleSeniority("Șef mentenanță"), "manager");
  assert.equal(titleSeniority("Administrator"), "owner");
  assert.equal(titleSeniority("Operator CNC"), null);
  assert.equal(titleSeniority(null), null);
});

test("#2 every reject rule names its reason", () => {
  const cases: Array<[string, Partial<BusinessPayload>, Parameters<typeof scoreLead>[3]]> = [
    ["reject:anaf_inactive", {}, { status: { inactive: true } }],
    ["reject:employees_below", { employees_estimate: 4 }, {}],
    ["reject:revenue_below", { revenue_ron: 200_000 }, {}],
    ["reject:legal_form", { legal_suffix: "PFA" }, {}],
  ];
  for (const [reason, over, extra] of cases) {
    const r = scoreLead(factory(over), cfg, null, extra);
    assert.equal(r.rejected, true, reason);
    assert.deepEqual(r.reasons, [reason]);
    assert.equal(r.score, 0);
  }
});

test("#2 unknown values never reject", () => {
  const r = scoreLead(factory({ employees_estimate: null, revenue_ron: null, legal_suffix: null }), cfg, null, { status: { inactive: null } });
  assert.equal(r.rejected, false);
});

test("#2 the newest filed turnover beats the lead's figure for the revenue floor", () => {
  const fin = { turnover_growth_pct: null, net_result_positive: null, fixed_assets_growth_pct: null, turnover_ron: 300_000 };
  assert.deepEqual(rejectReasons(factory({ revenue_ron: 9_000_000 }), cfg, { financials: fin }), ["reject:revenue_below"]);
});

test("#2 VAT cancelled only rejects when the rule is on", () => {
  assert.deepEqual(rejectReasons(factory(), cfg, { status: { vat_cancelled: true } }), []);
  const on = { ...cfg, reject_if: { ...cfg.reject_if, vat_cancelled: true } };
  assert.deepEqual(rejectReasons(factory(), on, { status: { vat_cancelled: true } }), ["reject:vat_cancelled"]);
});

const yr = (year: number, I13: number, net: number, I1: number) => ({ year, template: "standard", empty: false, indicators: { I13, I18: Math.max(net, 0), I19: Math.max(-net, 0), I1 } });

test("#3 financial signals from filed years", () => {
  const s = financialSignals([yr(2020, 10e6, 1e5, 2e6), yr(2021, 11e6, 2e5, 2e6), yr(2022, 12e6, -1e5, 2.1e6), yr(2023, 13e6, 3e5, 3e6)]);
  assert.deepEqual(s, { turnover_growth_pct: 30, net_result_positive: true, fixed_assets_growth_pct: 50, turnover_ron: 13e6 });
  const r = scoreLead(factory(), cfg, null, { financials: s });
  assert.ok(["revenue_growth", "profitable", "investing"].every(k => r.reasons.includes(k)));
});

test("#3 a newer MFP row wins the latest figures; empty and other-template years are ignored", () => {
  const s = financialSignals(
    [yr(2021, 10e6, 1e5, 1e6), { ...yr(2022, 99e6, 9e6, 9e6), empty: true }, { ...yr(2022, 99e6, 9e6, 9e6), template: "other" }],
    { fiscalYear: 2023, revenueRon: 7e6, profitRon: -5e4 },
  );
  assert.deepEqual(s, { turnover_growth_pct: null, net_result_positive: false, fixed_assets_growth_pct: null, turnover_ron: 7e6 });
  assert.equal(financialSignals([], null), null);
});

test("#5 never VAT-registered is not cancelled", () => {
  assert.deepEqual(vatFlags({ inregistrare_scop_Tva: { scpTVA: false, perioade_TVA: [] } }), { vat_registered: false, vat_cancelled: false });
  assert.deepEqual(vatFlags({ inregistrare_scop_Tva: { scpTVA: false, perioade_TVA: [{ data_sfarsit_ScpTVA: "2022-01-31" }] } }), { vat_registered: false, vat_cancelled: true });
  assert.deepEqual(vatFlags({ inregistrare_scop_Tva: { scpTVA: true, perioade_TVA: [{ data_sfarsit_ScpTVA: "2019-01-01" }] } }), { vat_registered: true, vat_cancelled: false });
});

test("#5 rows saved before the split still read", () => {
  assert.deepEqual(vatFlags(null, "active"), { vat_registered: true, vat_cancelled: false });
  assert.deepEqual(vatFlags(null, "suspended"), { vat_registered: false, vat_cancelled: null });
  assert.deepEqual(vatFlags(null, "not_registered"), { vat_registered: false, vat_cancelled: false });
  assert.deepEqual(companyStatus(null, { vat_status: "cancelled", dissolved: true }), { inactive: true, vat_registered: false, vat_cancelled: null });
});

test("#6 legal form: ANAF forma_juridica first, the name second, null instead of SRL", () => {
  assert.equal(legalFormFrom("SOCIETATE COMERCIALĂ CU RĂSPUNDERE LIMITATĂ", "ALFA SA"), "SRL");
  assert.equal(legalFormFrom("SOCIETATE ÎN COMANDITĂ PE ACȚIUNI", null), "SCA");
  assert.equal(legalFormFrom("SOCIETATE PE ACȚIUNI", null), "SA");
  assert.equal(legalFormFrom("REGIE AUTONOMĂ", null), "RA");
  assert.equal(legalFormFrom(null, "ALFA PROD S.R.L."), "SRL");
  assert.equal(legalFormFrom("", "BETA METAL SA"), "SA");
  assert.equal(legalFormFrom(null, "POPESCU ION PFA"), "PFA");
  assert.equal(legalFormFrom(null, "COOPERATIVA MEȘTEȘUGĂREASCĂ"), null);
  assert.equal(legalFormFrom(null, "SALAMANDRA"), null);
});

test("#7 points add up to the score", () => {
  const r = scoreLead(factory(), cfg, { facts: ["hiring_for_maintenance", "verified_role_inbox:general"] }, {
    contacts: [{ kind: "person", role_group: "maintenance", title: "Director tehnic" }],
  });
  assert.equal(Object.values(r.points).reduce((a, b) => a + b, 0), r.score);
});
