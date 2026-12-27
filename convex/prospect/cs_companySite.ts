/**
 * Reads a company's own website for the activity summary: what it makes, who it
 * has worked with. Contact discovery (scrapeWebsite) looks for people and keeps
 * no text; this keeps the text, as evidence the summary can quote.
 *
 * Pure apart from the injected fetcher, so it's tested without a network.
 * Same limits as cs_html: plain fetch, JS-only sites yield little.
 */
import { fetchPage, htmlToText, type FetchedPage } from "./cs_html";

export type PageKind = "home" | "references" | "products" | "about" | "other";

export interface CompanyPage {
  url: string;
  kind: PageKind;
  title: string | null;
  text: string;
}

export interface CompanySiteResult {
  /** False when the homepage couldn't be fetched at all. */
  reachable: boolean;
  /** Where the site actually lives after redirects. */
  origin: string | null;
  pages: CompanyPage[];
}

export interface CompanySiteOptions {
  paths: string[];
  maxPages: number;
  maxCharsPerPage: number;
  fetcher?: (url: string) => Promise<FetchedPage | null>;
}

export const DEFAULT_COMPANY_PATHS = [
  "/produse", "/servicii", "/portofoliu", "/proiecte", "/referinte", "/clienti", "/parteneri",
  "/despre-noi", "/despre", "/about", "/products", "/services", "/references", "/projects",
];
export const DEFAULT_MAX_COMPANY_PAGES = 8;
export const DEFAULT_COMPANY_PAGE_CHARS = 6000;

/** Below this, a page has nothing worth quoting (except the homepage, kept regardless). */
const MIN_PAGE_CHARS = 200;
/** A shop can have hundreds of product links: keep a mix instead of 8 product pages. */
const MAX_PER_KIND = 3;
/** Each miss can take a 12 s timeout: a slow or broken site mustn't stall the run. */
const MAX_FETCHES = 24;

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const KIND_HINTS: Array<[PageKind, RegExp]> = [
  ["references", /referint|referenc|client|portofoli|portfolio|proiect|project|lucrari|parteneri|partner|studii-de-caz|case-stud/],
  ["products", /produs|product|servicii|service|solutii|solution|capabilit|echipament|utilaj|catalog|gama\b/],
  ["about", /despre|about|compani|company|istoric|history|certific|calitate|quality/],
];

const SKIP_LINK = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?)(\?|$)|\/(cos|cart|checkout|login|cont|account|wp-admin|wp-login|feed|tag|autor|author|blog|stiri|noutati|news)(\/|$)|^(mailto|tel|javascript):/i;

export function classifyPage(url: string, anchorText = ""): PageKind {
  let path = url;
  try { path = new URL(url).pathname; } catch { /* a bare path is fine */ }
  const hay = fold(`${path} ${anchorText}`);
  return KIND_HINTS.find(([, re]) => re.test(hay))?.[0] ?? "other";
}

/** Same-site links, classified. Pages named after a product ("/ro/mondial-ulei") match no hint, so "other" is kept too, last in line. */
export function companyLinks(html: string, baseUrl: string): Array<{ url: string; kind: PageKind }> {
  const base = new URL(baseUrl);
  const bare = (h: string) => h.replace(/^www\./, "");
  const out = new Map<string, PageKind>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1]!;
    if (SKIP_LINK.test(href)) continue;
    let u: URL;
    try { u = new URL(href, base); } catch { continue; }
    if (bare(u.hostname) !== bare(base.hostname)) continue;
    u.hash = "";
    const text = m[2]!.replace(/<[^>]+>/g, " ");
    const kind = classifyPage(u.toString(), text);
    const key = u.toString().replace(/\/$/, "");
    if (!out.has(key)) out.set(key, kind);
  }
  return [...out].map(([url, kind]) => ({ url, kind }));
}

/** Names in logo grids: many sites show clients only as images. */
export function imageTexts(html: string): string[] {
  const seen = new Map<string, string>();
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    for (const a of m[0].matchAll(/\b(?:alt|title)=["']([^"']{3,80})["']/gi)) {
      const text = a[1]!.replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
      // File names and generic words aren't names.
      if (/\.(png|jpe?g|gif|webp|svg)$/i.test(text) || /^(logo|image|imagine|icon|banner|slide|poza|foto|photo)\b[\s\d_-]*$/i.test(text)) continue;
      if (!seen.has(text.toLowerCase())) seen.set(text.toLowerCase(), text);
    }
  }
  return [...seen.values()];
}

