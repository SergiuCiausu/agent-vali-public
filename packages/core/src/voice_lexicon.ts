/**
 * The app's own names for speech recognition (docs/voice-plan.md, phase 1).
 * Chrome's Romanian recognition doesn't know the clients, suppliers or brands
 * ("grand fos" for Grundfos, "hidro instal" for Hidroinstal). Given the app's
 * word list, this picks the best of Chrome's alternatives and corrects a
 * misheard name to its real spelling. Pure, no dependencies.
 */
import { fixDiacritics, foldForSearch } from "./romanian";

export type LexiconEntry = { text: string; kind: "client" | "deal" | "supplier" | "brand" | "category" | "stage" | "person" };
type Kind = LexiconEntry["kind"];

type Item = {
  /** The name as the app spells it. */
  text: string;
  kind: Kind;
  /** foldForSearch of the name, punctuation removed: "ferma ionescu". */
  fold: string;
  /** Words of `fold`. */
  words: string[];
  /** Phonetic key of the whole name, words joined: "fermaionesc". */
  key: string;
  /** Names that may replace heard words; categories and stages only score. */
  correctable: boolean;
  weight: number;
  /** Letter counts of `key`, for a cheap lower bound before the edit distance. */
  bag: Uint8Array;
};

/** Opaque: build it with buildLexicon. */
export type Lexicon = {
  readonly size: number;
  /** Exact phonetic key → names. */
  readonly byKey: ReadonlyMap<string, Item[]>;
  /** First letter and length of the key ("g8") → names, for the fuzzy search. */
  readonly byFirst: ReadonlyMap<string, Item[]>;
};

/** Spans of at most this many words are matched against names. */
const MAX_WORDS = 4;

/**
 * Words too common to ever be rewritten into a name, folded (no diacritics):
 * function words, numbers, days, months, the assistant's verbs and the
 * trade's everyday nouns. A name that is one of these words only scores.
 */
const COMMON = new Set(
  `
a ai al ale alt alta alte altceva altcineva am amandoi ar are as asa asta aceasta acest acesta acestea acestia acolo acum adica aici ajunge ajuta ale
anul anului apoi aproape are asta atat atata atunci au aud avem aveti azi
bine buna bun buni bune bucati bucata buc
ca caci cand care cat cata cate cati cauta cauti caut ce cea cel cele cei cer cere ceva chiar cine cineva cu cum cumva cam
da daca dar de deci deja des despre din dintre doar doi doua dupa dumneavoastra dvs
e ea ei el ele era este eu exact
fa face faci fara fi fie fiecare fiind foarte fost
gata gasesti gaseste gasit
iar ii il in inainte inca incat intre isi iti
la le lor lui
ma mai mare mari mea mei mele meu mi mie mine mult multa multe multi
ne nici nimeni nimic noi nostru noastra nu
o ok okay ori oricare orice
pe pentru peste pana pot poate prin pune puneti pui
sa sau se si spre sub sunt suntem sunteti
ta tai tale te tot toata toate toti tu tau
un una unde unei unele unii unu unul
va vei veti vor vreau vrei vrea vrem
zi zic zice
unu doi trei patru cinci sase sapte opt noua zece unsprezece doisprezece douasprezece treisprezece paisprezece cincisprezece saisprezece
saptesprezece optsprezece nouasprezece douazeci treizeci patruzeci cincizeci saizeci saptezeci optzeci nouazeci suta sute mie mii milion milioane
prima primul doilea treia ultima ultimul jumatate sfert
luni marti miercuri joi vineri sambata duminica
ianuarie februarie martie aprilie mai iunie iulie august septembrie octombrie noiembrie decembrie
ieri maine poimaine saptamana saptamani luna lunii anul ora ore minut minute dimineata seara pranz noapte
trimite trimit trimiteti trimis arata arat arati spune spui spun zi muta mut mutat sterge sterg sun suna sunat scrie scriu scris citeste citesc
deschide deschid caute verifica verific adauga adaug schimba schimb pregateste pregatesc compara compar cere cer cerut confirma confirm anuleaza
repeta opreste stop continua pauza mersi multumesc salut
oferta oferte ofertei pret preturi pretul comanda comenzi comenzii comanda furnizor furnizori furnizorul furnizorului client clienti clientul clientului
firma firme firmei ferma ferme piesa piese piesei echipament echipamente echipamentul pompa pompe pompei sistem sisteme
livrare livrari factura facturi todo to-do sarcina sarcini nota note email emailuri mail telefon whatsapp site oportunitate oportunitati
lei ron euro eur tva transport montaj stoc termen zile zi suma total
`
    .split(/\s+/)
    .filter(Boolean),
);

