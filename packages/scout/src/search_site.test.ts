import { describe, expect, it } from "vitest";
import type { DomainSearcher, PageReader } from "./ai.ts";
import { readProductPage } from "./find.ts";
import { searchSite, strategyOrder } from "./search_site.ts";
import { rankBySlug, viaWebSearch } from "./strategies.ts";
import { fakeFetch, quickFetcher, type FakeSite } from "./test_site.ts";
import type { SiteProfile } from "./profile.ts";

const filler = "<p>Distribuitor de materiale electrice pentru firme, cu livrare în toată țara și consultanță tehnică.</p>".repeat(8);

const jsonLd = (name: string, price: string) =>
  `<html><head><script type="application/ld+json">{"@type":"Product","name":"${name}","offers":{"@type":"Offer","price":"${price}","priceCurrency":"RON"}}</script></head><body><h1>${name}</h1><p>Prețurile sunt fără TVA.</p></body></html>`;

describe("rankBySlug", () => {
  const urls = [
    "https://ex.ro/produs/cablu-nyy-j-3x2-5-rola-100m/",
    "https://ex.ro/produs/cablu-nyy-j-3x1-5-rola-100m/",
    "https://ex.ro/produs/cabluri-cyy-3x2-5/",
    "https://ex.ro/produs/priza-dubla-alba/",
  ];
  it("numbers must match exactly, words may be prefixes", () => {
    const r = rankBySlug(urls, "cablu NYY-J 3x2,5");
    expect(r[0]!.url).toBe(urls[0]);
    expect(r.map((x) => x.url)).not.toContain(urls[3]);
    // 3x1-5 misses "3x2" but still has cablu + nyy + j + 5 → ranked below.
    expect(r.findIndex((x) => x.url === urls[1])).toBeGreaterThan(0);
  });
  it("sizes match however they're written", () => {
    const dedeman = [
      "https://ex.ro/ro/rola-cablu-electric-cyy-f-600/-1000-3-x-2-5-mmp-100-m-cupru/p/1073161",
      "https://ex.ro/ro/rola-cablu-electric-cyy-f-3-x-1-5-mmp-100-m-cupru/p/1073159",
    ];
    expect(rankBySlug(dedeman, "cablu CYY-F 3x2,5")[0]!.url).toBe(dedeman[0]);
    expect(rankBySlug(dedeman, "cablu CYY-F 3 x 2.5")[0]!.url).toBe(dedeman[0]);
  });
  it("nothing for an empty query", () => {
    expect(rankBySlug(urls, "  ")).toEqual([]);
  });
});

describe("readProductPage", () => {
  it("structured price, VAT from the page wording, pack from the title", async () => {
    const f = quickFetcher(fakeFetch({ "/p/1": [200, jsonLd("Cablu NYY-J 3x2,5 rola 100 m", "350.00")] }));
    const r = await readProductPage(f, { url: "https://ex.ro/p/1", title: null, strategy: "sitemap" }, { query: "cablu nyy-j" });
    expect(r).toMatchObject({ price: 350, currency: "RON", vatIncluded: false, vatFrom: "page", packQty: 100, packUnit: "m", extractedBy: "jsonld", error: null });
    expect(r.queryHits).toBe(2); // "cablu", "nyy"; one-letter words don't count
  });

  it("no structured data: the AI reader fills it in", async () => {
    const calls: string[] = [];
    const reader: PageReader = {
      readProduct: async ({ url }) => {
        calls.push(url);
        return { isProductPage: true, title: "Releu 24V", price: 89.9, currency: "lei", vatIncluded: true, availability: "in_stock", sku: "R24", brand: null, packText: null };
      },
    };
    const f = quickFetcher(fakeFetch({ "/releu": [200, "<h1>Releu 24V</h1><p>Preț 89,90 lei</p>"] }));
    const r = await readProductPage(f, { url: "https://ex.ro/releu", title: null, strategy: "site_search" }, { query: "releu", reader });
    expect(calls).toEqual(["https://ex.ro/releu"]);
    expect(r).toMatchObject({ price: 89.9, extractedBy: "ai", vatIncluded: true, sku: "R24" });
  });

  it("without a reader, a page without data reports why", async () => {
    const f = quickFetcher(fakeFetch({ "/x": [200, "<p>Preț la cerere</p>"], "/y": [404, "nu"] }));
    expect((await readProductPage(f, { url: "https://ex.ro/x", title: null, strategy: "sitemap" }, { query: "x" })).error).toBe("preț la cerere");
    expect((await readProductPage(f, { url: "https://ex.ro/y", title: null, strategy: "sitemap" }, { query: "x" })).error).toBe("HTTP 404");
  });

  it("the platform API price stays when the page has none", async () => {
    const f = quickFetcher(fakeFetch({ "/z": [200, "<p>fără date</p>"] }));
    const r = await readProductPage(f, { url: "https://ex.ro/z", title: "Z", strategy: "platform_api", price: 10, currency: "RON" }, { query: "z" });
    expect(r).toMatchObject({ price: 10, extractedBy: "platform_api", error: null });
  });
});

