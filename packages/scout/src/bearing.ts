/**
 * Bearing codes as catalogs write them: "6205-2RS1/C3", "6205 2RSH", "NU 205
 * ECP", "6205-C-2HRS-C3>V FAG". Says whether a product is exactly the bearing
 * asked for, or one to check (another maker's name for the same seal, another
 * clearance, a suffix nobody asked for). A different bearing, or a sealed one
 * against a shielded one, is neither. Pure.
 */
import { fold } from "./html.ts";

type Family = "open" | "rs" | "z" | "rs1" | "z1";
type Suffix = { family: Family; seal: string | null; clearance: string | null; ring: boolean; extra: string[] };
export type Bearing = Suffix & {
  /** "6205", "nu205": letters and number, no space. */
  base: string;
};
export type BearingFit = { exact: boolean; check: string | null };

const PREFIX = "nup|nu|nj|nn|na|nki|nk|hk|bk|rna|ucfl|ucfc|ucp|ucf|uct|uc|sa|sb|yar|qj";
const SEALS: Array<[RegExp, Family]> = [
  [/^(?:2rs[12]|2rsh|2rsr|2rsl|2rz|2rs|2hrs|2nse|ddu|llu)/, "rs"],
  [/^(?:2zr|2z|zz)/, "z"],
  [/^(?:rs1|rsh|rsr|rsl|rs)/, "rs1"],
  [/^(?:zr|z)(?![a-z])/, "z1"],
];
/** Suffixes written after a space; any other plain word there is a brand or a description. */
const SPACED = /^(?:ecp|ecj|ecm|ecml|etn9|tn9|jp3|etvp2|tvp2|cc|ca|e1|m|j|e|k)$/;

/** Reads what follows the number, until a brand name, a size or a bracket. */
function suffix(tail: string): Suffix {
  const out: Suffix = { family: "open", seal: null, clearance: null, ring: false, extra: [] };
  let s = tail;
  for (let i = 0; i < 12 && s; i++) {
    const sep = /^[\s\-/.,_]*/.exec(s)![0];
    s = s.slice(sep.length);
    // "25x52x15", "x 52", "52 mm": sizes, not part of the code.
    if (!s || /^[^a-z\d]/.test(s) || /^\d+(?:[.,]\d+)?\s*(?:x|×|mm)/.test(s) || /^x\s?\d/.test(s)) break;
    const seal = out.seal ? undefined : SEALS.map(([re, family]) => ({ m: re.exec(s), family })).find((x) => x.m);
    if (seal) {
      out.family = seal.family;
      out.seal = seal.m![0];
      s = s.slice(out.seal.length);
      continue;
    }
    const c = /^c([2-5n])(?!\d)/.exec(s);
    if (c) {
      if (c[1] !== "n") out.clearance = c[0];
      s = s.slice(2);
      continue;
    }
    const ring = /^nr?(?![a-z\d])/.exec(s);
    if (ring) {
      out.ring = true;
      s = s.slice(ring[0].length);
      continue;
    }
    // FAG's generation letters ("6205-C-2Z", "6205-H-2RSR").
    if (/-$/.test(sep) && /^[ch]-/.test(s)) {
      s = s.slice(1);
      continue;
    }
    const word = /^[a-z\d]+/.exec(s)![0];
    // After a space, a plain word is a brand ("6205 skf") and a plain number a quantity ("2 buc").
    if (/\s/.test(sep) && (/^[a-z]+$/.test(word) ? !SPACED.test(word) : /^\d+$/.test(word))) break;
    // A maker glued on with a dash or a slash is no suffix either.
    if (!/^(?:skf|fag|ina|nsk|ntn|koyo|nke|zkl|snr|timken|zvl|kg|cn|msc)$/.test(word)) out.extra.push(word);
    s = s.slice(word.length);
  }
  return out;
}

const CODE = new RegExp(String.raw`(?<![a-z\d.,/-])(?:(${PREFIX})\s?(\d{2,5})|(\d{4,5}))(?!\d|[.,]\d(?!rs|z|hrs|nse)|\s?[x×]\s?\d|\s?(?:mm|kg|buc|rpm|bar|kw|w|v|nm|h|lei|ron|eur)\b)`, "g");

/** The bearing a piece asks for. Only when the text is about bearings, or the number carries a bearing's suffix or prefix, or is all there is. */
export function bearingOf(text: string | null | undefined): Bearing | null {
  const t = fold(text).trim();
  const said = /\b(?:rulment|lagar|bearing)/.test(t);
  for (const m of t.matchAll(CODE)) {
    const s = suffix(t.slice(m.index + m[0].length));
    // "nu", "sa", "na" are also Romanian words.
    const named = m[1] && (!/^(?:nu|na|nn|sa|sb)$/.test(m[1]) || m.index === 0 || s.extra.length > 0);
    if (said || named || s.seal || m[0] === t) return { base: m[1] ? m[1] + m[2] : m[3]!, ...s };
  }
  return null;
}

const up = (s: string) => s.toUpperCase();

/** The product's name or code against the bearing asked for; null = not it. */
export function bearingFit(asked: Bearing, product: string): BearingFit | null {
  const t = fold(product);
  const [, letters, digits] = /^([a-z]*)(\d+)$/.exec(asked.base)!;
  let best: { check: string[] } | null = null;
  for (const m of t.matchAll(new RegExp(String.raw`(?<![a-z\d])${letters ? `${letters}[\\s-]?` : ""}${digits}(?!\d|[.,]\d(?!rs|z|hrs|nse)|\s?[x×]\s?\d)`, "g"))) {
    const before = t.slice(0, m.index);
    // "NU 6205" isn't a 6205.
    if (!letters && new RegExp(String.raw`(?:^|[^a-z\d])(?:${PREFIX})[\s-]$`).test(before)) continue;
    const p = suffix(t.slice(m.index + m[0].length));
    const check: string[] = [];
    if (asked.family !== p.family) {
      // Nothing said about seals: every version is one to choose from.
      if (asked.family !== "open") continue;
      check.push(`etanșare ${up(p.seal!)}`);
    } else if (asked.seal !== p.seal) check.push(`etanșare ${up(p.seal!)}, cerut ${up(asked.seal!)}`);
    if (asked.clearance !== p.clearance) check.push(asked.clearance ? `joc ${p.clearance ? up(p.clearance) : "normal"}, cerut ${up(asked.clearance)}` : `joc ${up(p.clearance!)}`);
    if (asked.ring !== p.ring) check.push(p.ring ? "cu canelură / inel NR" : "fără canelura / inelul NR cerut");
    const more = p.extra.filter((x) => !asked.extra.includes(x));
    const less = asked.extra.filter((x) => !p.extra.includes(x));
    if (more.length) check.push(`sufix ${up(more.join(" "))}`);
    if (less.length) check.push(`fără sufixul ${up(less.join(" "))}`);
    // "W 6205", "SS 6205", "E2.6205", "BMB-6205": a special version (stainless, low friction, with sensor).
    const front = /(?:^|\s)((?:w|ss?|e2|k|bmb)[\s.-]|[a-z\d]+[-./])$/.exec(before);
    if (front) check.push(`variantă ${up(front[1]!.replace(/[\s./-]+$/, ""))}`);
    if (!check.length) return { exact: true, check: null };
    if (!best || check.length < best.check.length) best = { check };
  }
  return best ? { exact: false, check: best.check.join("; ") } : null;
}
