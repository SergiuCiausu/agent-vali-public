import { describe, expect, it } from "vitest";
import type { MatchJudge } from "./ai.ts";
import { scoutPieces } from "./scout.ts";
import { fakeFetch, quickFetcher, type FakeSite } from "./test_site.ts";
import type { Fetcher } from "./fetcher.ts";

const filler = "<p>Distribuitor de materiale electrice pentru firme, cu livrare în toată țara și consultanță tehnică.</p>".repeat(8);
const page = (name: string, price: string, vat = "fără TVA") =>
  `<html><head><script type="application/ld+json">{"@type":"Product","name":"${name}","offers":{"@type":"Offer","price":"${price}","priceCurrency":"RON","availability":"https://schema.org/InStock"}}</script></head><body><h1>${name}</h1><p>Preț ${vat}</p></body></html>`;

function shop(products: [slug: string, name: string, price: string][]): FakeSite {
  const site: FakeSite = {
    "/": [200, `<html><head><title>Shop</title></head><body>${filler}</body></html>`],
    "/sitemap.xml": [200, `<?xml version="1.0"?><urlset>${products.map(([s]) => `<url><loc>https://SITE/produs/${s}/</loc></url>`).join("")}</urlset>`],
  };
  for (const [slug, name, price] of products) site[`/produs/${slug}/`] = [200, page(name, price)];
  return site;
}

/** Several fake hosts behind one fetch. */
function multiFetch(sites: Record<string, FakeSite>): Fetcher {
  const per = Object.fromEntries(
    Object.entries(sites).map(([host, s]) => {
      const fixed: FakeSite = {};
      for (const [k, v] of Object.entries(s)) fixed[k] = [v[0], typeof v[1] === "string" ? v[1].replaceAll("SITE", host) : v[1], v[2]];
      return [host, fakeFetch(fixed)];
    }),
  );
  return quickFetcher((async (u: string) => per[new URL(String(u)).hostname]!(u)) as typeof fetch);
}

describe("scoutPieces", () => {
  const fetcher = () =>
    multiFetch({
      "a.ro": shop([
        ["cablu-nyy-j-3x2-5-rola-100m", "Cablu NYY-J 3x2,5 rolă 100 m", "420"],
        ["cablu-nyy-j-3x1-5-rola-100m", "Cablu NYY-J 3x1,5 rolă 100 m", "260"],
      ]),
      "b.ro": shop([["cablu-nyy-j-3x2-5-colac-100m", "Cablu NYY-J 3x2,5 colac 100 m", "395"]]),
      "c.ro": shop([["cablu-nyy-j-negru-100m", "Cablu NYY-J negru 100 m", "300"]]),
    });
  const suppliers = [
    { providerId: "A", name: "A", website: "https://a.ro" },
    { providerId: "B", name: "B", website: "https://b.ro" },
    { providerId: "C", name: "C", website: "https://c.ro" },
  ];
  const pieces = [{ id: "p1", description: "Cablu NYY-J 3x2,5 mm²", qty: 100, unit: "m" }];

  it("top offers across sites, wrong size rejected, unsure left last without a judge", async () => {
    const r = await scoutPieces(fetcher(), suppliers, pieces);
    const p = r.pieces[0]!;
    expect(p.top.map((o) => [o.providerId, o.totalRonNet])).toEqual([["B", 395], ["A", 420], ["C", 300]]);
    expect(p.top[2]!.find.match.verdict).toBe("unsure");
    expect(p.rejected.map((x) => x.title)).toEqual(["Cablu NYY-J 3x1,5 rolă 100 m"]);
    expect(r.searches).toHaveLength(3);
  });

  it("the judge settles the unsure ones in one call per piece", async () => {
    const calls: number[] = [];
    const judge: MatchJudge = {
      judge: async ({ candidates }) => {
        calls.push(candidates.length);
        return candidates.map((c) => ({ id: c.id, sameProduct: "no" as const, why: "secțiunea nu e specificată" }));
      },
    };
    const r = await scoutPieces(fetcher(), suppliers, pieces, { judge });
    expect(calls).toEqual([1]);
    expect(r.pieces[0]!.top.map((o) => o.providerId)).toEqual(["B", "A"]);
    expect(r.pieces[0]!.rejected.map((x) => x.reasons.at(-1))).toContain("secțiunea nu e specificată");
  });
});
