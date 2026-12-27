import { describe, expect, it } from "vitest";
import { fillTemplate, formSearch, jsonLdSearch, looksLikeProductUrl, parseOpenSearch, resultLinks, searchFromHomepage } from "./search.ts";

const base = "https://www.ex.ro/";

describe("finding the search", () => {
  it("JSON-LD SearchAction", () => {
    const html = `<script type="application/ld+json">{"@type":"WebSite","potentialAction":{"@type":"SearchAction","target":{"@type":"EntryPoint","urlTemplate":"https://www.ex.ro/cautare?q={search_term_string}"},"query-input":"required name=search_term_string"}}</script>`;
    expect(jsonLdSearch(html, base)).toBe("https://www.ex.ro/cautare?q={q}");
  });
  it("the search form, with hidden fields, not the newsletter", () => {
    const html = `
      <form action="/newsletter" method="get"><input type="text" name="q"><button>Abonare newsletter</button></form>
      <form action="/index.php" class="search-form"><input type="hidden" name="controller" value="search"><input type="search" name="s"></form>`;
    expect(formSearch(html, base)).toBe("https://www.ex.ro/index.php?controller=search&s={q}");
  });
  it("POST forms and other sites' forms are skipped", () => {
    expect(formSearch(`<form method="post" action="/s"><input type="search" name="q"></form>`, base)).toBeNull();
    expect(formSearch(`<form action="https://google.com/search"><input type="search" name="q"></form>`, base)).toBeNull();
  });
  it("OpenSearch", () => {
    const xml = `<OpenSearchDescription><Url type="text/html" template="https://www.ex.ro/search?q={searchTerms}&amp;page={startPage?}"/></OpenSearchDescription>`;
    expect(parseOpenSearch(xml, base)).toBe("https://www.ex.ro/search?q={q}&page=");
  });
  it("falls back to the platform's usual URL", () => {
    expect(searchFromHomepage("<p></p>", base, "woocommerce")).toEqual({ template: "https://www.ex.ro/?s={q}&post_type=product", source: "platform" });
    expect(searchFromHomepage("<p></p>", base, "unknown")).toBeNull();
  });
  it("fills the template", () => {
    expect(fillTemplate("https://ex.ro/?s={q}", "cablu 3x2,5")).toBe("https://ex.ro/?s=cablu%203x2%2C5");
  });
});

describe("product URLs and result links", () => {
  it.each([
    ["https://ex.ro/produs/cablu-nyy-3x25/", true],
    ["https://ex.ro/cablu-nyy-j-3x2-5-p1234.html", true],
    ["https://ex.ro/cabluri/cablu-nyy-j-3x2-5", true],
    ["https://ex.ro/cos", false],
    ["https://ex.ro/contact", false],
    ["https://ex.ro/?s=cablu", false],
    ["https://ex.ro/imagini/x.jpg", false],
  ])("%s → %s", (u, out) => expect(looksLikeProductUrl(u)).toBe(out));

  it("keeps same-site links matching the query, best first", () => {
    const html = `
      <a href="/cos">Coș</a>
      <a href="https://altul.ro/cablu-nyy">Cablu NYY pe alt site</a>
      <a href="/produs/cablu-nyy-j-3x2-5/">Cablu NYY-J 3x2,5</a>
      <a href="/produs/cablu-cyy-3x1-5/">Cablu CYY 3x1,5</a>
      <a href="/produs/cablu-nyy-j-3x2-5/#reviews">Recenzii</a>`;
    const links = resultLinks(html, base, "cablu nyy");
    expect(links.map((l) => l.url)).toEqual(["https://www.ex.ro/produs/cablu-nyy-j-3x2-5/", "https://www.ex.ro/produs/cablu-cyy-3x1-5/"]);
    expect(links[0]!.hits).toBe(2);
  });
});
