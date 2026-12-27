import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  CONSUMER_PARAMS, asConsumerSees, findTemplateByRef, templateUseFor, toCliPreset, weeklyDiscoveryOpts, caenPrefixesFor, diffFilters, discoverMfpRun, fromIcpPreset, ignoredFields, matchMfpRow, normalizeFilters, parseFilters, toDiscoverMfpOpts,
} from "../../packages/prospect/core/filter_template";
import { autoDiscoveryOpts, type CaenConfig, type IcpPreset } from "../../packages/prospect/core/preset_expand";

const root = path.resolve(import.meta.dirname, "../..");
const caen = JSON.parse(readFileSync(path.join(root, "config/caen_factory_codes.json"), "utf8")) as CaenConfig;
const presetFiles = readdirSync(path.join(root, "config/icp_presets")).filter((f) => f.endsWith(".json"));

test("normalize: same meaning, same object", () => {
  assert.deepEqual(
    normalizeFilters({ counties: ["CT", "cl", "CT"], caenPrefixes: [" 10", "11"], excludeDissolved: false, stages: [] }),
    { counties: ["CL", "CT"], caenPrefixes: ["10", "11"] },
  );
});

test("diff: reordering is not a change, a new minimum is", () => {
  const base = { counties: ["CT", "CL"], employeesMin: 20 };
  assert.deepEqual(diffFilters(base, { counties: ["CL", "CT"], employeesMin: 20 }), { modified: false, changed: [] });
  assert.deepEqual(diffFilters(base, { counties: ["CL", "CT"], employeesMin: 25 }), { modified: true, changed: ["employeesMin"] });
  assert.deepEqual(diffFilters(base, { counties: ["CT"], employeesMin: 20, excludeDissolved: true }).changed, ["counties", "excludeDissolved"]);
});

test("diff only looks at the fields the place understands", () => {
  const r = diffFilters({ stages: ["qualified"] }, {}, ["counties", "employeesMin"]);
  assert.equal(r.modified, false);
  assert.deepEqual(ignoredFields({ stages: ["qualified"], counties: ["CT"] }, "discoverMfp"), ["stages"]);
});

