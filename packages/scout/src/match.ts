/**
 * Is this find the piece? (web-scout-plan.md §2 "Matching"). Rules first:
 * a different size / current / power is "no", the piece's code on the page
 * is "yes", another brand is "equivalent". What the rules can't settle is
 * "unsure", and goes to the AI judge when there is one. Pure.
 */
import type { Find } from "./find.ts";
import { canonSizes, fold } from "./html.ts";
import { conflicts, matchedDims, readSpecs, type Dim } from "./specs.ts";
import { headWord, productKind, type Lang } from "./kind.ts";
import { bearingFit, bearingOf } from "./bearing.ts";

export type Piece = {
  id: string;
  description: string;
  brand?: string | null;
  specs?: string | null;
  qty?: number | null;
  unit?: string | null;
  /**
   * The piece's name in the supplier's language, for catalogs in another one
   * (ShopB, German: "Feuerlöschschlauch" for "Furtun de pompieri").
   */
  alt?: { lang: Lang; terms: string[] } | null;
};

export type Verdict = "yes" | "equivalent" | "no" | "unsure";

export type MatchResult = {
  verdict: Verdict;
  /** 0–1, how close the name is to the piece. */
  score: number;
  reasons: string[];
  by: "rules" | "ai";
};

// Words that don't tell products apart.
const STOP = new Set([
  "de", "din", "cu", "si", "la", "pe", "pentru", "fara", "tip", "model", "set", "buc", "bucati", "bucata", "mm", "mm2", "mmp", "cm", "m", "ml",
  "metri", "kg", "rola", "colac", "cutie", "pachet", "culoare", "alb", "negru", "gri", "rosu", "albastru", "verde", "galben", "the", "and", "for",
  "nou", "original", "profesional", "calitate", "premium", "ro", "oferta",
]);

// Uppercase words that aren't product types.
const NOT_TYPE = new Set(["pvc", "led", "ip", "dn", "uv", "ro", "tva", "mm", "cu", "al", "ac", "dc", "usb", "abs", "pe", "pp", "hd", "eu", "set", "buc"]);

/**
 * Product type codes written in capitals: "NYY-J", "CYY-F", "MYYM", "FY",
 * "PPR". A find without the piece's type is never a sure match. Skipped
 * when the whole description is in capitals (then nothing stands out).
 */
export function typeWords(description: string): string[] {
  const words = description.split(/\s+/).filter((w) => /[a-zA-ZăâîșțĂÂÎȘȚ]{2}/.test(w));
  const upper = words.filter((w) => w === w.toUpperCase());
  if (words.length >= 3 && upper.length / words.length > 0.5) return [];
  const out = new Set<string>();
  for (const m of description.matchAll(/(?<![\p{L}\d])([A-Z]{2,6})(?:-[A-Z0-9]{1,3})?(?![\p{L}\d])/gu)) {
    const w = fold(m[1]!);
    if (!NOT_TYPE.has(w)) out.add(w);
  }
  return [...out];
}

export function contentWords(text: string | null | undefined): string[] {
  const t = canonSizes(fold(text).replace(/²/g, "2"));
  return [...new Set(t.split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w)))];
}

function findText(f: Pick<Find, "title" | "sku" | "brand" | "url">): string {
  let slug = "";
  try {
    slug = decodeURIComponent(new URL(f.url).pathname).replace(/[-_/.]+/g, " ");
  } catch {
    /* no slug */
  }
  return [f.title, f.sku, f.brand, slug].filter(Boolean).join(" ");
}

const DIM_RO: Record<Dim, string> = {
  size: "secțiune / dimensiune", mm2: "secțiune", amps: "curent", watts: "putere", poles: "poli", ip: "grad IP", dn: "DN", thread: "filet", curve: "curbă",
};