/** One-word answers that are complete on their own (no check needed). */
const COMMANDS = new Set(["da", "nu", "stop", "gata", "ok", "okay", "mersi", "multumesc", "anuleaza", "repeta", "pauza", "continua", "opreste", "salut", "buna"]);

const KIND_WEIGHT: Record<Kind, number> = { client: 1, deal: 1, supplier: 1, brand: 1, person: 1, category: 0.4, stage: 0.4 };
/** When one name is both, e.g. a client and its deal: the first kind wins. */
const KIND_ORDER: Kind[] = ["client", "deal", "supplier", "brand", "person", "category", "stage"];

/**
 * A key under which Romanian sound-alikes are equal. Rules, in order:
 * 1. lowercase, diacritics off (ș ş → s, ț ţ → t, ă â → a, î → i), only letters and digits kept;
 * 2. spellings that sound the same: ph → f, th → t, sch / sh → s, ck / k / q → c, x → cs, w → v, y → i, tz → t;
 * 3. che / chi → ce / ci and ghe / ghi → ge / gi (recognition writes either);
 * 4. double letters → one ("Grundfoss", "Wilo" heard "vilo");
 * 5. Romanian case endings on names: a trailing -lui, then -ul, then -u is dropped while at least
 *    4 letters stay, on both sides, so "Ionescului", "Ionescu" and "Grundfosul" match their names.
 */
export function foldPhonetic(word: string): string {
  let w = word
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  w = w
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/sch/g, "s")
    .replace(/sh/g, "s")
    .replace(/ck/g, "c")
    .replace(/[kq]/g, "c")
    .replace(/x/g, "cs")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/tz/g, "t")
    .replace(/ch(?=[ei])/g, "c")
    .replace(/gh(?=[ei])/g, "g")
    .replace(/(.)\1+/g, "$1");
  for (const suffix of ["lui", "ul", "u"]) {
    if (w.length - suffix.length >= 4 && w.endsWith(suffix)) w = w.slice(0, -suffix.length);
  }
  return w;
}

/** Words of a text, folded for search, punctuation dropped ("pune-mi" stays one word). */
const foldWords = (text: string) =>
  foldForSearch(text)
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter(Boolean);

/** Keyed on its phonetic form: names, kinds, and whether each may correct. Up to ~5,000 names. */
export function buildLexicon(entries: LexiconEntry[]): Lexicon {
  const seen = new Map<string, Item>();
  for (const e of entries) {
    const text = fixDiacritics(e.text.replace(/\s+/g, " ").trim());
    const words = foldWords(text);
    if (words.length === 0 || words.length > MAX_WORDS) continue;
    const key = words.map(foldPhonetic).join("");
    if (key.replace(/\d/g, "").length < 3) continue;
    const fold = words.join(" ");
    const prev = seen.get(fold);
    if (prev && KIND_ORDER.indexOf(prev.kind) <= KIND_ORDER.indexOf(e.kind)) continue;
    const scoringOnly = e.kind === "category" || e.kind === "stage";
    const allCommon = words.every((w) => COMMON.has(w));
    seen.set(fold, {
      text,
      kind: e.kind,
      fold,
      words,
      key,
      correctable: !scoringOnly && !allCommon,
      weight: KIND_WEIGHT[e.kind] * (0.5 + 0.5 * Math.min(1, key.length / 10)),
      bag: bagOf(key),
    });
  }
  const byKey = new Map<string, Item[]>();
  const byFirst = new Map<string, Item[]>();
  for (const item of seen.values()) {
    (byKey.get(item.key) ?? byKey.set(item.key, []).get(item.key)!).push(item);
    const bucket = item.key[0]! + item.key.length;
    (byFirst.get(bucket) ?? byFirst.set(bucket, []).get(bucket)!).push(item);
  }
  return { size: seen.size, byKey, byFirst };
}

