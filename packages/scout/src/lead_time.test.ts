import { describe, expect, it } from "vitest";
import { leadFromQuantity, parseLeadTime } from "./lead_time.ts";
import { extractProduct, pageLeadTime } from "./extract.ts";

describe("parseLeadTime", () => {
  it.each([
    ["Livrare în 2-3 zile lucrătoare", 5],
    ["Termen de livrare: 5 zile", 5],
    ["livrare 24-48h", 2],
    ["Produs disponibil. Livrare in 48 de ore", 2],
    ["Stoc furnizor - livrare in 7-10 zile", 10],
    ["livrare în ~6 zile", 6],
    ["Lieferzeit 2–3 Werktage", 5],
    ["Delivery in 1-2 weeks", 14],
  ])("%s → %i days (upper bound, calendar days)", (text, days) => {
    expect(parseLeadTime(text)?.days).toBe(days);
  });

  it.each(["în stoc", "Garanție 24 luni", "Preț 12,50 lei, livrare gratuită peste 300 lei", "", null])("%s → no delivery time", (text) => {
    expect(parseLeadTime(text)).toBeNull();
  });

  it("keeps the site's own words", () => {
    expect(parseLeadTime("Stoc furnizor - livrare in 7-10 zile")?.text).toBe("livrare in 7-10 zile");
  });
});

describe("delivery time in structured data and page text", () => {
  it("reads schema.org deliveryLeadTime and shippingDetails", () => {
    expect(leadFromQuantity({ "@type": "QuantitativeValue", minValue: 1, maxValue: 3, unitCode: "DAY" })).toBe(3);
    expect(leadFromQuantity({ maxValue: 48, unitCode: "HUR" })).toBe(2);
    const html = (offer: object) =>
      `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Furtun", offers: { "@type": "Offer", price: "10", priceCurrency: "RON", ...offer } })}</script>`;
    expect(extractProduct(html({ deliveryLeadTime: { maxValue: 4, unitCode: "DAY" } }))?.leadTimeDays).toBe(4);
    expect(
      extractProduct(html({ shippingDetails: { deliveryTime: { handlingTime: { maxValue: 1, unitCode: "DAY" }, transitTime: { maxValue: 2, unitCode: "DAY" } } } }))?.leadTimeDays,
    ).toBe(3);
    expect(extractProduct(html({}))?.leadTimeDays).toBeNull();
  });

  it("reads it from the product's main content before the header banners", () => {
    const html = `<header>Livrare în 24h pentru comenzile de azi</header><main><h1>Furtun</h1><p>Livrare în 5-7 zile lucrătoare</p></main>`;
    expect(pageLeadTime(html)).toMatchObject({ days: 10 });
  });
});
