/**
 * Is a product the same KIND of thing as what was asked for? "lant 04b" asks
 * for a chain: "Lant 04B-1 Vision" is one, "Roata de lant 04B-1" is a
 * sprocket that only mentions chains. A name has a head word saying what it
 * is; the other words describe it. Where the head sits depends on the language:
 *
 *   ro  the first word        Lant 04B-1 · Roata de lant 04B-1
 *   en  the last word         roller chain · chain sprocket for 08B-1
 *   de  the end of the noun   Rollen|kette · Ketten|rad
 *
 * Careful by design: a product is "other" only when the name (or its
 * category) clearly is something else; otherwise it is kept. Pure.
 */
import { fold } from "./html.ts";

export type Lang = "ro" | "en" | "de";
export type Kind = "same" | "other" | "unknown";

// Words after which the asked-for word only describes the product.
const LINKERS: Record<Lang, Set<string>> = {
  ro: new Set(["de", "pentru", "pt", "cu", "la", "din", "fara", "pe", "prin"]),
  en: new Set(["for", "with", "of", "to", "without"]),
  de: new Set(["fur", "mit", "zu", "ohne", "von"]),
};

// Leading words that never are the head: "Dublu lant", "Set lant + pinion".
const LEADING: Record<Lang, Set<string>> = {
  ro: new Set(["set", "kit", "pachet", "dublu", "dubla", "simplu", "simpla", "triplu", "tripla", "nou", "noua", "original", "originala", "mini", "super"]),
  en: new Set(["set", "kit", "pack", "new", "original", "mini", "super", "double", "single", "triple"]),
  de: new Set(["set", "satz", "neu", "original", "mini", "super"]),
};

// Plurals that don't start like their singular.
const IRREGULAR: Record<string, string> = { roti: "roata", rotile: "roata", rotii: "roata", fete: "fata" };

function wordsOf(text: string): Array<{ raw: string; w: string }> {
  return text
    .split(/[^\p{L}\p{N}.,/+-]+/u)
    .map((raw) => raw.replace(/^[.,/+-]+|[.,/+-]+$/g, ""))
    .filter(Boolean)
    .map((raw) => ({ raw, w: fold(raw) }));
}

/** A word that can be a head: letters only, at least 3, not a code or number. */
function nounLike(raw: string, w: string, shouting: boolean): boolean {
  if (!/^[a-z]{3,}$/.test(w)) return false; // codes (04B-1), numbers, "x", "Z=08"
  // An all-capitals word inside a normally written name is a brand or code (IWIS, SD, DTE).
  if (!shouting && raw === raw.toUpperCase()) return false;
  return true;
}

// Endings that make a plural or add an article, per language (not any longer word:
// "lanterna" is not a "lant", "Kettenrad" is not a "Kette").
const ENDINGS: Record<Lang, string[]> = {
  ro: ["ul", "ului", "uri", "urile", "urilor", "a", "ei", "e", "ele", "elor", "i", "ii", "ile", "ilor", "le", "lor"],
  en: ["s", "es"],
  de: ["n", "en", "s", "e", "es", "er", "ern"],
};

/** Same word, allowing plurals and articles: lant ~ lanturi ~ lantul, roata ~ roti, kette ~ ketten. */
export function sameWord(a: string, b: string, lang: Lang = "ro"): boolean {
  a = IRREGULAR[a] ?? a;
  b = IRREGULAR[b] ?? b;
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length < 3) return false;
  const ends = ENDINGS[lang];
  if (l.startsWith(s) && ends.includes(l.slice(s.length))) return true;
  // A dropped final vowel: roata ~ roatei, pompa ~ pompe.
  if (/[aeiou]$/.test(s)) {
    const stem = s.slice(0, -1);
    if (stem.length >= 3 && l.startsWith(stem) && ends.includes(l.slice(stem.length))) return true;
  }
  return false;
}

/**
 * The head word of a name or a search, folded (no diacritics, lower case), or
 * null when there is none (the text is only codes and numbers). `skip`: brand
 * words to pass over.
 */
export function headWord(text: string, lang: Lang, skip: string[] = []): string | null {
  const all = wordsOf(text);
  const letters = all.filter((x) => /^\p{L}{2,}$/u.test(x.raw)); // words, not codes like 04B-1
  const shouting = letters.length > 0 && letters.filter((x) => x.raw === x.raw.toUpperCase()).length / letters.length > 0.5;
  const skipped = new Set(skip.flatMap((s) => wordsOf(s).map((x) => x.w)));
  const nouns: string[] = [];
  for (const x of all) {
    if (LINKERS[lang].has(x.w)) {
      if (lang === "en") break; // "sprocket for chain": the head is before "for"
      if (nouns.length) break;
      continue;
    }
    if (skipped.has(x.w) || !nounLike(x.raw, x.w, shouting)) continue;
    if (!nouns.length && LEADING[lang].has(x.w)) continue;
    nouns.push(x.w);
    if (lang === "ro" || lang === "de") break; // ro: first word; de: the first noun, its end decides
  }
  if (!nouns.length) return null;
  return lang === "en" ? nouns.at(-1)! : nouns[0]!;
}