/** Edits allowed for a name, by its key's length: exact up to 4 letters, 1 up to 8, then 2. */
export function allowedEdits(keyLength: number): number {
  return keyLength <= 4 ? 0 : keyLength <= 8 ? 1 : 2;
}

/** Damerau-Levenshtein (optimal string alignment), giving up above `max` (returns max + 1). */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (a === b) return 0;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length]!;
}

/** Counts of a-z and 0-9 in a key. */
function bagOf(key: string): Uint8Array {
  const b = new Uint8Array(36);
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    const slot = c >= 97 && c <= 122 ? c - 97 : c >= 48 && c <= 57 ? c - 22 : -1;
    if (slot >= 0 && b[slot]! < 255) b[slot]!++;
  }
  return b;
}

/** Bag distance: a lower bound of the edit distance between two keys. */
function bagGap(a: Uint8Array, b: Uint8Array): number {
  let more = 0;
  let less = 0;
  for (let i = 0; i < 36; i++) {
    const d = a[i]! - b[i]!;
    if (d > 0) more += d;
    else less -= d;
  }
  return Math.max(more, less);
}

type Match = { item: Item; distance: number };

/**
 * The one name a span sounds like: exact key first, else the closest within
 * allowedEdits (same first letter of the key, a known limit). Null when
 * nothing is close or two different names are equally close.
 */
function bestName(key: string, lex: Lexicon, onlyCorrectable: boolean): Match | null {
  const exact = (lex.byKey.get(key) ?? []).filter((i) => !onlyCorrectable || i.correctable);
  if (exact.length) return pickOne(exact.map((item) => ({ item, distance: 0 })));
  let best = Infinity;
  const bag = bagOf(key);
  let found: Match[] = [];
  // Names at most 2 letters longer or shorter (the most allowedEdits gives).
  const candidates: Item[] = [];
  for (let len = Math.max(1, key.length - 2); len <= key.length + 2; len++) candidates.push(...(lex.byFirst.get(key[0]! + len) ?? []));
  for (const item of candidates) {
    if (onlyCorrectable && !item.correctable) continue;
    const max = allowedEdits(item.key.length);
    if (max === 0 || Math.abs(item.key.length - key.length) > max) continue;
    // Each edit changes at most one letter count each way: a bigger gap can't be within max.
    if (bagGap(bag, item.bag) > Math.min(max, best)) continue;
    const d = editDistance(key, item.key, Math.min(max, best));
    if (d > max) continue;
    if (d < best) {
      best = d;
      found = [{ item, distance: d }];
    } else if (d === best) found.push({ item, distance: d });
  }
  return found.length ? pickOne(found) : null;
}

/** Several hits at the same distance: fine when they're the same name (a client and its deal), else ambiguous. */
function pickOne(matches: Match[]): Match | null {
  const names = new Set(matches.map((m) => m.item.fold));
  if (names.size > 1) return null;
  return matches.sort((a, b) => KIND_ORDER.indexOf(a.item.kind) - KIND_ORDER.indexOf(b.item.kind))[0]!;
}

// ── the transcript as chunks ───────────────────────────────────────────────

type Chunk = {
  /** Text before the word: quotes, brackets. */
  lead: string;
  /** The word itself. */
  core: string;
  /** Text after it: punctuation. */
  trail: string;
  /** foldForSearch of the core. */
  fold: string;
  /** foldPhonetic of the core, worked out once per word. */
  key: string;
  /** Numbers, emails, codes, times: never part of a name. */
  locked: boolean;
};

