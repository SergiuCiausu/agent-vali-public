/**
 * Small, regex-based HTML helpers. Good enough for reading tags and
 * attributes off supplier pages; no DOM, so it runs in Convex too.
 */

/** Lowercase, no diacritics (ă â î ș ț and the cedilla forms), single spaces. */
export function fold(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[şș]/gi, "s")
    .replace(/[ţț]/gi, "t")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Sizes written one way: "3x2,5", "3 x 2.5", "3-x-2-5" (a URL slug) all
 * become "3x2p5"; "2,5 mm" becomes "2p5 mm". Run on folded text, before
 * splitting into words, so a size stays one word.
 */
export function canonSizes(folded: string): string {
  // A hyphen is a decimal point only in a slug like "2-5" or "3x2-5" (small number, one decimal),
  // never in "1000-3". "3x2, 5" (a title typed with a space after the comma) is 3x2,5 too.
  const n = String.raw`(\d+)(?:[.,]\s?(\d{1,2})(?!\d)|(?<=(?:^|[^\d])\d{1,2})-(\d)(?!\d))?`;
  return folded
    .replace(new RegExp(String.raw`\b${n}[\s-]*x[\s-]*${n}`, "g"), (_m, a, ad1, ad2, b, bd1, bd2) => {
      const da = ad1 ?? ad2;
      const db = bd1 ?? bd2;
      return `${a}${da ? `p${da}` : ""}x${b}${db ? `p${db}` : ""}`;
    })
    .replace(/\b(\d+)[.,](\d{1,2})\b/g, "$1p$2");
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Visible text: scripts, styles and tags removed, entities decoded. */
export function visibleText(html: string): string {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** Attributes of one start tag, names lowercased, values decoded. */
export function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const body = tag.replace(/^<\s*[\w:-]+/, "").replace(/\/?>$/, "");
  const re = /([\w:@.-]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (let m; (m = re.exec(body)); ) {
    const name = m[1]!.toLowerCase();
    if (!(name in out)) out[name] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? "");
  }
  return out;
}

/** Every start tag with this name, with its attributes. */
export function tags(html: string, name: string): Record<string, string>[] {
  const re = new RegExp(`<${name}\\b[^>]*>`, "gi");
  return [...html.matchAll(re)].map((m) => attrs(m[0]));
}

/** The `content` of `<meta property|name="key">`, first one. */
export function meta(html: string, key: string): string | null {
  const k = key.toLowerCase();
  for (const a of tags(html, "meta")) {
    if ((a.property ?? a.name ?? a.itemprop ?? "").toLowerCase() === k && a.content) return a.content.trim();
  }
  return null;
}

export function absolute(href: string, base: string): string | null {
  try {
    const u = new URL(href.trim(), base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Same site, ignoring "www." */
export function sameHost(a: string, b: string): boolean {
  try {
    const h = (u: string) => new URL(u).hostname.replace(/^www\./, "");
    return h(a) === h(b);
  } catch {
    return false;
  }
}