/** Does the name's head say the same thing as the asked-for head? German compares the end of the compound. */
function headsAgree(asked: string, head: string, lang: Lang): boolean {
  if (sameWord(asked, head, lang)) return true;
  if (lang === "de") {
    // Rollenkette is a Kette; Kettenrad is not. The asked word may itself be a compound.
    for (let i = 1; i <= head.length - 3; i++) if (sameWord(asked, head.slice(i), lang)) return true;
    for (let i = 1; i <= asked.length - 3; i++) if (sameWord(asked.slice(i), head, lang) && head.length >= 4) return true;
  }
  return false;
}

/** Where in `text` the asked-for word appears: not at all, as the head, or as a describing word. */
function role(asked: string, text: string, lang: Lang, skip: string[]): "absent" | "head" | "modifier" | "mentioned" {
  const head = headWord(text, lang, skip);
  if (head && headsAgree(asked, head, lang)) return "head";
  const ws = wordsOf(text).map((x) => x.w);
  // German capitalises every noun, so a brand first ("Eurochain Rollenkette") looks
  // like the head: there, any noun ending in the asked word makes it that kind
  // (modifiers sit inside the compound: Ketten|rad).
  if (lang === "de" && ws.some((w, i) => /^[a-z]{3,}$/.test(w) && !(i > 0 && LINKERS.de.has(ws[i - 1]!)) && headsAgree(asked, w, lang))) return "head";
  const at = ws.findIndex((w) => sameWord(asked, w, lang) || (lang === "de" && w.length > asked.length && w.includes(asked)));
  if (at < 0) return "absent";
  // Right after a linker ("roata de lant", "Rad für Kette"), or (de) at the start of
  // a compound whose end is the head ("Kettenrad"): it only describes.
  if (at > 0 && LINKERS[lang].has(ws[at - 1]!)) return "modifier";
  if (lang === "de" && head && head.startsWith(asked) && !headsAgree(asked, head, lang)) return "modifier";
  if (lang === "en" && head && ws.indexOf(head) > at) return "modifier"; // "chain sprocket"
  return head ? "mentioned" : "absent";
}

/**
 * Is the product (name, and the categories it sits in) the kind of thing the
 * search asks for? "unknown" when the search has no head word (only a code)
 * or nothing says either way: keep those.
 */
export function productKind(
  query: string,
  product: { name: string; categoryPath?: string[]; brand?: string | null },
  lang: Lang,
): Kind {
  const asked = headWord(query, lang);
  if (!asked) return "unknown";
  const skip = product.brand ? [product.brand] : [];
  const byName = role(asked, product.name, lang, skip);
  if (byName === "head") return "same";
  if (byName === "modifier") return "other";
  // The name alone doesn't settle it ("Renold SD 04B-1", "Roata lant cu butuc"):
  // the most specific category that has a head word does. Its parents are too
  // broad ("Transmisii prin lanturi" holds chains and sprockets alike).
  const cat = [...(product.categoryPath ?? [])].reverse().find((c) => headWord(c, lang));
  if (cat) {
    const r = role(asked, cat, lang, []);
    if (r === "head") return "same";
    if (r === "modifier" || r === "mentioned") return "other"; // "Roata lant cu butuc 04b"
    // Name and category agree it is something else ("Lant 04B-1" in "Lant 04b", asked "roti").
    const nameHead = headWord(product.name, lang, skip);
    const catHead = headWord(cat, lang);
    if (nameHead && catHead && headsAgree(nameHead, catHead, lang)) return "other";
  }
  // "Renold Lant 04B" (an unknown word first, likely a brand), or nothing says: keep.
  return "unknown";
}

/**
 * Keeps the products of the asked-for kind. Never empties a result: when the
 * rule would hide everything, everything stays.
 */
export function sameKindOnly<T extends { name: string; categoryPath?: string[] }>(
  query: string,
  rows: T[],
  lang: Lang,
): { kept: T[]; hidden: T[] } {
  const kept: T[] = [];
  const hidden: T[] = [];
  for (const r of rows) (productKind(query, r, lang) === "other" ? hidden : kept).push(r);
  return kept.length ? { kept, hidden } : { kept: rows, hidden: [] };
}
