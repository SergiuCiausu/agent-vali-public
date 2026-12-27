import { describe, expect, it } from "vitest";
import { extractProduct, pageSignals, parsePrice } from "./extract.ts";

describe("parsePrice", () => {
  it.each([
    [412.5, 412.5],
    ["412.50", 412.5],
    ["1.234,56 lei", 1234.56],
    ["1,234.56", 1234.56],
    ["12,5", 12.5],
    ["1 234,00 RON", 1234],
    ["1.234.567", 1234567],
    ["2,345", 2345],
    ["", null],
    ["la cerere", null],
    [0, null],
  ])("%s → %s", (input, out) => expect(parsePrice(input)).toBe(out));
});

describe("extractProduct", () => {
  it("JSON-LD Product with Offer and VAT spec", () => {
    const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[
      {"@type":"BreadcrumbList"},
      {"@type":"Product","name":"Cablu NYY-J 3x2,5 mm²","sku":"NYY325","brand":{"@type":"Brand","name":"Prysmian"},"gtin13":"5940000000001",
       "offers":{"@type":"Offer","price":"412.50","priceCurrency":"RON","availability":"https://schema.org/InStock",
         "priceSpecification":{"@type":"UnitPriceSpecification","price":412.5,"valueAddedTaxIncluded":true}}}]}</script></head></html>`;
    expect(extractProduct(html)).toEqual({
      title: "Cablu NYY-J 3x2,5 mm²", sku: "NYY325", gtin: "5940000000001", brand: "Prysmian",
      price: 412.5, currency: "RON", vatIncluded: true, availability: "in_stock", leadTimeDays: null, source: "jsonld",
    });
  });
  it("offer arrays and AggregateOffer take the lowest price", () => {
    const html = `<script type="application/ld+json">[{"@type":"Product","name":"Siguranta","offers":[{"@type":"Offer","price":30,"priceCurrency":"lei"},{"@type":"Offer","price":"25,90","priceCurrency":"lei"}]}]</script>`;
    const p = extractProduct(html)!;
    expect(p.price).toBe(25.9);
    expect(p.currency).toBe("RON");
    const agg = extractProduct(`<script type="application/ld+json">{"@type":"Product","name":"X","offers":{"@type":"AggregateOffer","lowPrice":"99.9","priceCurrency":"EUR"}}</script>`)!;
    expect(agg.price).toBe(99.9);
  });
  it("survives a broken block with trailing commas", () => {
    const html = `<script type="application/ld+json">{"@type":"Product","name":"Y","offers":{"price":"10","priceCurrency":"RON",},}</script>`;
    expect(extractProduct(html)?.price).toBe(10);
  });
  it("microdata", () => {
    const html = `<div itemscope itemtype="https://schema.org/Product"><h1 itemprop="name">Releu</h1>
      <span itemprop="price" content="1234.56">1.234,56 lei</span><meta itemprop="priceCurrency" content="RON">
      <link itemprop="availability" href="https://schema.org/OutOfStock"></div>`;
    expect(extractProduct(html)).toMatchObject({ title: "Releu", price: 1234.56, currency: "RON", availability: "out_of_stock", source: "microdata" });
  });
  it("meta price tags, and nothing when there is no product", () => {
    const html = `<meta property="product:price:amount" content="55,00"><meta property="product:price:currency" content="RON"><meta property="og:title" content="Priză">`;
    expect(extractProduct(html)).toMatchObject({ price: 55, currency: "RON", title: "Priză", source: "meta" });
    expect(extractProduct("<html><body>Salut</body></html>")).toBeNull();
  });
});

describe("pageSignals", () => {
  it("VAT wording, on request, login", () => {
    expect(pageSignals("<p>Preț: 100 lei <small>cu TVA</small></p>").vat).toBe("cu");
    expect(pageSignals("<p>100 lei + TVA</p>").vat).toBe("fara");
    expect(pageSignals("<p>100 lei fără TVA</p><p>119 lei cu TVA</p>").vat).toBe("ambele");
    expect(pageSignals("<p>Preț la cerere</p>").priceOnRequest).toBe(true);
    expect(pageSignals("<p>Autentifică-te pentru a vedea prețul</p>").loginForPrice).toBe(true);
    expect(pageSignals(`<script>var x="cu TVA"</script><p>nimic</p>`).vat).toBeNull();
  });
});
