/**
 * Text whose ă, â, î, ș, ț were lost on the way in (a CSV saved by Excel in
 * the old Windows encoding writes "?" for them; a wrong decode writes U+FFFD).
 * The letter itself can't be read back from the text: these helpers find it
 * in a correct copy (the CRM) or in words the team already spells right.
 */
import { fixDiacritics } from "./romanian";

const LOST_CHAR = /[?�]/;
/** A "?" (or U+FFFD) touching a letter: a lost letter, not a question mark. */
const LOST_IN_WORD = /\p{L}[?�]|[?�]\p{L}/u;

export function hasLostLetters(text: string): boolean {
  return LOST_IN_WORD.test(text);
}

/**
 * True when `good` is `broken` with each lost mark standing for one
 * non-ASCII letter (case ignored elsewhere). "Pomp?" fits "Pompă", not "Pompe".
 */
export function fitsLost(broken: string, good: string): boolean {
  const b = [...broken.toLowerCase()];
  const g = [...fixDiacritics(good).toLowerCase()];
  if (b.length !== g.length || !hasLostLetters(broken) || hasLostLetters(good)) return false;
  return b.every((ch, i) => (LOST_CHAR.test(ch) ? /[^\x00-\x7F]/.test(g[i]!) && /\p{L}/u.test(g[i]!) : ch === g[i]));
}

/** Keeps the broken text's capitals where it had them: "POMP?" + "pompă" → "POMPĂ". */
function withCase(broken: string, good: string): string {
  const b = [...broken];
  return [...fixDiacritics(good)]
    .map((ch, i) => {
      const was = b[i] ?? "";
      if (LOST_CHAR.test(was)) {
        // The lost letter: capital when the letters around it are capitals.
        const near = (b[i - 1] ?? b[i + 1] ?? "").replace(LOST_CHAR, "");
        return near && near === near.toUpperCase() && near !== near.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase();
      }
      return was || ch;
    })
    .join("");
}

/** The one correct entry `broken` can be, from a correct copy of the same list (the CRM). */
export function repairFromSource(broken: string, source: readonly string[]): string | null {
  const fits = [...new Set(source.filter((s) => fitsLost(broken, s)).map((s) => fixDiacritics(s)))];
  return fits.length === 1 ? fits[0]! : null;
}

const WORD = /[\p{L}?�]+/gu;

/** Words for guessing: every word in `texts` written with no lost letter. */
export function vocabulary(texts: readonly string[], extra: readonly string[] = COMMON_WORDS): Set<string> {
  const out = new Set<string>();
  for (const t of [...texts, ...extra]) {
    if (hasLostLetters(t)) continue;
    for (const w of fixDiacritics(t).toLowerCase().match(/\p{L}+/gu) ?? []) if (/[^\x00-\x7F]/.test(w)) out.add(w);
  }
  return out;
}

export type Guess = { value: string } | { value: null; options: string[]; unknown: string[] };

/**
 * Word by word: each broken word takes the one known word that fits. When a
 * word has several fits, `options` gives the whole text with each choice of
 * that word (at most 6); `unknown` lists the words nothing fits.
 */
export function guessRepair(broken: string, words: ReadonlySet<string>): Guess {
  const choices: Array<{ word: string; fits: string[] }> = [];
  for (const w of broken.match(WORD) ?? []) {
    if (!hasLostLetters(w)) continue;
    const fits = [...words].filter((k) => fitsLost(w, k));
    choices.push({ word: w, fits });
  }
  if (!choices.length) return { value: null, options: [], unknown: [] };
  const unknown = choices.filter((c) => c.fits.length === 0).map((c) => c.word);
  const apply = (pick: (c: (typeof choices)[number]) => string | undefined) => {
    let out = broken;
    for (const c of choices) {
      const f = pick(c);
      if (f) out = out.replace(c.word, withCase(c.word, f));
    }
    return out;
  };
  if (!unknown.length && choices.every((c) => c.fits.length === 1)) return { value: apply((c) => c.fits[0]) };
  // Several fits: one option per fit of the first ambiguous word, the rest as far as they go.
  const open = choices.find((c) => c.fits.length > 1);
  const options = open
    ? open.fits.slice(0, 6).map((f) => apply((c) => (c === open ? f : c.fits.length === 1 ? c.fits[0] : undefined)))
    : [];
  return { value: null, options: options.filter((o) => !hasLostLetters(o)), unknown };
}

/**
 * Common words in this trade's categories, so a guess works before the team
 * has written them right anywhere. Lowercase, with diacritics.
 */
export const COMMON_WORDS = [
  "acționări", "acționare", "automatizări", "automatizare", "mașini", "mașină", "unelte", "pompă", "pompe", "hidraulică", "hidraulice",
  "pneumatică", "pneumatice", "electrică", "electrice", "electronică", "electronice", "industrială", "industriale", "piese", "schimb",
  "rulmenți", "rulment", "garnituri", "etanșări", "etanșare", "transmisii", "curele", "lanțuri", "roți", "dințate", "reductoare",
  "motoare", "senzori", "siguranțe", "protecție", "tablouri", "cabluri", "conectori", "relee", "contactoare", "întrerupătoare",
  "iluminat", "încălzire", "răcire", "ventilație", "climatizare", "aspirație", "filtre", "filtrare", "compresoare", "țevi", "fitinguri",
  "robineți", "vane", "supape", "furtunuri", "cuple", "cuplaje", "îmbinări", "șuruburi", "piulițe", "șaibe", "scule", "abrazive",
  "benzi", "șlefuire", "tăiere", "sudură", "lăcătușerie", "prelucrări", "mecanice", "strunjire", "frezare", "lemn", "metal", "oțel",
  "inoxidabil", "aluminiu", "materiale", "construcții", "instalații", "termice", "sanitare", "gaze", "măsură", "control", "măsurători",
  "aparatură", "laborator", "lubrifianți", "uleiuri", "unsori", "vopsele", "chimicale", "ambalaje", "ambalare", "manipulare", "ridicare",
  "stivuitoare", "transportoare", "cântare", "cântărire", "producător", "distribuție", "distribuitor", "service", "reparații",
  "întreținere", "echipamente", "agricole", "alimentare", "frigorifice", "textile", "tâmplărie", "mobilier", "prese", "matrițe",
  "plăci", "garnitură", "căi", "rulare", "ghidaje", "liniare", "cilindri", "distribuitoare", "regulatoare", "presiune", "temperatură",
  "debit", "nivel", "invertoare", "convertizoare", "frecvență", "soft", "starter", "transformatoare", "baterii", "acumulatori",
  "energie", "fotovoltaice", "panouri", "siguranță", "muncă", "îmbrăcăminte", "încălțăminte", "consumabile", "birotică", "papetărie",
];
