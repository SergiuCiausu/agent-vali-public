import { describe, expect, it } from "vitest";
import { gzipSync } from "fflate";
import { parseSitemap, readSitemaps, sitemapText } from "./sitemap.ts";
import { fakeFetch, quickFetcher } from "./test_site.ts";

const gz = (s: string) => gzipSync(new TextEncoder().encode(s));

describe("parseSitemap", () => {
  it("index and urlset, CDATA and entities", () => {
    expect(parseSitemap(`<sitemapindex><sitemap><loc>https://ex.ro/product-sitemap.xml</loc></sitemap></sitemapindex>`)).toEqual({ kind: "index", locs: ["https://ex.ro/product-sitemap.xml"] });
    expect(parseSitemap(`<urlset><url><loc><![CDATA[https://ex.ro/p?a=1&amp;b=2]]></loc></url></urlset>`).locs).toEqual(["https://ex.ro/p?a=1&b=2"]);
  });
  it("opens .gz", () => {
    const xml = "<urlset><url><loc>https://ex.ro/a</loc></url></urlset>";
    expect(sitemapText(gz(xml), "application/gzip")).toBe(xml);
  });
});

describe("readSitemaps", () => {
  it("follows robots' index, product sitemaps first, collects product URLs", async () => {
    const f = quickFetcher(
      fakeFetch({
        "/sitemap_index.xml": [200, `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://ex.ro/page-sitemap.xml</loc></sitemap><sitemap><loc>https://ex.ro/product-sitemap.xml.gz</loc></sitemap></sitemapindex>`],
        "/product-sitemap.xml.gz": [200, gz(`<urlset><url><loc>https://ex.ro/produs/a/</loc></url><url><loc>https://ex.ro/produs/b/</loc></url></urlset>`), "application/x-gzip"],
        "/page-sitemap.xml": [200, `<?xml version="1.0"?><urlset><url><loc>https://ex.ro/contact</loc></url></urlset>`],
      }),
    );
    const r = await readSitemaps(f, "https://ex.ro", ["https://ex.ro/sitemap_index.xml"]);
    expect(r.foundVia).toBe("robots");
    expect(r.files).toEqual(["https://ex.ro/sitemap_index.xml", "https://ex.ro/product-sitemap.xml.gz", "https://ex.ro/page-sitemap.xml"]);
    expect(r.productUrls).toEqual(["https://ex.ro/produs/a/", "https://ex.ro/produs/b/"]);
    expect(r.pageUrls).toBe(3);
  });
  it("tries the usual paths when robots names none", async () => {
    const f = quickFetcher(fakeFetch({ "/wp-sitemap.xml": [200, `<?xml version="1.0"?><urlset><url><loc>https://ex.ro/produs/x/</loc></url></urlset>`] }));
    const r = await readSitemaps(f, "https://ex.ro", []);
    expect(r.foundVia).toBe("default");
    expect(r.productUrls).toEqual(["https://ex.ro/produs/x/"]);
    expect(r.errors).toEqual([]);
  });
  it("stops at the file limit", async () => {
    const children = Array.from({ length: 5 }, (_, i) => `<sitemap><loc>https://ex.ro/s${i}.xml</loc></sitemap>`).join("");
    const site: Record<string, [number, string]> = { "/sitemap.xml": [200, `<?xml version="1.0"?><sitemapindex>${children}</sitemapindex>`] };
    for (let i = 0; i < 5; i++) site[`/s${i}.xml`] = [200, `<?xml version="1.0"?><urlset><url><loc>https://ex.ro/produs/p${i}/</loc></url></urlset>`];
    const r = await readSitemaps(quickFetcher(fakeFetch(site)), "https://ex.ro", [], 3);
    expect(r.files.length).toBe(3);
    expect(r.truncated).toBe(true);
  });
  it("none at all", async () => {
    const r = await readSitemaps(quickFetcher(fakeFetch({})), "https://ex.ro", []);
    expect(r.foundVia).toBeNull();
    expect(r.files).toEqual([]);
  });
});
