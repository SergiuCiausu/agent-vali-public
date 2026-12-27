/**
 * One piece searched on any supplier's website (siteSearchRun.ts), for the
 * sites without a catalog adapter: the web scout's own reader, on one site and
 * for one piece. Polite (robots.txt, 1 request/s, GET only), and free: Claude
 * reads pages only when the user asked for it ("Caută mai atent").
 * No Convex function definitions here.
 */
import { Fetcher } from "../packages/scout/src/fetcher.ts";
import { memoryCache } from "../packages/scout/src/memory_cache.ts";
import { searchSite } from "../packages/scout/src/search_site.ts";
import { matchFind, pieceQuery, type Piece } from "../packages/scout/src/match.ts";
import { pieceUnit } from "../packages/scout/src/rank.ts";
import type { PageReader } from "../packages/scout/src/ai.ts";
import type { SiteProfile } from "../packages/scout/src/profile.ts";
import { minIntervalMs, USER_AGENT } from "./_catalogSearch";

const KEEP = 20;
const VERDICT = { yes: 3, equivalent: 2, unsure: 1, no: 0 } as const;
const UNREACHABLE: Record<Exclude<SiteProfile["reachable"], "ok">, string> = {
  unreachable: "Site-ul nu a răspuns.",
  blocked: "Site-ul blochează căutarea automată. Uită-te pe site și scrie prețul.",
  robots_disallow: "Site-ul nu permite căutarea automată. Uită-te pe site și scrie prețul.",
};
const round = (n: number) => Math.round(n * 1e4) / 1e4;

type SearchPiece = Piece & { unit?: string | null };

export async function searchAnySite(a: {
  website: string;
  name: string;
  piece: SearchPiece;
  /** The user's own words: they decide what fits, not the piece's text. */
  query: string | null;
  profile: SiteProfile | null;
  /** The user's answer for this supplier, when its pages don't say. */
  vatDefault: "cu" | "fara" | null;
  reader: PageReader | null;
}) {
  const query = a.query ?? pieceQuery(a.piece);
  const want: Piece = a.query ? { ...a.piece, description: a.query, specs: null } : a.piece;
  const fetcher = new Fetcher({ userAgent: USER_AGENT, cache: memoryCache(), minIntervalMs: minIntervalMs() });
  const r = await searchSite(fetcher, { website: a.website, name: a.name }, query, { reader: a.reader, profile: a.profile, maxPages: 8, enough: 5 });

  const rows = r.finds
    .map((f) => ({ f, m: matchFind(want, f) }))
    .filter((x) => x.m.verdict !== "no")
    // A sure match first, then one with a price, the closer name, the lower price.
    .sort((x, y) => VERDICT[y.m.verdict] - VERDICT[x.m.verdict] || Number(y.f.price != null) - Number(x.f.price != null) || y.m.score - x.m.score || (x.f.price ?? 0) - (y.f.price ?? 0))
    .slice(0, KEEP);
  const codes = new Set<string>();
  const unit = pieceUnit(a.piece.unit);
  const results = rows.map(({ f, m }, n) => {
    // The site's own code names the product; "#n" only tells the rows apart and is never shown or saved.
    const sku = f.sku?.trim().slice(0, 100);
    const code = sku && !sku.startsWith("#") && !codes.has(sku) ? sku : `#${n + 1}`;
    codes.add(code);
    const step = f.packQty && f.packQty < 1 ? f.packQty : null;
    const check = [
      m.verdict === "equivalent" ? "produs echivalent" : m.verdict === "unsure" ? "dacă e produsul cerut" : null,
      f.price != null && !f.packUnit && unit && unit !== "buc" ? `unitatea prețului (piesa e cerută în ${unit})` : null,
      f.price != null && !f.currency ? "moneda (presupun RON)" : null,
    ].filter(Boolean).join(", ");
    return {
      code,
      title: (f.title ?? f.url).slice(0, 300),
      url: f.url,
      price: f.price !== null && step ? round(f.price / step) : f.price,
      currency: f.price === null ? null : (f.currency ?? "RON"),
      packQty: step ? 1 : f.packQty,
      packUnit: f.packUnit,
      vatIncluded: f.vatIncluded ?? (a.vatDefault === "cu" ? true : a.vatDefault === "fara" ? false : null),
      leadTimeDays: f.leadTimeDays ?? null,
      stockText: (f.leadTimeText ?? (f.availability === "in_stock" ? "în stoc" : f.availability === "out_of_stock" ? "nu e în stoc" : null))?.slice(0, 120) ?? null,
      sizesMatch: check ? false : null,
      check: check || null,
      priceFrom: f.price === null ? null : ("public" as const),
    };
  });

  const reachable = r.profile?.reachable ?? "unreachable";
  const priced = results.some((x) => x.price !== null);
  const note = priced || reachable !== "ok" ? null
    : r.profile?.signals.loginForPrice || rows.some((x) => x.f.signals.loginForPrice) ? "prețuri doar după login"
    : rows.some((x) => x.f.signals.priceOnRequest) ? "preț la cerere"
    : results.length && !a.reader ? "prețul nu se poate citi automat"
    : null;
  return { searched: [query.slice(0, 200)], results, found: results.length, note, error: reachable === "ok" ? null : UNREACHABLE[reachable], profile: r.profile };
}
