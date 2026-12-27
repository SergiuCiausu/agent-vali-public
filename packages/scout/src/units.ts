/**
 * What one listed price buys, read from the product title (web-scout-plan.md
 * §2): "rolă 100 m", "colac 50m", "set 2 bucăți", "cutie 100 buc", "sac 25 kg".
 * W4 uses it to compare a price per roll with a price per metre. Pure.
 */
import { fold } from "./html.ts";

export type PackUnit = "m" | "buc" | "kg" | "l" | "mp";
export type Pack = { qty: number; unit: PackUnit; text: string };

const UNIT: Record<string, PackUnit> = {
  m: "m", ml: "m", metri: "m", metru: "m", mtr: "m",
  buc: "buc", bucati: "buc", bucata: "buc", pcs: "buc", pc: "buc", bc: "buc",
  kg: "kg", kilograme: "kg",
  l: "l", litri: "l", litru: "l",
  mp: "mp", m2: "mp",
};

// A container word makes a quantity a pack size ("rola 100 m"); without one,
// only lengths and counts that look like packs ("100m", "set 10 buc").
const CONTAINER = /\b(rola|colac|tambur|bobina|set|cutie|pachet|punga|sac|bax|bidon|galeata|pack|kit|blister|cutia)\b/;

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const UNITS = String.raw`(m|ml|metri|metru|mtr|buc|bucati|bucata|pcs|pc|bc|kg|kilograme|l|litri|litru|mp|m2)`;

function num(s: string): number {
  return Number(s.replace(",", "."));
}

export function parsePack(title: string | null | undefined): Pack | null {
  const t = fold(title)
    // "3x2,5 mm", "M8x20" and other sizes are not pack quantities.
    .replace(/\b\d+(?:[.,]\d+)?\s*x\s*\d+(?:[.,]\d+)?(?:\s*mm2?|\s*mm²)?/g, " ")
    .replace(/\bm\d+\b/g, " ");

  // "rola 100 m", "set 2 buc", "cutie de 100 bucati", "sac 25kg"
  const contained = new RegExp(String.raw`${CONTAINER.source}\s*(?:de\s*)?${NUM}\s*${UNITS}\b`).exec(t);
  if (contained) return { qty: num(contained[2]!), unit: UNIT[contained[3]!]!, text: contained[0] };

  // "100 m / rola", "50m colac"
  const after = new RegExp(String.raw`\b${NUM}\s*${UNITS}\s*(?:\/\s*)?${CONTAINER.source}`).exec(t);
  if (after) return { qty: num(after[1]!), unit: UNIT[after[2]!]!, text: after[0] };

  // "set 10", "pachet 50" without a unit: pieces.
  const bare = new RegExp(String.raw`${CONTAINER.source}\s*(?:de\s*)?(\d+)\b(?!\s*(?:mm|cm|v|w|a|kw|bar|%))`).exec(t);
  if (bare && /set|cutie|pachet|punga|bax|blister|kit|pack|cutia/.test(bare[1]!)) return { qty: num(bare[2]!), unit: "buc", text: bare[0] };

  // A long length on its own ("cablu ... 100m"): a roll.
  const length = new RegExp(String.raw`\b${NUM}\s*(m|ml|metri)\b`).exec(t);
  if (length && num(length[1]!) >= 5) return { qty: num(length[1]!), unit: "m", text: length[0] };

  return null;
}
