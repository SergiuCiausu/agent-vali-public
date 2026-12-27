/**
 * Plain-fetch website reader for source #1 (company website scrape).
 *
 * The plan names Playwright, but Convex actions can't launch a browser, and
 * most Romanian SME sites are server-rendered. So: fetch the HTML, strip it to
 * text, and pull mailto:/tel: links plus regex matches. JS-only sites yield
 * little; that's logged as a miss, not an error.
 */

import { isPublicWebUrl } from "../../packages/prospect/core/web_url";

const TIMEOUT_MS = 12_000;
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 5;
const UA = "Mozilla/5.0 (compatible; LeadScout/0.3; contact discovery)";

export interface FetchedPage {
  url: string;
  status: number;
  html: string;
}

export async function fetchPage(url: string): Promise<FetchedPage | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // Addresses come from scraped pages and AI answers, and a public site can
    // redirect anywhere, so every hop is checked rather than only the first.
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isPublicWebUrl(current)) return null;
      const resp = await fetch(current, {
        headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
        redirect: "manual",
        signal: ctrl.signal,
      });
      const next = resp.status >= 300 && resp.status < 400 ? resp.headers.get("location") : null;
      if (next) {
        current = new URL(next, current).toString();
        continue;
      }
      const type = resp.headers.get("content-type") ?? "";
      if (!resp.ok || !type.includes("html")) return null;
      const buf = await resp.arrayBuffer();
      const html = new TextDecoder("utf-8").decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf);
      return { url: current, status: resp.status, html };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  icirc: "î", Icirc: "Î", acirc: "â", Acirc: "Â", abreve: "ă", Abreve: "Ă",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name] ?? m);
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\r]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
// Romanian numbers: +40 / 0040 / 0 followed by 9 digits, with spaces, dots or dashes.
const PHONE_RE = /(?:\+40|0040|\b0)[\s.\-/]*(?:\d[\s.\-/]*){8}\d\b/g;
const BAD_EMAIL_TAIL = /\.(png|jpe?g|gif|webp|svg|css|js)$/i;

export function extractEmails(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/mailto:([^"'?>\s]+)/gi)) found.add(decodeURIComponent(m[1]!).toLowerCase());
  for (const m of decodeEntities(html).matchAll(EMAIL_RE)) found.add(m[0].toLowerCase());
  return [...found].filter(e => !BAD_EMAIL_TAIL.test(e) && !e.includes("example.") && !e.startsWith("wght@"));
}

export function toE164RO(raw: string): string | null {
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("0040")) d = `+40${d.slice(4)}`;
  else if (d.startsWith("40") && d.length === 11) d = `+${d}`;
  else if (d.startsWith("0") && d.length === 10) d = `+40${d.slice(1)}`;
  return /^\+40\d{9}$/.test(d) ? d : null;
}

export function extractPhones(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/tel:([^"'>\s]+)/gi)) {
    const p = toE164RO(decodeURIComponent(m[1]!));
    if (p) found.add(p);
  }
  for (const m of htmlToText(html).matchAll(PHONE_RE)) {
    const p = toE164RO(m[0]);
    if (p) found.add(p);
  }
  return [...found];
}

const PAGE_HINT = /contact|despre|about|echip|team|cariere|career|conducere|management|organigram/i;

/** Same-site links whose URL or anchor text looks like a contact/team page. */
export function contactLinks(html: string, baseUrl: string): string[] {
  const base = new URL(baseUrl);
  const out = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1]!;
    const text = m[2]!.replace(/<[^>]+>/g, " ");
    if (!PAGE_HINT.test(href) && !PAGE_HINT.test(text)) continue;
    try {
      const u = new URL(href, base);
      if (u.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = "";
      out.add(u.toString());
    } catch {
      // ignore malformed hrefs
    }
  }
  return [...out];
}