describe("viaWebSearch", () => {
  it("off without a searcher; product URLs first when there is one", async () => {
    expect((await viaWebSearch(null, "https://ex.ro", "x")).error).toContain("oprită");
    const searcher: DomainSearcher = {
      search: async () => [
        { url: "https://ex.ro/despre", title: "Despre" },
        { url: "https://ex.ro/produs/releu-24v/", title: "Releu" },
      ],
    };
    const r = await viaWebSearch(searcher, "https://ex.ro", "releu");
    expect(r.candidates.map((c) => c.url)).toEqual(["https://ex.ro/produs/releu-24v/"]);
  });
});

// A site with no search form and no API: only the sitemap works.
const sitemapOnly: FakeSite = {
  "/": [200, `<html><head><title>Ex</title></head><body>${filler}</body></html>`],
  "/sitemap.xml": [
    200,
    `<?xml version="1.0"?><urlset>
      <url><loc>https://ex.ro/produs/cablu-nyy-j-3x2-5-rola-100m/</loc></url>
      <url><loc>https://ex.ro/produs/cablu-nyy-j-3x1-5-rola-100m/</loc></url>
      <url><loc>https://ex.ro/produs/priza-dubla/</loc></url>
    </urlset>`,
  ],
  "/produs/cablu-nyy-j-3x2-5-rola-100m/": [200, jsonLd("Cablu NYY-J 3x2,5 rolă 100 m", "350")],
  "/produs/cablu-nyy-j-3x1-5-rola-100m/": [200, jsonLd("Cablu NYY-J 3x1,5 rolă 100 m", "240")],
  "/produs/priza-dubla/": [200, jsonLd("Priză dublă", "12")],
};

describe("searchSite", () => {
  it("finds priced products through the sitemap when nothing else works", async () => {
    const r = await searchSite(quickFetcher(fakeFetch(sitemapOnly)), { website: "https://ex.ro", name: "Ex" }, "cablu NYY-J 3x2,5");
    expect(r.tried.map((t) => t.strategy)).toEqual(["sitemap", "web_search"]);
    expect(r.finds[0]).toMatchObject({ title: "Cablu NYY-J 3x2,5 rolă 100 m", price: 350, vatIncluded: false, strategy: "sitemap" });
    expect(r.finds.map((f) => f.url)).not.toContain("https://ex.ro/produs/priza-dubla/");
  });

  it("keeps to the page budget", async () => {
    const r = await searchSite(quickFetcher(fakeFetch(sitemapOnly)), { website: "https://ex.ro" }, "cablu nyy-j", { maxPages: 1 });
    expect(r.pagesRead).toBe(1);
    expect(r.finds).toHaveLength(1);
  });

  it("an unreachable site returns its profile notes and no finds", async () => {
    const r = await searchSite(quickFetcher(fakeFetch({ "/": [403, "<title>Just a moment...</title>cf-chl"] })), { website: "https://ex.ro" }, "x");
    expect(r.finds).toEqual([]);
    expect(r.notes.join(" ")).toContain("anti-bot");
  });
});

describe("strategyOrder", () => {
  const base = { best: "site_search", platform: "unknown", api: null, search: { template: "x", source: "form" }, sitemap: { foundVia: "robots" } } as unknown as SiteProfile;
  it("best first, skips what the profile ruled out", () => {
    expect(strategyOrder(base)).toEqual(["site_search", "sitemap", "web_search"]);
    expect(strategyOrder({ ...base, sitemap: { ...base.sitemap, foundVia: null } })).toEqual(["site_search", "web_search"]);
    expect(strategyOrder(base, ["web_search"])).toEqual(["web_search"]);
  });
});