function chunksOf(text: string): { prefix: string; parts: string[]; chunks: Chunk[] } {
  // parts alternates word chunk / whitespace; chunks[k] describes parts[2k].
  const parts = text.split(/(\s+)/);
  let prefix = "";
  if (parts[0] === "" && parts.length > 1) prefix = parts.splice(0, 2)[1] ?? "";
  const chunks: Chunk[] = [];
  for (let k = 0; k < parts.length; k += 2) {
    const raw = parts[k] ?? "";
    const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(raw)!;
    const core = m[2] ?? "";
    const fold = foldForSearch(core).replace(/[^\p{L}\p{N}-]/gu, "");
    chunks.push({
      lead: m[1] ?? "",
      core,
      trail: m[3] ?? "",
      fold,
      key: foldPhonetic(fold),
      locked: !core || /[\d@/:_]/.test(core) || /\.\S/.test(core),
    });
  }
  return { prefix, parts, chunks };
}

/** The span chunks[i..i+n) can be one name: no locked word, no punctuation inside, all on one key. */
function spanKey(chunks: Chunk[], i: number, n: number): string | null {
  if (i + n > chunks.length) return null;
  let key = "";
  for (let k = i; k < i + n; k++) {
    const c = chunks[k]!;
    if (c.locked) return null;
    if (k > i && c.lead) return null;
    if (k < i + n - 1 && c.trail) return null;
    key += c.key;
  }
  return key;
}

/**
 * A span may only become a name when it isn't ordinary speech: a single word
 * mustn't be a common word, and a longer span mustn't start or end with one
 * unless the name itself has that word ("de Hidroinstal" keeps its "de").
 */
function spanAllowed(chunks: Chunk[], i: number, n: number, item: Item): boolean {
  const first = chunks[i]!.fold;
  const last = chunks[i + n - 1]!.fold;
  if (n === 1) return !COMMON.has(first) || item.words.includes(first);
  const own = (w: string) => item.words.includes(w);
  return (!COMMON.has(first) || own(first)) && (!COMMON.has(last) || own(last));
}

// ── public ─────────────────────────────────────────────────────────────────

/**
 * How much of the app's world a transcript names: each name found (longest
 * spans first, no overlap) adds its weight (kind × length: 0.5–1 for names,
 * 0.2–0.4 for categories and stages); a near match within allowedEdits adds
 * half of it.
 */
export function scoreTranscript(text: string, lex: Lexicon): number {
  if (lex.size === 0) return 0;
  const { chunks } = chunksOf(text);
  let score = 0;
  for (let i = 0; i < chunks.length; ) {
    let step = 1;
    for (let n = Math.min(MAX_WORDS, chunks.length - i); n >= 1; n--) {
      const key = spanKey(chunks, i, n);
      if (!key || key.length < 3) continue;
      const m = bestName(key, lex, false);
      if (!m || !spanAllowed(chunks, i, n, m.item)) continue;
      score += m.distance === 0 ? m.item.weight : m.item.weight / 2;
      step = n;
      break;
    }
    i += step;
  }
  return Math.round(score * 1000) / 1000;
}

/** How much one name in the transcript counts against Chrome's own ranking. */
const LEXICON_WEIGHT = 0.2;
/** Chrome lists alternatives best first: each place down costs this much. */
const RANK_STEP = 0.05;

/**
 * Chrome's best guess, unless a lower one names the app's clients, suppliers
 * or brands. For alternative i:
 *
 *   value = −0.05·i + min(0, conf_i − conf_0) + 0.2·score_i
 *
 * The confidence term only counts when both are reported (Chrome gives 0 for
 * "unknown") and never lifts an alternative above Chrome's order. With an
 * empty lexicon, or no names anywhere, the first alternative wins; ties keep
 * Chrome's order.
 */
