import { describe, expect, it } from "vitest";
import { profileSite, queryFromTitle } from "./profile.ts";
import { fakeFetch, quickFetcher, type FakeSite } from "./test_site.ts";

const product = `<html><head><script type="application/ld+json">{"@type":"Product","name":"Cablu NYY-J 3x2,5 rola 100m","sku":"NYY325",
  "offers":{"@type":"Offer","price":"412.50","priceCurrency":"RON","availability":"https://schema.org/InStock"}}</script></head>
  <body><h1>Cablu NYY-J 3x2,5</h1><p>412,50 lei cu TVA</p></body></html>`;

const filler = "<p>Materiale electrice pentru profesioniști, livrare în toată țara.</p>".repeat(10);

const woo: FakeSite = {
  "/robots.txt": [200, "User-agent: *\nDisallow: /wp-admin/\nSitemap: https://ex.ro/sitemap_index.xml", "text/plain"],
  "/": [
    200,
    `<html><head><title>Ex Electric</title><link rel="stylesheet" href="/wp-content/plugins/woocommerce/a.css"></head>
    <body><form role="search" action="https://ex.ro/"><input type="search" name="s"><input type="hidden" name="post_type" value="product"></form>${filler}</body></html>`,
  ],
  "/sitemap_index.xml": [200, `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://ex.ro/product-sitemap.xml</loc></sitemap></sitemapindex>`],
  "/product-sitemap.xml": [200, `<?xml version="1.0"?><urlset><url><loc>https://ex.ro/produs/cablu-nyy-j-3x2-5/</loc></url></urlset>`],
  "/produs/cablu-nyy-j-3x2-5/": [200, product],
  "/wp-json/wc/store/v1/products": [
    200,
    JSON.stringify([{ name: "Cablu NYY-J 3x2,5", permalink: "https://ex.ro/produs/cablu-nyy-j-3x2-5/", prices: { price: "41250", currency_code: "RON", currency_minor_unit: 2 } }]),
    "application/json",
  ],
  "/?post_type=product&s=Cablu%20NYY-J%20rola": [200, `<a href="/produs/cablu-nyy-j-3x2-5/">Cablu NYY-J 3x2,5</a>`],
};

describe("profileSite", () => {
  it("a WooCommerce site: platform, API, search, sitemap, priced product", async () => {
    const p = await profileSite(quickFetcher(fakeFetch(woo)), { website: "ex.ro", name: "Ex" });
    expect(p.reachable).toBe("ok");
    expect(p.platform).toBe("woocommerce");
    expect(p.sitemap).toMatchObject({ foundVia: "robots", productUrls: 1 });
    expect(p.product?.info).toMatchObject({ price: 412.5, currency: "RON" });
    expect(p.query).toEqual({ text: "Cablu NYY-J rola", from: "sitemap_product" });
    expect(p.api).toMatchObject({ works: true, priced: 1 });
    expect(p.search).toMatchObject({ source: "form", works: true });
    expect(p.signals.vat).toBe("cu");
    expect(p.best).toBe("platform_api");
  });

  it("anti-bot pages and robots bans stop early", async () => {
    const blocked = await profileSite(quickFetcher(fakeFetch({ "/": [403, "<title>Just a moment...</title><div id=cf-chl-widget>"] })), { website: "https://ex.ro" });
    expect(blocked.reachable).toBe("blocked");
    const banned = await profileSite(quickFetcher(fakeFetch({ "/robots.txt": [200, "User-agent: *\nDisallow: /", "text/plain"] })), { website: "https://ex.ro" });
    expect(banned.reachable).toBe("robots_disallow");
  });

  it("a site with prices behind login", async () => {
    const html = `<p>${"Distribuitor echipamente industriale. ".repeat(20)}</p><p>Prețurile sunt vizibile doar după autentificare.</p>`;
    const p = await profileSite(quickFetcher(fakeFetch({ "/": [200, html] })), { website: "https://ex.ro", query: "rulment" });
    expect(p.signals.loginForPrice).toBe(true);
    expect(p.best).toBe("web_search");
    expect(p.notes.join(" ")).toContain("autentificare");
  });

  it("bad address", async () => {
    expect((await profileSite(quickFetcher(fakeFetch({})), { website: "  " })).notes).toEqual(["adresa site-ului nu e validă"]);
  });
});

describe("queryFromTitle", () => {
  it("skips short words and bare numbers", () => {
    expect(queryFromTitle("Cablu NYY-J 3x2,5 rola 100 m")).toBe("Cablu NYY-J rola");
    expect(queryFromTitle("10 - 20")).toBeNull();
  });
});
