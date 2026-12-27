/**
 * W2 (web-scout-plan.md §1–2): suppliers' sites × a deal's pieces → for each
 * piece, the best 3 offers. Search every site for every piece, match each
 * find to the piece (rules, then the AI judge for borderline ones), price
 * them in lei without VAT for the needed quantity, keep the top 3.
 *
 * This is what the Convex action calls in W3; the CLI calls it too.
 */
import type { DomainSearcher, MatchJudge, PageReader } from "./ai.ts";
import type { Fetcher } from "./fetcher.ts";
import { matchFind, pieceQuery, type Piece } from "./match.ts";
import type { SiteProfile } from "./profile.ts";
import { topOffers, type Offer, type Scored } from "./rank.ts";
import { searchSite, type SiteSearchResult } from "./search_site.ts";
import type { Rates } from "../../core/src/fx_rates.ts";

export type Supplier = { providerId: string; name: string | null; website: string; profile?: SiteProfile | null };

export type PieceResult = {
  piece: Piece;
  query: string;
  top: Offer[];
  /** Everything else priced and not ruled out, for "alte produse găsite". */
  others: Offer[];
  /** Finds ruled out, with why: for checking the rules. */
  rejected: { providerId: string; title: string | null; url: string; reasons: string[] }[];
};

export type ScoutOptions = {
  reader?: PageReader | null;
  searcher?: DomainSearcher | null;
  judge?: MatchJudge | null;
  rates?: Rates;
  vatPct?: number;
  maxPages?: number;
  /** Sites searched at once (each site is still 1 request/s). */
  concurrency?: number;
  onProgress?: (e: { providerId: string; pieceId: string; result: SiteSearchResult }) => void;
};

export type ScoutResult = { pieces: PieceResult[]; searches: (SiteSearchResult & { providerId: string; pieceId: string })[] };

export async function scoutPieces(fetcher: Fetcher, suppliers: Supplier[], pieces: Piece[], o: ScoutOptions = {}): Promise<ScoutResult> {
  const searches: ScoutResult["searches"] = [];

  // Each site works through the pieces in turn; several sites at once.
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(o.concurrency ?? 4, suppliers.length) }, async () => {
      while (next < suppliers.length) {
        const s = suppliers[next++]!;
        let profile = s.profile ?? null;
        for (const p of pieces) {
          const result = await searchSite(fetcher, { website: s.website, name: s.name }, pieceQuery(p), {
            reader: o.reader,
            searcher: o.searcher,
            maxPages: o.maxPages,
            profile,
          });
          // Profile the site once, not once per piece: searchSite made one if none was given.
          profile ??= result.profile ?? null;
          searches.push({ ...result, providerId: s.providerId, pieceId: p.id });
          o.onProgress?.({ providerId: s.providerId, pieceId: p.id, result });
        }
      }
    }),
  );

  const names = new Map(suppliers.map((s) => [s.providerId, s.name]));
  const out: PieceResult[] = [];
  for (const p of pieces) {
    const scored: Scored[] = [];
    for (const r of searches.filter((x) => x.pieceId === p.id)) {
      for (const f of r.finds) scored.push({ ...f, providerId: r.providerId, providerName: names.get(r.providerId) ?? null, match: matchFind(p, f) });
    }

    // Borderline ones with a price go to the judge, in one call for the piece.
    const unsure = scored.filter((f) => f.match.verdict === "unsure" && f.price != null);
    if (o.judge && unsure.length) {
      try {
        const verdicts = await o.judge.judge({
          piece: { description: p.description, brand: p.brand ?? null, specs: p.specs ?? null },
          candidates: unsure.map((f, i) => ({ id: String(i), title: f.title, sku: f.sku, brand: f.brand, url: f.url })),
        });
        for (const v of verdicts) {
          const f = unsure[Number(v.id)];
          if (f) f.match = { verdict: v.sameProduct, score: f.match.score, reasons: [...f.match.reasons, v.why], by: "ai" };
        }
      } catch {
        // The judge failing leaves them "unsure": shown last, marked to check.
      }
    }

    const { top, others } = topOffers(p, scored, { rates: o.rates ?? {}, vatPct: o.vatPct ?? 21 });
    out.push({
      piece: p,
      query: pieceQuery(p),
      top,
      others,
      rejected: scored.filter((f) => f.match.verdict === "no").map((f) => ({ providerId: f.providerId, title: f.title, url: f.url, reasons: f.match.reasons })),
    });
  }
  return { pieces: out, searches };
}
