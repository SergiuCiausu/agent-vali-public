/**
 * Technical specs read out of a product name or a piece's description, so
 * a 3x1,5 cable never passes for a 3x2,5 one (web-scout-plan.md §2
 * "Matching"). Pure. Values are normalised: "2,5" → "2p5", kW → W.
 */
import { canonSizes, fold } from "./html.ts";

/** Dimensions where different values mean a different product. */
export type Dim = "size" | "mm2" | "amps" | "watts" | "poles" | "ip" | "dn" | "thread" | "curve";

export type Specs = { values: Partial<Record<Dim, Set<string>>>; codes: Set<string> };

function add(s: Specs, d: Dim, v: string) {
  (s.values[d] ??= new Set()).add(v);
}

const num = (s: string) => s.replace("p", ".");
const fmt = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", "p");

/** Words that look like codes but are units, sizes or common words. */
const NOT_CODE = /^(\d+(p\d+)?(x\d+(p\d+)?)+|\d+(p\d+)?(mm2?|mmp|cm|m|kg|v|kv|w|kw|a|ma|bar|hz|l|buc)|ip\d\d|dn\d+|m\d+|[bcd]\d+|\d+p|\d+)$/;

export function readSpecs(text: string | null | undefined): Specs {
  const s: Specs = { values: {}, codes: new Set() };
  // "mm²" folds to "mm2"; "x" between numbers is kept by canonSizes.
  const t = canonSizes(fold(text).replace(/²/g, "2"));

  for (const m of t.matchAll(/\b(\d+(?:p\d+)?(?:x\d+(?:p\d+)?)+)(?![\dp])/g)) add(s, "size", m[1]!);
  // A single cross-section ("FY 6 mm²", "2,5 mmp"), when not part of NxM.
  for (const m of t.matchAll(/(?<![x\d])\b(\d+(?:p\d+)?)\s*(?:mm2|mmp)\b/g)) add(s, "mm2", m[1]!);
  for (const m of t.matchAll(/\b(\d+(?:p\d+)?)\s*a\b/g)) add(s, "amps", m[1]!);
  for (const m of t.matchAll(/\b(\d+(?:p\d+)?)\s*(kw|w)\b/g)) add(s, "watts", fmt(Number(num(m[1]!)) * (m[2] === "kw" ? 1000 : 1)));
  for (const m of t.matchAll(/\b([1-4])\s*p(?:\s*\+\s*n|n)?\b/g)) add(s, "poles", m[0].replace(/\s+/g, ""));
  for (const m of t.matchAll(/\bip\s*(\d{2})\b/g)) add(s, "ip", m[1]!);
  for (const m of t.matchAll(/\bdn\s*(\d+)\b/g)) add(s, "dn", m[1]!);
  for (const m of t.matchAll(/\bm(\d{1,2})(?:x\d+)?\b/g)) add(s, "thread", m[1]!);
  // Breakers: "C16", "curba C".
  for (const m of t.matchAll(/\b([bcd])(\d{1,3})\b/g)) {
    add(s, "curve", m[1]!);
    add(s, "amps", m[2]!);
  }
  for (const m of t.matchAll(/\bcurb[ae]\s*([bcd])\b/g)) add(s, "curve", m[1]!);

  // Product codes: letters and digits mixed, 4+ characters ("5sl6116", "trs3x2p5", "nyy-j" is a type, not a code).
  for (const w of t.split(/[^a-z0-9]+/)) {
    if (w.length >= 4 && /\d/.test(w) && /[a-z]/.test(w) && !NOT_CODE.test(w)) s.codes.add(w);
  }
  return s;
}

/** Dimensions both sides state, with no value in common. */
export function conflicts(piece: Specs, find: Specs): Dim[] {
  const out: Dim[] = [];
  for (const d of Object.keys(piece.values) as Dim[]) {
    const a = piece.values[d]!;
    const b = find.values[d];
    if (!b || !b.size) continue;
    if (![...a].some((v) => b.has(v))) out.push(d);
  }
  return out;
}

/** How many of the piece's stated dimensions the find states with the same value. */
export function matchedDims(piece: Specs, find: Specs): { matched: number; stated: number } {
  let matched = 0;
  const dims = Object.keys(piece.values) as Dim[];
  for (const d of dims) {
    const b = find.values[d];
    if (b && [...piece.values[d]!].some((v) => b.has(v))) matched++;
  }
  return { matched, stated: dims.length };
}
