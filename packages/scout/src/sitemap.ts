/**
 * Sitemaps (web-scout-plan.md §2, method 3): robots.txt Sitemap: lines or
 * the usual paths, indexes followed (product sitemaps first), .gz opened.
 */
import { gunzipSync } from "fflate";
import { decodeEntities } from "./html.ts";
import { decode, type Fetcher } from "./fetcher.ts";
import { looksLikeProductUrl } from "./search.ts";

export type ParsedSitemap = { kind: "index" | "urlset" | "unknown"; locs: string[] };

export function sitemapText(bytes: Uint8Array, contentType: string): string {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      return decode(gunzipSync(bytes), "application/xml");
    } catch {
      return "";
    }
  }
  return decode(bytes, contentType);
}

export function parseSitemap(xml: string): ParsedSitemap {
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decodeEntities(m[1]!.trim())).filter(Boolean);
  const kind = /<sitemapindex\b/i.test(xml) ? "index" : /<urlset\b/i.test(xml) ? "urlset" : "unknown";
  return { kind, locs };
}

const DEFAULT_PATHS = ["/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml", "/sitemap/sitemap.xml"];

/** Child sitemaps most likely to hold products come first. */
export function childPriority(url: string): number {
  const u = url.toLowerCase();
  if (/product|produs|produse|catalog/.test(u)) return 0;
  if (/categor|taxonomy|post|page|blog|tag|author|image|video|news|brand|manufacturer/.test(u)) return 2;
  return 1;
}

export type SitemapReport = {
  /** Sitemap files read. */
  files: string[];
  /** Where the first sitemap was found. */
  foundVia: "robots" | "default" | null;
  pageUrls: number;
  productUrls: string[];
  /** More files existed than we read. */
  truncated: boolean;
  errors: string[];
};

export async function readSitemaps(fetcher: Fetcher, origin: string, fromRobots: string[], maxFiles = 8): Promise<SitemapReport> {
  const report: SitemapReport = { files: [], foundVia: null, pageUrls: 0, productUrls: [], truncated: false, errors: [] };
  const loaded = new Map<string, ParsedSitemap | null>();
  const load = async (url: string): Promise<ParsedSitemap | null> => {
    if (loaded.has(url)) return loaded.get(url)!;
    const r = await fetcher.get(url);
    const parsed = r.status === 200 ? parseSitemap(sitemapText(r.bytes, r.contentType)) : null;
    const ok = parsed && parsed.kind !== "unknown" ? parsed : null;
    if (!ok) report.errors.push(`${url}: ${r.status === 200 ? "nu e sitemap" : (r.error ?? r.status)}`);
    loaded.set(url, ok);
    return ok;
  };

  // Where to start: robots.txt's Sitemap: lines, else the first usual path that answers.
  let roots = fromRobots.filter((u) => u.startsWith("http"));
  if (roots.length) report.foundVia = "robots";
  else {
    for (const p of DEFAULT_PATHS) {
      if (await load(origin + p)) {
        roots = [origin + p];
        report.foundVia = "default";
        report.errors = [];
        break;
      }
    }
  }

  const products = new Set<string>();
  const queue = [...roots];
  const seen = new Set<string>();
  while (queue.length) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    if (report.files.length >= maxFiles) {
      report.truncated = true;
      break;
    }
    seen.add(url);
    const parsed = await load(url);
    if (!parsed) continue;
    report.files.push(url);
    if (parsed.kind === "index") {
      queue.unshift(...parsed.locs.filter((l) => !seen.has(l)).sort((a, b) => childPriority(a) - childPriority(b)));
    } else {
      report.pageUrls += parsed.locs.length;
      const productFile = childPriority(url) === 0;
      for (const l of parsed.locs) if (productFile || looksLikeProductUrl(l)) products.add(l);
    }
  }
  // Not found anywhere: the misses on the usual paths are expected, keep only a couple.
  if (!report.foundVia) report.errors = report.errors.slice(0, 2);
  report.productUrls = [...products];
  return report;
}