test("parse rejects bad input with a readable reason", () => {
  for (const [input, bit] of [
    [{ caenPrefixes: ["105"] }, "2 sau 4 cifre"],
    [{ counties: ["XX"] }, "Județ necunoscut: XX"],
    [{ employeesMin: 500, employeesMax: 20 }, "Minimul de angajați"],
    [{ revenueRonMin: -1 }, "negativă"],
    [{ somethingElse: 1 }, ""],
  ] as const) {
    const r = parseFilters(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    if (!r.ok && bit) assert.match(r.error, new RegExp(bit));
  }
  assert.deepEqual(parseFilters({ counties: ["ct"], profitRonMax: 0 }), { ok: true, filters: { counties: ["CT"], profitRonMax: 0 } });
});

test("CAEN: groups and own codes merge, covered codes drop out", () => {
  assert.deepEqual(caenPrefixesFor({ caenGroups: ["food_production", "beverages"], caenPrefixes: ["1051", "2511"] }, caen), ["10", "11", "2511"]);
  assert.deepEqual(caenPrefixesFor({}, caen), []);
});

test("MFP row match, with counties not yet known treated apart", () => {
  const f = { employeesMin: 20, revenueRonMin: 1_000_000, counties: ["CT"] };
  const row = { caen: "1051", employees: 40, revenueRon: 2_000_000, profitRon: 10 };
  assert.equal(matchMfpRow(f, ["10"], { ...row, county: "CT" }), "yes");
  assert.equal(matchMfpRow(f, ["10"], { ...row, county: "CJ" }), "no");
  assert.equal(matchMfpRow(f, ["10"], row), "county_unknown");
  assert.equal(matchMfpRow(f, ["11"], { ...row, county: "CT" }), "no");
  assert.equal(matchMfpRow(f, ["10"], { ...row, employees: 5, county: "CT" }), "no");
  assert.equal(matchMfpRow({ profitRonMax: 0 }, [], { ...row, profitRon: -5 }), "yes");
});

test("each built-in preset gives the same discovery options as the weekly run does today", () => {
  assert.ok(presetFiles.length >= 4);
  for (const file of presetFiles) {
    const preset = JSON.parse(readFileSync(path.join(root, "config/icp_presets", file), "utf8")) as IcpPreset;
    const today = { ...autoDiscoveryOpts(preset, caen) };
    delete today.limit; // a budget, not a filter
    for (const k of Object.keys(today)) if (today[k] === false) delete today[k]; // not excluding = absent
    if (Array.isArray(today.caenPrefixes)) today.caenPrefixes = [...(today.caenPrefixes as string[])].sort();
    if (Array.isArray(today.counties)) today.counties = [...(today.counties as string[])].sort();
    const ours = toDiscoverMfpOpts(fromIcpPreset(preset), caen);
    if (Array.isArray(ours.counties)) ours.counties = [...(ours.counties as string[])].sort();
    assert.deepEqual(ours, today, file);
    assert.equal(parseFilters(fromIcpPreset(preset)).ok, true, `${file} seeds as a valid template`);
  }
});

test("a discovery run: form values in, options and the template's `*` out", () => {
  const tpl = { tid: "ft_1", name: "Alimentare", version: 3, filters: { caenGroups: ["food_production"], counties: ["CT"], employeesMin: 20 } };
  const same = discoverMfpRun({ caenGroups: ["food_production"], counties: "CT", employeesMin: "20", limit: 50 }, tpl, caen);
  assert.ok(same.ok);
  if (same.ok) {
    assert.deepEqual(same.use, { tid: "ft_1", name: "Alimentare", version: 3, modified: false, changed: [] });
    assert.deepEqual(same.opts.caenPrefixes, ["10"]);
    assert.equal(same.opts.limit, 50);
    assert.equal(same.opts.employeesMin, 20);
  }
  const edited = discoverMfpRun({ caenGroups: ["food_production"], counties: ["CT", "CL"], employeesMin: 25 }, tpl, caen);
  assert.ok(edited.ok && edited.use?.modified);
  if (edited.ok) assert.deepEqual(edited.use?.changed, ["counties", "employeesMin"]);
  const bad = discoverMfpRun({ employeesMin: 50, employeesMax: 10 }, null, caen);
  assert.equal(bad.ok, false);
  const none = discoverMfpRun({}, null, caen);
  assert.ok(none.ok && none.use === null && Array.isArray(none.opts.counties) && (none.opts.counties as string[]).length === 42);
});

test("weekly discovery: a template marked auto runs with its filters, 20 new companies, recorded unmodified", () => {
  const preset: IcpPreset = { caen_groups: ["food_production"], counties: null, employees_min: 20, revenue_min_eur: 100_000, max_results: 20 };
  const o = weeklyDiscoveryOpts({ tid: "seed:x", name: "X", version: 3, filters: fromIcpPreset(preset) }, caen);
  const { template, ...rest } = o;
  assert.deepEqual(rest, autoDiscoveryOpts(preset, caen), "same options the preset-based automation produced");
  assert.deepEqual(template, { tid: "seed:x", name: "X", version: 3, modified: false, changed: [] });
});

test("CLI --preset: finds a template by tid, preset file name or name, and maps every filter it can", () => {
  const all = [
    { tid: "seed:listafirme_default", name: "Listafirme implicit", archived: false, filters: {} },
    { tid: "ft_1", name: "Fabrici mari Iași", archived: false, filters: { caenGroups: ["food_production"], caenPrefixes: ["2511"], counties: ["IS"], employeesMin: 50, revenueRonMax: 9_000_000, profitRonMin: 1 } },
    { tid: "ft_2", name: "Vechi", archived: true, filters: {} },
  ];
  assert.equal(findTemplateByRef(all, "listafirme_default")?.tid, "seed:listafirme_default");
  assert.equal(findTemplateByRef(all, "fabrici MARI iasi")?.tid, "ft_1");
  assert.equal(findTemplateByRef(all, "ft_1")?.tid, "ft_1");
  assert.equal(findTemplateByRef(all, "Vechi"), null, "archived templates aren't used");
  assert.equal(findTemplateByRef(all, "food_production_only"), null, "falls back to the JSON file");
  const p = toCliPreset(all[1]!, caen);
  assert.ok(p.caen_prefixes.includes("2511") && p.caen_prefixes.includes("10"));
  assert.deepEqual([p.counties, p.employees_min, p.revenue_ron_max, p.profit_ron_min, p.max_results], [["IS"], 50, 9_000_000, 1, 20]);
});

test("bulk contacts: the template fills its own form fields; what it can't hold isn't a change", () => {
  const t = { counties: ["CT", "CL"], stages: ["discovered", "qualified"], employeesMin: 20, hasContacts: "no" as const, icpTiers: ["hot" as const, "cold" as const], caenGroups: ["food_production"] };
  const params = CONSUMER_PARAMS.contactsBulk.toParams(t);
  assert.deepEqual(params, { counties: ["CT", "CL"], stage: "any", minEmployees: 20, onlyWithoutContacts: true, includeCold: true });
  const ref = { tid: "ft_9", name: "Constanța", version: 2, filters: t };
  // The form sends counties joined ("CT, CL").
  const same = templateUseFor("contactsBulk", { ...params, counties: "CT, CL", limit: 25 }, ref);
  assert.ok(same.ok && same.use?.modified === false, JSON.stringify(same));
  const edited = templateUseFor("contactsBulk", { ...params, minEmployees: 50 }, ref);
  assert.ok(edited.ok && edited.use?.modified === true && edited.use.changed.join() === "employeesMin");
  assert.deepEqual(asConsumerSees({ employeesMin: 0 }, "contactsBulk"), {});
  // discover-mfp keeps its old mapping.
  assert.deepEqual(CONSUMER_PARAMS.discoverMfp.toParams({ employeesMin: 5 }).counties, []);
});
