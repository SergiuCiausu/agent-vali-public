/**
 * The sizes a piece states, as they appear in a catalog's product names:
 * `1/8" … 6 mm` ↔ "QSW-1/8-6". Catalog names carry sizes without units, so this
 * only ranks products; it never says two products are the same (match.ts does).
 */
import { fold } from "./html.ts";

/** The numbers in a name; an inch size keeps its mark (`6"`), so it isn't read as 6 mm. */
const numbers = (s: string) => (s.match(/\d+(?:\s+\d+\/\d+|[/.,]\d+)?"?/g) ?? []).map((n) => n.replace(",", ".").replace(/\s+/g, " "));

/** The numbers with a meaning of size: thread fractions, and numbers next to a unit, DN, G, R, M or ×. */
export function pieceSizes(text: string): string[] {
  const t = fold(text).replace(/[″”“„]/g, '"');
  const out = new Set<string>();
  for (const m of t.matchAll(/(?<![\w/.,])(\d+\/\d+)(?![\w/])/g)) out.add(m[1]!);
  for (const m of t.matchAll(/(?<![\w/.,])(\d+(?:[.,]\d+)?)\s*(mm2?|cm|"|inch|toli?|x|×)(?![a-z])/g)) out.add(m[1]!.replace(",", ".") + (/^["it]/.test(m[2]!) ? '"' : ""));
  for (const m of t.matchAll(/(?:x|×)\s*(\d+(?:[.,]\d+)?)(?![\w/])/g)) out.add(m[1]!.replace(",", "."));
  for (const m of t.matchAll(/\b(?:dn|nw|g|r|m|ø)\s?(\d+(?:[.,/]\d+)?)(?![\w/])/g)) out.add(m[1]!.replace(",", "."));
  return [...out];
}

/** How many of the piece's sizes the product's name or code carries. */
export function sizesIn(sizes: readonly string[], product: string): number {
  const have = new Set(numbers(fold(product)));
  // A fraction is a thread size with or without the mark; a whole number isn't.
  return sizes.filter((s) => have.has(s) || (s.includes("/") && have.has(`${s}"`))).length;
}
