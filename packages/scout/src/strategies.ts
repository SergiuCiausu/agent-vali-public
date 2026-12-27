/**
 * The four ways to find candidates on a site (web-scout-plan.md §2). Each
 * returns product URLs (with a price when the platform API gives one); the
 * pages are read afterwards by find.ts.
 */
import type { DomainSearcher } from "./ai.ts";
import type { Fetcher } from "./fetcher.ts";
import type { Candidate } from "./find.ts";
import { canonSizes, fold } from "./html.ts";
import { parseApiResponse, platformApi, type Platform } from "./platform.ts";
import { fillTemplate, looksLikeProductUrl, resultLinks } from "./search.ts";
import { readSitemaps } from "./sitemap.ts";

export type StrategyResult = { candidates: Candidate[]; error: string | null; note?: string };

export async function viaPlatformApi(fetcher: Fetcher, origin: string, platform: Platform, q: string): Promise<StrategyResult> {
  const api = platformApi(platform, origin);
  if (!api) return { candidates: [], error: "platforma n-are API public" };
  const r = await fetcher.get(api.url(q), { accept: "application/json" });
  if (r.status !== 200) return { candidates: [], error: r.error ?? `HTTP ${r.status}` };
  const hits = parseApiResponse(platform, origin, r.text);
  if (!hits) return { candidates: [], error: "răspuns API neașteptat" };
  return {
    candidates: hits
      .filter((h) => h.url)
      .map((h) => ({ url: h.url!, title: h.title || null, strategy: "platform_api" as const, price: h.price, currency: h.currency, sku: h.sku })),
    error: null,
  };
}

export async function viaSiteSearch(fetcher: Fetcher, template: string, q: string): Promise<StrategyResult> {
  const r = await fetcher.get(fillTemplate(template, q));
  if (r.status !== 200) return { candidates: [], error: r.error ?? `HTTP ${r.status}` };
  const links = resultLinks(r.text, r.finalUrl, q);
  const products = links.filter((l) => looksLikeProductUrl(l.url));
  // Themes whose product URLs don't look like products: fall back to the best-matching links.
  const use = products.length ? products : links.filter((l) => l.hits >= 2);
  return { candidates: use.map((l) => ({ url: l.url, title: l.text || null, strategy: "site_search" as const })), error: null };
}

/** Tokens of a URL's path, for matching against the query: "cablu-nyy-j-3x2-5" → cablu nyy j 3x2 5. */
export function slugTokens(url: string): string[] {
  let path: string;
  try {
    path = decodeURIComponent(new URL(url).pathname);
  } catch {
    path = url;
  }
  return canonSizes(fold(path)).split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Sitemap product URLs ranked by how many of the query's words their slug
 * has. Numbers must match exactly ("3x2" ≠ "3x1"); words may be prefixes
 * ("cablu" matches "cabluri"). URLs with under half the words are dropped.
 */
export function rankBySlug(urls: string[], q: string, limit = 20): { url: string; score: number }[] {
  const words = [...new Set(canonSizes(fold(q)).split(/[^a-z0-9]+/).filter((w) => w.length >= 1))];
  if (!words.length) return [];
  const need = Math.max(1, Math.ceil(words.length / 2));
  const out: { url: string; score: number }[] = [];
  for (const url of urls) {
    const tokens = slugTokens(url);
    let score = 0;
    for (const w of words) {
      const numeric = /\d/.test(w);
      if (tokens.includes(w)) score += 1;
      else if (!numeric && w.length >= 4 && tokens.some((t) => t.startsWith(w) || (t.length >= 4 && w.startsWith(t)))) score += 0.7;
    }
    if (score >= need) out.push({ url, score });
  }
  // Best score first, then the shorter slug (less likely an accessory or a bundle).
  return out.sort((a, b) => b.score - a.score || slugTokens(a.url).length - slugTokens(b.url).length).slice(0, limit);
}

/** Big shops split products over dozens of files; the first read is slow (1 file/s), then cached. */
export async function viaSitemap(fetcher: Fetcher, origin: string, robotsSitemaps: string[], q: string, maxFiles = 60): Promise<StrategyResult> {
  const sm = await readSitemaps(fetcher, origin, robotsSitemaps, maxFiles);
  if (!sm.foundVia) return { candidates: [], error: "niciun sitemap" };
  const ranked = rankBySlug(sm.productUrls, q);
  return {
    candidates: ranked.map((r) => ({ url: r.url, title: null, strategy: "sitemap" as const })),
    error: null,
    note: `${sm.productUrls.length} produse în ${sm.files.length} fișiere${sm.truncated ? " (sitemap citit parțial)" : ""}`,
  };
}

export async function viaWebSearch(searcher: DomainSearcher | null | undefined, origin: string, q: string): Promise<StrategyResult> {
  if (!searcher) return { candidates: [], error: "căutarea web cu AI e oprită" };
  try {
    const hits = await searcher.search({ domain: new URL(origin).hostname, query: q });
    const products = hits.filter((h) => looksLikeProductUrl(h.url));
    return { candidates: (products.length ? products : hits).map((h) => ({ url: h.url, title: h.title, strategy: "web_search" as const })), error: null };
  } catch (e) {
    return { candidates: [], error: e instanceof Error ? e.message.slice(0, 160) : String(e) };
  }
}
