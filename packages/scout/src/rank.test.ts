import { describe, expect, it } from "vitest";
import type { Find } from "./find.ts";
import type { MatchResult, Piece } from "./match.ts";
import { priceOffer, topOffers, type Scored } from "./rank.ts";

const yes: MatchResult = { verdict: "yes", score: 0.9, reasons: [], by: "rules" };

function find(o: Partial<Scored>): Scored {
  const base: Find = {
    url: "https://ex.ro/p", title: "X", sku: null, gtin: null, brand: null, price: 100, currency: "RON", vatIncluded: false, vatFrom: "data",
    availability: "in_stock", packQty: null, packUnit: null, extractedBy: "jsonld", strategy: "site_search", queryHits: 2,
    signals: { vat: null, priceOnRequest: false, loginForPrice: false }, error: null,
  };
  return { ...base, providerId: "p1", providerName: "Furnizor 1", match: yes, ...o };
}

const opts = { rates: { EUR: 5 }, vatPct: 21 };
const cable: Piece = { id: "1", description: "Cablu NYY-J 3x2,5", qty: 60, unit: "m" };

describe("priceOffer", () => {
  it("rolls: unit price per metre, whole rolls for the quantity", () => {
    const o = priceOffer(cable, find({ price: 400, packQty: 100, packUnit: "m" }), opts);
    expect(o).toMatchObject({ unitRonNet: 4, packs: 1, totalRonNet: 400, flags: [] });
    const o2 = priceOffer({ ...cable, qty: 120 }, find({ price: 220, packQty: 50, packUnit: "m" }), opts);
    expect(o2).toMatchObject({ unitRonNet: 4.4, packs: 3, totalRonNet: 660 });
  });
  it("VAT taken out, EUR converted", () => {
    expect(priceOffer({ ...cable, qty: 1, unit: "buc" }, find({ price: 121, vatIncluded: true }), opts).totalRonNet).toBe(100);
    expect(priceOffer({ ...cable, qty: 2, unit: "buc" }, find({ price: 10, currency: "EUR" }), opts).totalRonNet).toBe(100);
  });
  it("flags what was assumed or can't be compared", () => {
    expect(priceOffer(cable, find({ vatIncluded: null, vatFrom: null, currency: null, packQty: 100, packUnit: "m" }), opts).flags).toEqual(["monedă presupusă RON", "TVA necunoscut"]);
    const box = priceOffer(cable, find({ packQty: 10, packUnit: "buc" }), opts);
    expect(box.totalRonNet).toBeNull();
    expect(box.flags[0]).toContain("se vinde la 10 buc");
    expect(priceOffer(cable, find({ currency: "GBP" }), opts).flags).toEqual(["fără curs pentru GBP"]);
  });
});

describe("topOffers", () => {
  it("cheapest total first, one per supplier, sure matches before unsure, no 'no'", () => {
    const finds = [
      find({ providerId: "a", url: "a1", price: 400, packQty: 100, packUnit: "m" }), // 400 for 60 m
      find({ providerId: "a", url: "a2", price: 210, packQty: 50, packUnit: "m" }), //  420 (2 rolls)
      find({ providerId: "b", url: "b1", price: 380, packQty: 100, packUnit: "m" }), // 380
      find({ providerId: "c", url: "c1", price: 100, packQty: 100, packUnit: "m", match: { ...yes, verdict: "unsure" } }),
      find({ providerId: "d", url: "d1", price: 50, packQty: 100, packUnit: "m", match: { ...yes, verdict: "no" } }),
      find({ providerId: "e", url: "e1", price: 390, packQty: 100, packUnit: "m", match: { ...yes, verdict: "equivalent" } }),
    ];
    const { top, others } = topOffers(cable, finds, opts);
    expect(top.map((o) => o.find.url)).toEqual(["b1", "a1", "e1"]);
    expect(others.map((o) => o.find.url)).toEqual(["a2", "c1"]);
  });
  it("finds without a price are left out", () => {
    expect(topOffers(cable, [find({ price: null })], opts).top).toEqual([]);
  });
});
