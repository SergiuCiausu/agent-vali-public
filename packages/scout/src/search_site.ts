/**
 * W1 (web-scout-plan.md §6): one site + one query → products with prices.
 * Tries the site's best method first (from its profile), then the others,
 * reading at most `maxPages` product pages, and stops once it has enough
 * priced finds. Matching to the piece and the top 3 are W2.
 */
import type { DomainSearcher, PageReader } from "./ai.ts";
import type { Fetcher } from "./fetcher.ts";
import { readProductPage, type Candidate, type Find, type StrategyName } from "./find.ts";
import { profileSite, type SiteProfile } from "./profile.ts";
import { viaPlatformApi, viaSiteSearch, viaSitemap, viaWebSearch, type StrategyResult } from "./strategies.ts";

export type SiteSearchOptions = {
  reader?: PageReader | null;
  searcher?: DomainSearcher | null;
  /** Product pages read per site and query. */
  maxPages?: number;
  /** Stop after this many priced finds. */
  enough?: number;
  /** A profile from earlier (siteProfiles); otherwise one is made now. */
  profile?: SiteProfile | null;
  /** Only these methods, in this order (debugging). */
  only?: StrategyName[];
};

export type SiteSearchResult = {
  name: string | null;
  website: string;
  origin: string | null;
  query: string;
  profileBest: StrategyName | null;
  tried: { strategy: StrategyName; candidates: number; read: number; priced: number; error: string | null; note?: string }[];
  finds: Find[];
  pagesRead: number;
  notes: string[];
  ms: number;
  /** The profile used, so a caller searching more pieces on the same site doesn't redo it. */
  profile: SiteProfile | null;
};

const DEFAULT_ORDER: StrategyName[] = ["platform_api", "site_search", "sitemap", "web_search"];

export function strategyOrder(p: SiteProfile, only?: StrategyName[]): StrategyName[] {
  if (only?.length) return only;
  const order = p.best ? [p.best, ...DEFAULT_ORDER.filter((s) => s !== p.best)] : DEFAULT_ORDER;
  return order.filter((s) => {
    if (s === "platform_api") return p.api ? p.api.works : ["shopify", "woocommerce", "magento"].includes(p.platform);
    if (s === "site_search") return !!p.search;
    if (s === "sitemap") return p.sitemap.foundVia !== null;
    return true;
  });
}

export async function searchSite(
  fetcher: Fetcher,
  site: { website: string; name?: string | null },
  query: string,
  o: SiteSearchOptions = {},
  now: () => number = Date.now,
): Promise<SiteSearchResult> {
  const started = now();
  const maxPages = o.maxPages ?? 6;
  const enough = o.enough ?? 3;
  const profile = o.profile ?? (await profileSite(fetcher, { website: site.website, name: site.name, query }));
  const out: SiteSearchResult = {
    name: site.name ?? profile.name,
    website: site.website,
    origin: profile.origin,
    query,
    profileBest: profile.best,
    tried: [],
    finds: [],
    pagesRead: 0,
    notes: [],
    ms: 0,
    profile,
  };
  const done = () => {
    out.finds.sort((a, b) => Number(b.price != null) - Number(a.price != null) || b.queryHits - a.queryHits);
    out.ms = now() - started;
    return out;
  };
  if (profile.reachable !== "ok" || !profile.origin) {
    out.notes.push(...profile.notes);
    return done();
  }
  const origin = profile.origin;
  const siteVat = profile.signals.vat === "cu" ? true : profile.signals.vat === "fara" ? false : null;
  if (profile.signals.loginForPrice) out.notes.push("site-ul pare să arate prețuri doar după autentificare");

  const seen = new Set<string>();
  const key = (u: string) => u.replace(/[?#].*$/, "").replace(/\/$/, "");

  for (const strategy of strategyOrder(profile, o.only)) {
    if (out.pagesRead >= maxPages) break;
    let res: StrategyResult;
    if (strategy === "platform_api") res = await viaPlatformApi(fetcher, origin, profile.platform, query);
    else if (strategy === "site_search") res = await viaSiteSearch(fetcher, profile.search!.template, query);
    else if (strategy === "sitemap") res = await viaSitemap(fetcher, origin, (await fetcher.robotsFor(origin)).sitemaps, query);
    else res = await viaWebSearch(o.searcher, origin, query);

    const fresh: Candidate[] = [];
    for (const c of res.candidates) {
      const k = key(c.url);
      if (seen.has(k)) continue;
      seen.add(k);
      fresh.push(c);
    }
    const take = fresh.slice(0, maxPages - out.pagesRead);
    let priced = 0;
    for (const c of take) {
      const f = await readProductPage(fetcher, c, { query, reader: o.reader, siteVat });
      out.pagesRead++;
      out.finds.push(f);
      if (f.price != null) priced++;
    }
    out.tried.push({ strategy, candidates: res.candidates.length, read: take.length, priced, error: res.error, ...(res.note ? { note: res.note } : {}) });
    if (out.finds.filter((f) => f.price != null).length >= enough) break;
  }

  if (!out.finds.length) out.notes.push("niciun produs găsit pentru căutare");
  else if (!out.finds.some((f) => f.price != null)) out.notes.push(o.reader ? "produse găsite, dar fără preț citibil" : "produse găsite fără preț structurat: cu Claude s-ar putea citi");
  return done();
}
