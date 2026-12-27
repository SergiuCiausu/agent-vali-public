/**
 * Finding a site's own search (web-scout-plan.md §2, method 2) and reading
 * product links off its result page. A template has "{q}" where the
 * encoded query goes.
 */
import { absolute, attrs, decodeEntities, fold, sameHost, tags, visibleText } from "./html.ts";
import { hasType, jsonLdNodes } from "./extract.ts";
import type { Platform } from "./platform.ts";

export type SearchTemplate = { template: string; source: "opensearch" | "jsonld" | "form" | "platform" };

export function fillTemplate(template: string, q: string): string {
  return template.replace("{q}", encodeURIComponent(q));
}

/** `<link rel="search" type="application/opensearchdescription+xml">` href, if any. */
export function openSearchHref(html: string, base: string): string | null {
  for (const a of tags(html, "link")) {
    if ((a.rel ?? "").toLowerCase().includes("search") && /opensearch/i.test(a.type ?? "") && a.href) return absolute(a.href, base);
  }
  return null;
}

/** The HTML result URL from an OpenSearch description. */
export function parseOpenSearch(xml: string, base: string): string | null {
  for (const m of xml.matchAll(/<Url\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if (a.type && !/html/i.test(a.type)) continue;
    if (a.template?.includes("{searchTerms}")) {
      const t = absolute(a.template.replace(/\{searchTerms\}/g, "__Q__").replace(/\{[^}]*\?\}/g, ""), base);
      if (t) return t.replace("__Q__", "{q}");
    }
  }
  return null;
}

/** schema.org WebSite → potentialAction SearchAction → target urlTemplate. */
export function jsonLdSearch(html: string, base: string): string | null {
  for (const n of jsonLdNodes(html)) {
    const actions = n.potentialAction;
    for (const a of Array.isArray(actions) ? actions : [actions]) {
      if (!a || typeof a !== "object" || Array.isArray(a) || !hasType(a, "SearchAction")) continue;
      const target = a.target;
      const tpl = typeof target === "string" ? target : target && typeof target === "object" && !Array.isArray(target) ? target.urlTemplate : null;
      if (typeof tpl !== "string") continue;
      const field = /\{([\w-]+)\}/.exec(tpl)?.[1];
      if (!field) continue;
      const t = absolute(tpl.replace(`{${field}}`, "__Q__"), base);
      if (t) return t.replace("__Q__", "{q}");
    }
  }
  return null;
}

const QUERY_NAMES = new Set(["q", "s", "search", "search_query", "searchword", "keyword", "keywords", "query", "term", "text", "cautare", "c", "k", "filter_name"]);

/** A GET search form on the page: action + hidden fields + the text field. */
export function formSearch(html: string, base: string): string | null {
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  const scored: { tpl: string; score: number }[] = [];
  for (const f of forms) {
    const fa = attrs(/<form\b[^>]*>/i.exec(f)![0]);
    if ((fa.method ?? "get").toLowerCase() !== "get") continue;
    const inputs = tags(f, "input");
    const text = inputs.find((i) => (i.type ?? "text").toLowerCase() === "search") ?? inputs.find((i) => QUERY_NAMES.has((i.name ?? "").toLowerCase()) && /^(text|search)?$/i.test(i.type ?? ""));
    if (!text?.name) continue;
    const action = absolute(fa.action || base, base);
    if (!action || !sameHost(action, base)) continue;
    const u = new URL(action);
    for (const i of inputs) {
      if ((i.type ?? "").toLowerCase() === "hidden" && i.name && i.name !== text.name) u.searchParams.set(i.name, i.value ?? "");
    }
    u.searchParams.set(text.name, "__Q__");
    let score = 0;
    if ((text.type ?? "").toLowerCase() === "search") score += 2;
    if (/search|cauta|cautare/i.test(`${fa.action ?? ""} ${fa.class ?? ""} ${fa.id ?? ""} ${fa.role ?? ""}`)) score += 2;
    if (/newsletter|login|subscribe/i.test(f)) score -= 3;
    scored.push({ tpl: u.toString().replace("__Q__", "{q}"), score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score >= 0 ? scored[0].tpl : null;
}

/** What each platform's search page usually is, when the page didn't say. */
export function platformSearch(platform: Platform, origin: string): string | null {
  switch (platform) {
    case "shopify":
      return `${origin}/search?q={q}&type=product`;
    case "woocommerce":
      return `${origin}/?s={q}&post_type=product`;
    case "magento":
      return `${origin}/catalogsearch/result/?q={q}`;
    case "prestashop":
      return `${origin}/index.php?controller=search&s={q}`;
    case "opencart":
      return `${origin}/index.php?route=product/search&search={q}`;
    case "wordpress":
      return `${origin}/?s={q}`;
    default:
      return null;
  }
}

/** The search template from the homepage alone (OpenSearch needs a fetch; see profile.ts). */
export function searchFromHomepage(html: string, base: string, platform: Platform): SearchTemplate | null {
  const j = jsonLdSearch(html, base);
  if (j) return { template: j, source: "jsonld" };
  const f = formSearch(html, base);
  if (f) return { template: f, source: "form" };
  const p = platformSearch(platform, new URL(base).origin);
  if (p) return { template: p, source: "platform" };
  return null;
}

const NOT_PRODUCT = /\/(cart|cos|checkout|account|cont|contul-meu|my-account|login|autentificare|register|wishlist|favorite|compare|contact|blog|stiri|news|despre|about|termeni|politica|gdpr|cookies?|faq|search|cautare|tag|brand|marca|producator|page)(\/|$|\?)|\.(jpe?g|png|gif|webp|svg|pdf|css|js)(\?|$)|[?&](s|q|search|controller=search)=|#/i;

/** URL shapes that are usually a single product page. */
export function looksLikeProductUrl(url: string): boolean {
  if (NOT_PRODUCT.test(url)) return false;
  let path: string;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    return false;
  }
  return (
    /\/(produs|produse|product|products|p|pd|item|articol)\/[^/]+/.test(path) ||
    /-p\d+(\.html?)?$|\/p\d+[-/]|[-_]\d{3,}(\.html?)?$|\.html?$/.test(path) ||
    /^\/[^/]+\/[^/]+-[^/]+-[^/]+\/?$/.test(path)
  );
}

export type LinkHit = { url: string; text: string; hits: number };

/**
 * Same-site links on a result page whose text or URL contains the
 * query's words, best first. Generic: works without knowing the theme.
 */
export function resultLinks(html: string, base: string, q: string): LinkHit[] {
  const words = fold(q).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const seen = new Map<string, LinkHit>();
  for (const m of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
    const a = attrs(/<a\b[^>]*>/i.exec(m[0])![0]);
    const url = a.href ? absolute(a.href, base) : null;
    if (!url || !sameHost(url, base) || NOT_PRODUCT.test(url)) continue;
    const clean = url.split("#")[0]!;
    const text = (decodeEntities(a.title ?? "") + " " + visibleText(m[1]!)).trim();
    const hay = fold(`${text} ${decodeURIComponent(new URL(clean).pathname).replace(/[-_/]/g, " ")}`);
    const hits = words.filter((w) => hay.includes(w)).length;
    if (!hits) continue;
    const prev = seen.get(clean);
    if (!prev || hits > prev.hits || (hits === prev.hits && text.length > prev.text.length)) seen.set(clean, { url: clean, text: text.slice(0, 160), hits });
  }
  return [...seen.values()].sort((a, b) => b.hits - a.hits || Number(looksLikeProductUrl(b.url)) - Number(looksLikeProductUrl(a.url)));
}