export function pickAlternative(alts: Array<{ transcript: string; confidence: number }>, lex: Lexicon): { transcript: string; confidence: number; index: number } {
  if (alts.length === 0) return { transcript: "", confidence: 0, index: -1 };
  const c0 = alts[0]!.confidence;
  let best = 0;
  let bestValue = -Infinity;
  alts.forEach((a, i) => {
    const conf = c0 > 0 && a.confidence > 0 ? Math.min(0, a.confidence - c0) : 0;
    const value = -RANK_STEP * i + conf + LEXICON_WEIGHT * scoreTranscript(a.transcript, lex);
    if (value > bestValue + 1e-9) {
      bestValue = value;
      best = i;
    }
  });
  const a = alts[best]!;
  return { transcript: a.transcript, confidence: a.confidence, index: best };
}

/** Case endings kept on a name heard right ("Grundfosul" stays, spelled from the name). */
const ENDINGS = ["ului", "lui", "ul", "ei", "le", "lor", "a"];

/**
 * Rewrites misheard names to the app's spelling, longest spans first (up to 4
 * words). A span changes when its phonetic key is within allowedEdits of
 * exactly one correctable name. What's reported as a correction is a real
 * change of words; fixing only capitals or diacritics ("ferma ionescu" →
 * "Ferma Ionescu"), or keeping a case ending ("grundfosul" → "Grundfosul"),
 * isn't. Numbers, emails, codes and common words are never touched.
 */
export function correctTranscript(text: string, lex: Lexicon): { text: string; corrections: Array<{ heard: string; to: string; kind: Kind }> } {
  const corrections: Array<{ heard: string; to: string; kind: Kind }> = [];
  if (lex.size === 0 || !text.trim()) return { text, corrections };
  const { prefix, parts, chunks } = chunksOf(text);
  const out: string[] = [prefix];
  let i = 0;
  while (i < chunks.length) {
    let done = false;
    for (let n = Math.min(MAX_WORDS, chunks.length - i); n >= 1 && !done; n--) {
      const key = spanKey(chunks, i, n);
      if (!key || key.length < 3) continue;
      const m = bestName(key, lex, true);
      if (!m || !spanAllowed(chunks, i, n, m.item)) continue;
      const heard = chunks.slice(i, i + n).map((c) => c.core).join(" ");
      const heardFold = chunks.slice(i, i + n).map((c) => c.fold).join(" ");
      let to = m.item.text;
      let changed = heardFold !== m.item.fold;
      // The name heard right with a Romanian case ending: keep the ending.
      const ending = heardFold.startsWith(m.item.fold) ? heardFold.slice(m.item.fold.length) : null;
      if (changed && ending && ENDINGS.includes(ending)) {
        to = m.item.text + heard.slice(heard.length - ending.length);
        changed = false;
      }
      out.push(chunks[i]!.lead + to + chunks[i + n - 1]!.trail);
      // The whitespace after the span's last word.
      out.push(parts[2 * (i + n) - 1] ?? "");
      if (changed) corrections.push({ heard, to, kind: m.item.kind });
      i += n;
      done = true;
    }
    if (!done) {
      out.push(parts[2 * i] ?? "", parts[2 * i + 1] ?? "");
      i++;
    }
  }
  return { text: out.join(""), corrections };
}

/**
 * Whether to show the transcript for 2 s before sending:
 * - a name was corrected, or
 * - Chrome is unsure: confidence above 0 and under 0.6 (0 means "not
 *   reported", not "low"), or
 * - it's a single word that isn't a complete answer ("da", "nu", "stop", "gata"…).
 * An empty transcript never needs a check: there's nothing to send.
 */
export function needsCheck(r: { confidence: number; corrections: number; text: string }): boolean {
  const words = foldWords(r.text);
  if (words.length === 0) return false;
  if (r.corrections > 0) return true;
  if (r.confidence > 0 && r.confidence < 0.6) return true;
  return words.length < 2 && !COMMANDS.has(words[0]!);
}