export function matchFind(piece: Piece, f: Pick<Find, "title" | "sku" | "brand" | "url" | "gtin">): MatchResult {
  const pieceText = [piece.description, piece.specs].filter(Boolean).join(" ");
  const ps = readSpecs(pieceText);
  const text = findText(f);
  const fs = readSpecs(text);
  const reasons: string[] = [];

  // "C3" on a bearing is its clearance, not a breaker's curve and amps.
  const bearing = bearingOf(pieceText);
  const bad = conflicts(ps, fs);
  if (bad.length && !bearing) return { verdict: "no", score: 0, reasons: bad.map((d) => `${DIM_RO[d]} diferit(ă)`), by: "rules" };

  // Another kind of product that only mentions the piece ("Roata de lant 04B-1" for
  // "Lant 04B-1"): no, even when the code matches, since accessories share it.
  // A name in another language: "other" only when no term of the piece's own words says it's the kind.
  const alt = piece.alt?.terms.length ? piece.alt : null;
  const otherKind = (title: string) =>
    alt
      ? alt.terms.every((t) => productKind(t, { name: title, brand: f.brand }, alt.lang) === "other")
      : productKind(piece.description, { name: title, brand: f.brand }, "ro") === "other";
  if (f.title && otherKind(f.title)) {
    const is = headWord(f.title, alt?.lang ?? "ro", f.brand ? [f.brand] : []);
    return { verdict: "no", score: 0, reasons: [`alt tip de produs: ${is ?? "altceva"}, nu ${headWord(piece.description, "ro")}`], by: "rules" };
  }

  // A bearing is its code: the same number with another seal, clearance or suffix is for a person to check.
  if (bearing) {
    const named = [f.title, f.sku].filter(Boolean).join(" ");
    const fit = bearingFit(bearing, named);
    if (fit?.exact) return { verdict: brandVerdict(piece, f, "yes"), score: 0.95, reasons: [`cod ${bearing.base.toUpperCase()}`], by: "rules" };
    if (fit) return { verdict: "unsure", score: 0.7, reasons: [`de verificat: ${fit.check}`], by: "rules" };
    if (bearingOf(named)) return { verdict: "no", score: 0, reasons: ["alt rulment"], by: "rules" };
  }

  // Words of the piece found in the find (prefixes for longer words: "cablu" ~ "cabluri").
  const words = contentWords(pieceText).filter((w) => !(piece.brand && fold(piece.brand).includes(w)));
  const hay = new Set(contentWords(text));
  const hayList = [...hay];
  let got = 0;
  for (const w of words) {
    if (hay.has(w)) got += 1;
    else if (w.length >= 4 && !/\d/.test(w) && hayList.some((h) => h.startsWith(w) || (h.length >= 4 && w.startsWith(h)))) got += 0.7;
  }
  let wordScore = words.length ? got / words.length : 0;
  // The supplier's language: the best of its terms counts as much as the Romanian words.
  for (const t of alt?.terms ?? []) {
    const tw = contentWords(t);
    if (!tw.length) continue;
    let g = 0;
    for (const w of tw) {
      if (hay.has(w)) g += 1;
      else if (w.length >= 4 && !/\d/.test(w) && hayList.some((h) => h.startsWith(w) || h.endsWith(w) || (h.length >= 4 && w.startsWith(h)))) g += 0.7;
    }
    wordScore = Math.max(wordScore, g / tw.length);
  }
  const dims = matchedDims(ps, fs);
  const dimScore = dims.stated ? dims.matched / dims.stated : 1;
  const score = Math.round((words.length || alt ? 0.6 * wordScore + 0.4 * dimScore : dimScore) * 100) / 100;

  // A code from the piece found exactly on the find settles it.
  const findCodes = new Set([...fs.codes, ...(f.gtin ? [f.gtin] : [])]);
  const code = [...ps.codes].find((c) => findCodes.has(c) || hay.has(c));
  if (code) return { verdict: brandVerdict(piece, f, "yes"), score: Math.max(score, 0.95), reasons: [`cod ${code}`], by: "rules" };

  if (dims.stated) reasons.push(`${dims.matched}/${dims.stated} specificații`);
  reasons.push(`${Math.round(wordScore * 100)}% din cuvinte`);

  // The piece states specs the find doesn't mention: can't be sure without reading more.
  const missingSpecs = dims.stated > 0 && dims.matched < dims.stated;
  const missingTypes = typeWords(piece.description).filter((w) => !hay.has(w));
  if (missingTypes.length) reasons.push(`tip ${missingTypes.map((w) => w.toUpperCase()).join(", ")} lipsește`);
  if (score >= 0.8 && !missingSpecs && !missingTypes.length) {
    const v = brandVerdict(piece, f, "yes");
    if (v === "equivalent") reasons.push("altă marcă");
    return { verdict: v, score, reasons, by: "rules" };
  }
  if (score < 0.4) return { verdict: "no", score, reasons, by: "rules" };
  return { verdict: "unsure", score, reasons, by: "rules" };
}

/** A named brand that the find shows as another brand makes it an equivalent. */
function brandVerdict(piece: Piece, f: Pick<Find, "title" | "brand" | "url">, v: Verdict): Verdict {
  if (!piece.brand?.trim()) return v;
  const b = fold(piece.brand);
  const where = fold([f.brand, f.title, f.url].filter(Boolean).join(" "));
  if (where.includes(b)) return v;
  // Brand unknown on the page: can't tell; brand known and different: equivalent.
  return f.brand ? "equivalent" : v === "yes" ? "unsure" : v;
}

/** The search text for a piece: its description, without brackets and noise, at most 8 words. */
export function pieceQuery(p: Piece): string {
  const d = p.description
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    // "din catalogul ShopB", "catalog ShopA": where to look, not what.
    .replace(/(?:\b(?:din|de pe|de la|conform)\s+)?\bcatalog(?:ul)?(?:\s+(?:lui|de la|furnizorului))?\s+[A-Z][\p{L}\d.-]*(?:\s+[A-Z][\p{L}\d.-]*)?/gu, " ")
    .replace(/[;:|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return d.split(" ").slice(0, 8).join(" ");
}