function pageTitle(html: string): string | null {
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const text = t ? htmlToText(t).replace(/\s+/g, " ").trim() : "";
  return text ? text.slice(0, 200) : null;
}

/** Readable text of a page, without menus and footers, plus its image names. */
export function pageText(html: string, maxChars: number): string {
  const body = html.replace(/<(nav|footer)\b[\s\S]*?<\/\1>/gi, " ");
  const images = imageTexts(body);
  const text = htmlToText(body);
  // Image names go first: on a logo page they are the content, and the cap mustn't cut them off.
  const head = images.length ? `Images on this page: ${images.join("; ")}\n` : "";
  return (head + text).slice(0, maxChars);
}

/** Home first, then at most MAX_PER_KIND of each kind (references first), then whatever fits. */
export function pickPages(candidates: Array<{ url: string; kind: PageKind }>, max: number): Array<{ url: string; kind: PageKind }> {
  const order: PageKind[] = ["references", "products", "about"];
  // Shorter paths are category pages; long ones are single products or posts.
  const depth = (u: string) => { try { return new URL(u).pathname.split("/").filter(Boolean).length; } catch { return 9; } };
  const sorted = [...candidates].sort((a, b) => depth(a.url) - depth(b.url) || a.url.length - b.url.length);
  const picked: Array<{ url: string; kind: PageKind }> = [];
  for (const kind of order) picked.push(...sorted.filter((c) => c.kind === kind).slice(0, MAX_PER_KIND));
  for (const c of sorted) if (!picked.includes(c)) picked.push(c);
  return picked.slice(0, max);
}

export async function readCompanySite(domain: string, opts: CompanySiteOptions): Promise<CompanySiteResult> {
  const fetcher = opts.fetcher ?? fetchPage;
  const home =
    (await fetcher(`https://${domain}`)) ??
    (await fetcher(`https://www.${domain}`)) ??
    (await fetcher(`http://${domain}`));
  if (!home) return { reachable: false, origin: null, pages: [] };

  const origin = new URL(home.url).origin;
  const homeText = pageText(home.html, opts.maxCharsPerPage);
  const pages: CompanyPage[] = [{ url: home.url, kind: "home", title: pageTitle(home.html), text: homeText }];

  // Sites that redirect to /ro/ keep their pages under it: /produse is a 404, /ro/produse isn't.
  const locale = new URL(home.url).pathname.match(/^\/[a-z]{2}(?=\/|$)/)?.[0] ?? "";
  const fromConfig = opts.paths
    .filter((p) => p && p !== "/")
    .map((p) => ({ url: `${origin}${locale}${p}`, kind: classifyPage(p) }));

  const norm = (u: string) => u.replace(/\/$/, "");
  const tried = new Set([norm(home.url)]);
  const texts = new Set([homeText]);
  let fetches = 0;

  // Fetch in priority order; a miss (404, soft 404, thin page) lets the next candidate in.
  const crawl = async (candidates: Array<{ url: string; kind: PageKind }>): Promise<Array<{ url: string; kind: PageKind }>> => {
    const found: Array<{ url: string; kind: PageKind }> = [];
    const fresh = candidates.filter((c, i) => !tried.has(norm(c.url)) && candidates.findIndex((o) => norm(o.url) === norm(c.url)) === i);
    for (const c of pickPages(fresh, fresh.length)) {
      if (pages.length >= opts.maxPages || fetches >= MAX_FETCHES) break;
      tried.add(norm(c.url));
      fetches++;
      const page = await fetcher(c.url);
      if (!page) continue;
      const text = pageText(page.html, opts.maxCharsPerPage);
      // Soft 404s return the homepage for any path; redirects can land on a page we have.
      if (text.length < MIN_PAGE_CHARS || texts.has(text)) continue;
      if (pages.some((p) => norm(p.url) === norm(page.url))) continue;
      texts.add(text);
      pages.push({ url: page.url, kind: c.kind, title: pageTitle(page.html), text });
      found.push(...companyLinks(page.html, page.url));
    }
    return found;
  };

  const inner = await crawl([...companyLinks(home.html, home.url), ...fromConfig]);
  // One more hop: some menus only appear on inner pages.
  await crawl(inner);

  return { reachable: true, origin, pages };
}
