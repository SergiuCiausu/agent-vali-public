import { describe, expect, it } from "vitest";
import { componentText } from "../../core/src/need_items";
import { cleanFinderInput, componentLine, estimateFinderCostUsd, itemQuery, MAX_MAX, SEARCHES_DEFAULT, slimFound, supplierRank } from "./discover_input.ts";
import type { FoundSupplier } from "./discover.ts";

describe("cleanFinderInput", () => {
  it("needs a query and defaults to Romania", () => {
    expect(cleanFinderInput({ query: " " })).toMatchObject({ ok: false });
    const r = cleanFinderInput({ query: "  pompă  submersibilă " });
    if (!r.ok) throw new Error(r.error);
    expect(r.value.product.query).toBe("pompă submersibilă");
    expect(r.value.countries.map((c) => c.code)).toEqual(["ro"]);
    expect(r.value.searches).toBe(SEARCHES_DEFAULT);
    expect(r.value.filters.max).toBe(15);
  });

  it("takes a scope or a country list, Romania first, and refuses unknown codes", () => {
    const eu = cleanFinderInput({ query: "x1", scope: "eu" });
    expect(eu.ok && eu.value.countries[0]!.code).toBe("ro");
    const list = cleanFinderInput({ query: "x1", countries: ["de", "RO"] });
    expect(list.ok && list.value.countries.map((c) => c.code)).toEqual(["ro", "de"]);
    expect(cleanFinderInput({ query: "x1", countries: ["de", "zz"] })).toEqual({ ok: false, error: "Țări necunoscute: zz." });
  });

  it("keeps only known filters, clamps numbers, and needs a brand for 'authorised'", () => {
    const r = cleanFinderInput({
      query: "contactor",
      searches: 99,
      filters: { types: ["distribuitor", "pirat"], hasEmail: true, b2b: "da", authorized: true, cities: "Cluj, , Bihor", max: 500, exclude: ["a.ro", "a.ro"] },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.value.searches).toBe(10);
    expect(r.value.filters).toEqual({ types: ["distribuitor"], hasEmail: true, cities: ["Cluj", "Bihor"], exclude: ["a.ro"], max: MAX_MAX });
    const withBrand = cleanFinderInput({ query: "contactor", brand: "Schneider", filters: { authorized: true } });
    expect(withBrand.ok && withBrand.value.filters).toMatchObject({ authorized: true });
  });

  it("the product's brand only guides the search; the site check needs filters.brand", () => {
    const hint = cleanFinderInput({ query: "cilindru pneumatic", brand: "Festo" });
    if (!hint.ok) throw new Error(hint.error);
    expect(hint.value.product.brand).toBe("Festo");
    expect(hint.value.filters.brand).toBeUndefined();
    const strict = cleanFinderInput({ query: "cilindru pneumatic", brand: "Festo", filters: { brand: "Festo" } });
    expect(strict.ok && strict.value.filters.brand).toBe("Festo");
  });
});

describe("finder helpers", () => {
  it("estimates like the CLI", () => {
    expect(estimateFinderCostUsd(1, 6)).toBeCloseTo(0.011);
    expect(estimateFinderCostUsd(8, 6, 2)).toBeCloseTo(0.176);
  });

  it("searches an equipment as the whole assembly", () => {
    expect(itemQuery({ description: "Cablu", brand: null, specs: "3x2,5" })).toEqual({ query: "Cablu", brand: null, specs: "3x2,5" });
    const q = itemQuery({
      description: "Stație de pompare",
      brand: "Flygt",
      specs: null,
      kind: "equipment",
      components: [{ description: "Pompă 3 kW", qty: 2, unit: "buc", specs: null }, { description: "Tablou", qty: null, unit: null, specs: null }],
    });
    expect(q).toEqual({ query: "Stație de pompare", brand: "Flygt", specs: "componență: 2 × Pompă 3 kW; Tablou" });
  });

  it("writes components exactly like core's componentText", () => {
    for (const c of [
      { description: "Pompă", qty: 2, unit: "buc", specs: "5 kW" },
      { description: "Cablu", qty: 2.5, unit: "m", specs: null },
      { description: "Tablou", qty: null, unit: null, specs: null },
    ]) expect(componentLine(c)).toBe(componentText(c));
  });

  it("stores a slim supplier and ranks checked ones first", () => {
    const s = {
      name: "Alfa", website: "https://alfa.ro/", host: "alfa.ro", country: "ro", type: "distribuitor", city: null, why: "vinde", brands: [], proofUrl: null,
      proofFromSearch: false, proofOk: null, proofKind: null, reachable: true, verified: false, emails: ["a@alfa.ro"], phones: [], companyId: null, b2b: null, b2bWord: "angro",
      shipsRo: null, price: null, priceHidden: null, stock: null, brandOnSite: null, cityOnSite: null, existing: null, filters: [], rejectedBy: [], notes: [], pagesRead: 3,
    } satisfies FoundSupplier;
    const slim = slimFound(s);
    expect(slim).not.toHaveProperty("pagesRead");
    expect(slim).not.toHaveProperty("b2bWord");
    expect(supplierRank({ ...slim, verified: true })).toBeGreaterThan(supplierRank(slim));
  });
});
