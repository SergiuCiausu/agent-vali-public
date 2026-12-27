/**
 * W0 (web-scout-plan.md §6): for one supplier site, find out which way of
 * finding products works: platform API, site search, sitemap, and whether
 * a product page gives a readable price. About 10–20 requests per site.
 *
 * With no test query, the query is taken from a product found in the
 * sitemap, so a site can be profiled knowing only its address.
 */
import { extractProduct, pageSignals, type PageSignals, type ProductInfo } from "./extract.ts";
import type { Fetcher, FetchResult } from "./fetcher.ts";
import { fold, meta, visibleText } from "./html.ts";
import { detectPlatform, parseApiResponse, platformApi, type ApiHit, type Platform } from "./platform.ts";
import { fillTemplate, looksLikeProductUrl, openSearchHref, parseOpenSearch, resultLinks, searchFromHomepage, type LinkHit, type SearchTemplate } from "./search.ts";
import { readSitemaps, type SitemapReport } from "./sitemap.ts";

export type Strategy = "platform_api" | "site_search" | "sitemap" | "web_search";

export type SiteProfile = {
  name: string | null;
  input: string;
  origin: string | null;
  finalUrl: string | null;
  reachable: "ok" | "unreachable" | "blocked" | "robots_disallow";
  homepage: { status: number; ms: number; title: string | null; textChars: number; error: string | null } | null;
  jsOnly: boolean;
  platform: Platform;
  platformEvidence: string[];
  robots: { sitemaps: number; crawlDelaySec: number | null; rules: number };
  query: { text: string; from: "input" | "sitemap_product" } | null;
  api: { kind: string; status: number; works: boolean; hits: number; priced: number; sample: ApiHit[] } | null;
  search: (SearchTemplate & { status: number; works: boolean; links: number; sample: LinkHit[] }) | null;
  sitemap: Omit<SitemapReport, "productUrls"> & { productUrls: number; sample: string[] };
  product: { url: string; from: "api" | "search" | "sitemap"; status: number; info: ProductInfo | null; signals: PageSignals } | null;
  signals: PageSignals;
  best: Strategy | null;
  notes: string[];
  requests: number;
  ms: number;
};

export type SiteInput = { website: string; name?: string | null; query?: string | null };

function normalizeSite(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.origin;
  } catch {
    return null;
  }
}

const isBlocked = (r: FetchResult) =>
  [401, 403, 429, 503].includes(r.status) && /cf-chl|just a moment|attention required|captcha|access denied|ddos-guard|sucuri/i.test(r.text.slice(0, 20_000));

