/**
 * Codes that say exactly which transmission part a piece is, as catalogs write
 * them: chain "08B-1", belt "SPA 1250" or "5M 450", teeth "Z=17", bearing
 * "6205-2RS", oil seal "35x52x7". Used for what to type in a catalog
 * (adapters/ShopA_terms.ts) and for which product carries what was asked. Pure.
 */
import { fold } from "./html.ts";

/** Folded text with every code in one spelling: "08 B - 1" → "08b-1", "z 17" → "z=17", "35 x 52 x 7" → "35x52x7". */
export function plain(text: string): string {
  return fold(text)
    .replace(/[″”“„"]/g, '"')
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, "$1x")
    .replace(/\b(\d{2})\s?([abh])\s?-\s?(\d)\b/g, "$1$2-$3")
    .replace(/\bz\s*=?\s*0?(\d{1,3})\b/g, "z=$1")
    .replace(/\b(\d{1,3})\s*(?:de\s+)?dinti\b/g, "z=$1")
    .replace(/\b(sp[zabc]|xp[zabc]|\d{1,2}m|a?t\d{1,2}(?:[.,]5)?)\s*-?\s*(\d{3,5})\b/g, "$1 $2")
    .replace(/\b(\d{4,5})\s(2rs\d?|2z|zz|rs|c3)\b/g, "$1-$2")
    .replace(/\s+/g, " ")
    .trim();
}

export type Codes = {
  /** 08b-1, 32a-1, 12b-2; "08b" when the number of strands isn't said. */
  chain: string | null;
  teeth: number | null;
  /** Profile and length as the catalog writes them ("spa 1250", "5m 450"), and the width when said. */
  belt: { code: string; width: string | null } | null;
  /** Everything else with a number in it, longest first: "6205-2rs", "35x52x7", "1610". */
  other: string[];
};

const V_BELT = /(?<![\w-])((?:\d-)?(?:[sx]p[zabc]))\s(\d{3,5})(?!\d)/;
const CLASSIC = /(?<![\w-])([zabcde]x?)[\s-](\d{3,5})(?!\d)/;
const TIMING = /(?<![\w])(\d{1,2}m|a?t\d{1,2}(?:[.,]5)?)\s(\d{3,5})(?!\d)/;
/** The length first, as on the belt itself: "450-5M-15". */
const TIMING_BACK = /(?<![\w.,])(\d{3,5})[\s/-](\d{1,2}m|a?t\d{1,2}(?:[.,]5)?)(?![a-z\d])(?:[\s/-](\d{1,3})(?![\d.,]))?/;

export function codesOf(text: string): Codes {
  const t = plain(text);
  const chain = /(?<![\w])(\d{2}[abh](?:-\d)?)(?![a-z\d])/.exec(t)?.[1] ?? null;
  const z = /\bz=(\d{1,3})\b/.exec(t)?.[1];
  const isBelt = /\bcure/.test(t);
  let belt: Codes["belt"] = null;
  const v = V_BELT.exec(t) ?? (isBelt ? CLASSIC.exec(t) : null);
  const back = TIMING_BACK.exec(t);
  const fwd = TIMING.exec(t);
  const width = (after: string) => /^\s?[-x/]\s?(\d{1,3})(?![\d.,])/.exec(after)?.[1] ?? /\blat\w*\s*(?:de\s+)?(\d{1,3})(?![\d.,])/.exec(t)?.[1] ?? /(?<![\d.,])(\d{1,3})\s?mm\b/.exec(t)?.[1] ?? null;
  if (v) belt = { code: `${v[1]} ${v[2]}`, width: null };
  else if (back) belt = { code: `${back[2]} ${back[1]}`, width: back[3] ?? width("") };
  else if (fwd) belt = { code: `${fwd[1]} ${fwd[2]}`, width: width(t.slice(fwd.index + fwd[0].length)) };
  const other = chain || belt
    ? []
    : [...new Set((t.match(/(?<![\w.,/-])[a-z]{0,4}\d[\w.,/-]*/g) ?? []).map((c) => c.replace(/(?:mm|[.,/-])+$/, "")))]
        .filter((c) => c.length >= 4 && !/^z=?/.test(c) && !/^\d+(?:[.,]\d+)?(?:mm|cm|m|bar|kg|kw|v|w|buc|l)$/.test(c) && !/^\d+[.,]\d+$/.test(c))
        .sort((a, b) => b.length - a.length)
        .slice(0, 3);
  return { chain, teeth: z ? Number(z) : null, belt, other };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The codes to look for in a product's name; `codeFits` says whether it carries one, as a whole ("6205" isn't in "096205E"). */
export function codeList(text: string): string[] {
  const c = codesOf(text);
  return [...(c.chain ? [c.chain] : []), ...(c.teeth ? [`z=${c.teeth}`] : []), ...(c.belt ? [c.belt.code] : []), ...c.other.slice(0, 1)];
}

export const codeFits = (code: string, product: string): boolean =>
  new RegExp(`(?<![\\w-])${esc(code).replace(/ /g, "[ -]")}(?![a-z\\d])`).test(plain(product));