/** Two or three meaningful words of a product title, for a test search. */
export function queryFromTitle(title: string): string | null {
  const words = title
    .replace(/[()[\];:|/\\"'+]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[,.-]+|[,.-]+$/g, ""))
    // Sizes and codes ("3x2,5", "100m", "5SL6116") are mostly digits; a site's search often misses them.
    .filter((w) => w.length >= 3 && (w.match(/\d/g)?.length ?? 0) * 2 < w.length);
  return words.length ? words.slice(0, 3).join(" ") : null;
}

function hostCount(fetcher: Fetcher, origin: string): number {
  return fetcher.counts.get(new URL(origin).hostname.replace(/^www\./, "")) ?? 0;
}

export async function profileSite(fetcher: Fetcher, site: SiteInput, now: () => number = Date.now): Promise<SiteProfile> {
  const started = now();
  const notes: string[] = [];
  const emptySignals: PageSignals = { vat: null, priceOnRequest: false, loginForPrice: false };
  const p: SiteProfile = {
    name: site.name ?? null,
    input: site.website,
    origin: normalizeSite(site.website),
    finalUrl: null,
    reachable: "unreachable",
    homepage: null,
    jsOnly: false,
    platform: "unknown",
    platformEvidence: [],
    robots: { sitemaps: 0, crawlDelaySec: null, rules: 0 },
    query: null,
    api: null,
    search: null,
    sitemap: { files: [], foundVia: null, pageUrls: 0, productUrls: 0, sample: [], truncated: false, errors: [] },
    product: null,
    signals: emptySignals,
    best: null,
    notes,
    requests: 0,
    ms: 0,
  };
  const done = () => {
    p.requests = p.origin ? hostCount(fetcher, p.origin) : 0;
    p.ms = now() - started;
    return p;
  };
  if (!p.origin) {
    notes.push("adresa site-ului nu e validă");
    return done();
  }

  // 1. Homepage + robots.txt.
  const home = await fetcher.get(p.origin + "/");
  p.homepage = { status: home.status, ms: home.ms, title: null, textChars: 0, error: home.error };
  if (home.error === "oprit de robots.txt") {
    p.reachable = "robots_disallow";
    notes.push("robots.txt nu permite accesul automat la site");
    return done();
  }
  if (isBlocked(home)) {
    p.reachable = "blocked";
    notes.push(`site protejat anti-bot (HTTP ${home.status})`);
    return done();
  }
  if (home.status < 200 || home.status >= 400) {
    notes.push(`homepage: ${home.error ?? `HTTP ${home.status}`}`);
    return done();
  }
  p.reachable = "ok";
  // Redirects (http → https, a different domain) decide the real origin.
  const origin = new URL(home.finalUrl).origin;
  p.finalUrl = home.finalUrl;
  if (origin !== p.origin) notes.push(`redirecționează la ${origin}`);
  p.origin = origin;

  const text = visibleText(home.text);
  p.homepage.title = meta(home.text, "og:site_name") ?? (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(home.text)?.[1]?.trim() ?? null);
  p.homepage.textChars = text.length;
  p.jsOnly = text.length < 400 && (home.text.match(/<script\b/gi)?.length ?? 0) >= 5;
  if (p.jsOnly) notes.push("pagina pare randată doar din JavaScript: fetch simplu nu vede produsele");

  const g = detectPlatform(home.text, home.headers);
  p.platform = g.platform;
  p.platformEvidence = g.evidence;
  p.signals = pageSignals(home.text);

  const robots = await fetcher.robotsFor(origin);
  p.robots = { sitemaps: robots.sitemaps.length, crawlDelaySec: robots.crawlDelaySec, rules: robots.rules.length };

  // 2. Sitemap → product URLs.
  const sm = await readSitemaps(fetcher, origin, robots.sitemaps);
  const productUrls = sm.productUrls.filter(looksLikeProductUrl);
  const candidates = productUrls.length ? productUrls : sm.productUrls;
  p.sitemap = { ...sm, productUrls: candidates.length, sample: candidates.slice(0, 3) };

  // 3. A product page from the sitemap: is there a readable price? Its title gives the test query.
  const tryProduct = async (url: string, from: "api" | "search" | "sitemap") => {
    const r = await fetcher.get(url);
    const info = r.status === 200 ? extractProduct(r.text) : null;
    const signals = r.status === 200 ? pageSignals(r.text) : emptySignals;
    const result = { url, from, status: r.status, info, signals };
    if (!p.product || (info?.price != null && p.product.info?.price == null)) p.product = result;
    return result;
  };
  if (candidates.length) {
    // From the middle of the list: the first entries are often categories or old pages.
    const picks = [candidates[Math.floor(candidates.length / 2)]!, candidates[Math.floor(candidates.length / 4)]!].filter((u, i, a) => a.indexOf(u) === i);
    for (const u of picks) {
      const r = await tryProduct(u, "sitemap");
      if (r.info?.price != null) break;
    }
  }

  const q = site.query?.trim() || (p.product?.info?.title ? queryFromTitle(p.product.info.title) : null);
  p.query = q ? { text: q, from: site.query?.trim() ? "input" : "sitemap_product" } : null;

  // 4. Platform API.
  const api = platformApi(p.platform, origin);
  if (api && q) {
    const r = await fetcher.get(api.url(q), { accept: "application/json" });
    const hits = r.status === 200 ? parseApiResponse(p.platform, origin, r.text) : null;
    p.api = {
      kind: api.kind,
      status: r.status,
      works: !!hits && hits.length > 0,
      hits: hits?.length ?? 0,
      priced: hits?.filter((h) => h.price !== null).length ?? 0,
      sample: (hits ?? []).slice(0, 3),
    };
    if (r.status === 0) notes.push(`API ${api.kind}: ${r.error}`);
  }

  // 5. Site search: OpenSearch, JSON-LD SearchAction, the search form, the platform's usual URL.
  let tpl: SearchTemplate | null = null;
  const os = openSearchHref(home.text, origin);
  if (os) {
    const r = await fetcher.get(os);
    const t = r.status === 200 ? parseOpenSearch(r.text, origin) : null;
    if (t) tpl = { template: t, source: "opensearch" };
  }
  tpl ??= searchFromHomepage(home.text, home.finalUrl, p.platform);
  if (tpl && q) {
    const r = await fetcher.get(fillTemplate(tpl.template, q));
    const links = r.status === 200 ? resultLinks(r.text, r.finalUrl, q) : [];
    const productLinks = links.filter((l) => looksLikeProductUrl(l.url));
    p.search = { ...tpl, status: r.status, works: productLinks.length > 0 || links.length >= 3, links: links.length, sample: (productLinks.length ? productLinks : links).slice(0, 3) };
    if (r.status === 0) notes.push(`căutare: ${r.error}`);
  } else if (tpl) {
    p.search = { ...tpl, status: 0, works: false, links: 0, sample: [] };
  }

  // 6. No priced product page yet: open one found by the API or the search.
  if (p.product?.info?.price == null) {
    const fromApi = p.api?.sample.find((h) => h.url)?.url;
    const fromSearch = p.search?.sample[0]?.url;
    if (fromApi) await tryProduct(fromApi, "api");
    else if (fromSearch) await tryProduct(fromSearch, "search");
  }

  // Verdict.
  const sig = p.product?.signals ?? emptySignals;
  const merged: PageSignals = {
    vat: sig.vat ?? p.signals.vat,
    priceOnRequest: sig.priceOnRequest || p.signals.priceOnRequest,
    loginForPrice: sig.loginForPrice || p.signals.loginForPrice,
  };
  p.signals = merged;
  const pagePriced = p.product?.info?.price != null;
  if (p.api?.works && p.api.priced > 0) p.best = "platform_api";
  else if (p.search?.works) p.best = "site_search";
  else if (p.sitemap.productUrls > 0) p.best = "sitemap";
  else p.best = "web_search";

  if (merged.loginForPrice) notes.push("prețurile par vizibile doar după autentificare");
  if (merged.priceOnRequest && !pagePriced) notes.push("„preț la cerere”: rămâne pe cerere de ofertă");
  if (p.product && !p.product.info) notes.push("pagina de produs n-are date structurate (JSON-LD/microdata): trebuie citire cu Claude");
  else if (p.product && !pagePriced) notes.push("pagina de produs are date structurate, dar fără preț");
  if (pagePriced && p.product?.info?.vatIncluded == null && !merged.vat) notes.push("nu se vede dacă prețul e cu sau fără TVA");
  if (!q) notes.push("niciun termen de test: adaugă `query` pentru acest site");
  if (p.best === "web_search") notes.push("nicio cale directă găsită: doar căutare web pe domeniu");
  if (sm.truncated) notes.push(`sitemap mare: citite doar ${sm.files.length} fișiere`);
  if (fold(p.homepage.title).includes("maintenance") || fold(text).includes("site in constructie")) notes.push("site în mentenanță / construcție");
  return done();
}
