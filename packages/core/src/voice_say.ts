/**
 * What a Romanian voice should read (docs/voice-plan.md, phase 2). Pure.
 *
 * `sayRo` runs after `speakable` (voice.ts): numbers, money, percentages,
 * dates, times, units and the app's abbreviations become words, with
 * Romanian agreement ("două bucăți", "doi lei", "douăzeci de lei", "o sută
 * unu lei"). `chunkForSpeech` and `firstClause` cut what's read so a voice
 * starts sooner and never gets a sentence long enough for Chrome to drop.
 *
 * Choices for ambiguous cases:
 * - "1.200" is twelve hundred (dot + three digits = thousands); "2.5" or
 *   "2.50" is a decimal; "4.200,50" is Romanian. Plain numbers read in the
 *   masculine counting form ("doi", "doisprezece", "douăzeci și unu").
 * - Decimals: "3,5" → "trei virgulă cinci", unit in the plural, no "de".
 * - Phone numbers and digit runs of 7 or more digits with no thousand dots
 *   (ids, phones) are read digit by digit. Amounts with a currency or unit
 *   are always read as numbers.
 * - Cents: "bani" for lei, "cenți" for euro and dollars.
 * - Dates: "12.12.2026", "12/12/2026", "2026-12-12" and "15.01" (two-digit
 *   month) → "doisprezece decembrie două mii douăzeci și șase"; day 1 is
 *   "întâi". The year is always read.
 * - Times: "14:30" → "ora paisprezece și treizeci", "10:00" → "ora zece",
 *   hour 1 → "ora unu", 2 → "ora două"; a preceding "ora/orele" isn't doubled.
 * - "2 × pompă" → "două bucăți de pompă"; "3 × 4" → "trei ori patru".
 */

type Gender = "m" | "f" | "n";
type Noun = { sg: string; pl: string; g: Gender };

// ── numbers ────────────────────────────────────────────────────────────────

const UNITS = ["zero", "", "", "trei", "patru", "cinci", "șase", "șapte", "opt", "nouă"];
const TEENS = ["zece", "unsprezece", "", "treisprezece", "paisprezece", "cincisprezece", "șaisprezece", "șaptesprezece", "optsprezece", "nouăsprezece"];
const TENS = ["", "", "douăzeci", "treizeci", "patruzeci", "cincizeci", "șaizeci", "șaptezeci", "optzeci", "nouăzeci"];
const DIGITS = ["zero", "unu", "doi", "trei", "patru", "cinci", "șase", "șapte", "opt", "nouă"];

function unit(d: number, g: Gender): string {
  if (d === 1) return g === "f" ? "una" : "unu";
  if (d === 2) return g === "m" ? "doi" : "două";
  return UNITS[d]!;
}

function under1000(n: number, g: Gender): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h === 1) parts.push("o sută");
  else if (h === 2) parts.push("două sute");
  else if (h > 2) parts.push(`${UNITS[h]} sute`);
  if (r > 0 && r < 10) parts.push(unit(r, g));
  else if (r >= 10 && r < 20) parts.push(r === 12 ? (g === "m" ? "doisprezece" : "douăsprezece") : TEENS[r - 10]!);
  else if (r >= 20) {
    const u = r % 10;
    parts.push(u ? `${TENS[Math.floor(r / 10)]} și ${unit(u, g)}` : TENS[Math.floor(r / 10)]!);
  }
  return parts.join(" ");
}

/** A count needs "de" before its noun when its last two digits are 00 or 20–99 ("20 de lei", "101 lei"). */
export function needsDe(n: number): boolean {
  const r = n % 100;
  return n > 0 && (r === 0 || r >= 20);
}

const BIG: Array<{ value: number; noun: Noun }> = [
  { value: 1e9, noun: { sg: "miliard", pl: "miliarde", g: "n" } },
  { value: 1e6, noun: { sg: "milion", pl: "milioane", g: "n" } },
  { value: 1e3, noun: { sg: "mie", pl: "mii", g: "f" } },
];

/**
 * A whole number in words, the forms agreeing with `g` (the noun that
 * follows; "m" for plain counting). 1 alone is "unu"/"una": callers put
 * "un"/"o" before a noun themselves. Up to 999 billions.
 */
export function numberWords(n: number, g: Gender = "m"): string {
  if (!Number.isFinite(n) || n < 0 || n >= 1e12) return digitWise(String(Math.trunc(Math.abs(n))));
  n = Math.trunc(n);
  if (n === 0) return "zero";
  const parts: string[] = [];
  let rest = n;
  for (const b of BIG) {
    const c = Math.floor(rest / b.value);
    rest %= b.value;
    if (c > 0) parts.push(counted(c, b.noun));
  }
  if (rest > 0) parts.push(under1000(rest, g));
  return parts.join(" ");
}

/** "o mie", "două mii", "douăzeci de mii", "un leu", "trei lei", "o sută unu lei". */
function counted(c: number, noun: Noun, written?: string): string {
  if (c === 1) return `${noun.g === "f" ? "o" : "un"} ${written ?? noun.sg}`;
  return `${numberWords(c, noun.g)}${needsDe(c) ? " de " : " "}${written ?? noun.pl}`;
}

function digitWise(s: string): string {
  return s
    .replace(/\D/g, (c) => (c === "+" ? "+" : ""))
    .split("")
    .map((c) => (c === "+" ? "plus" : DIGITS[Number(c)]))
    .join(" ");
}

/** "05" → "zero cinci", "50" → "cincizeci", "5" → "cinci". */
function decimalWords(dec: string): string {
  const zeros = /^0*/.exec(dec)![0].length;
  const tail = dec.slice(zeros);
  return [...Array(zeros).fill("zero"), ...(tail ? [numberWords(Number(tail))] : [])].join(" ");
}

type Parsed = { int: number; dec: string | null };

/** "4.200,50", "1.200", "3,5", "2.5", "4200". */
function parseNumber(s: string): Parsed {
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    const [i, d] = s.replace(/\./g, "").split(",");
    return { int: Number(i), dec: d ?? null };
  }
  const m = /^(\d+)[.,](\d+)$/.exec(s);
  if (m) return { int: Number(m[1]), dec: m[2]! };
  return { int: Number(s), dec: null };
}

/** A number before a noun or unit: "o bucată", "două bucăți", "douăzeci de bucăți", "trei virgulă cinci kilowați". */
function amount(p: Parsed, noun: Noun, written?: { sg?: string; pl?: string }): string {
  if (p.dec !== null && /[1-9]/.test(p.dec)) return `${numberWords(p.int, "m")} virgulă ${decimalWords(p.dec)} ${written?.pl ?? noun.pl}`;
  if (p.int === 0) return `zero ${written?.pl ?? noun.pl}`;
  return p.int === 1 ? counted(1, noun, written?.sg) : counted(p.int, noun, written?.pl);
}

function plain(p: Parsed): string {
  const w = numberWords(p.int, "m");
  return p.dec !== null ? `${w} virgulă ${decimalWords(p.dec)}` : w;
}

// ── tables ─────────────────────────────────────────────────────────────────

/** Unit symbols after a number (case-sensitive). Longer ones first in the pattern. */
const UNIT_TABLE: Record<string, Noun> = {
  kWh: { sg: "kilowatt-oră", pl: "kilowați-oră", g: "m" },
  kVA: { sg: "kilovoltamper", pl: "kilovoltamperi", g: "m" },
  MW: { sg: "megawatt", pl: "megawați", g: "m" },
  kW: { sg: "kilowatt", pl: "kilowați", g: "m" },
  W: { sg: "watt", pl: "wați", g: "m" },
  kV: { sg: "kilovolt", pl: "kilovolți", g: "m" },
  V: { sg: "volt", pl: "volți", g: "m" },
  A: { sg: "amper", pl: "amperi", g: "m" },
  Hz: { sg: "herț", pl: "herți", g: "m" },
  "mm²": { sg: "milimetru pătrat", pl: "milimetri pătrați", g: "m" },
  mm2: { sg: "milimetru pătrat", pl: "milimetri pătrați", g: "m" },
  mm: { sg: "milimetru", pl: "milimetri", g: "m" },
  cm: { sg: "centimetru", pl: "centimetri", g: "m" },
  km: { sg: "kilometru", pl: "kilometri", g: "m" },
  "m²": { sg: "metru pătrat", pl: "metri pătrați", g: "m" },
  m2: { sg: "metru pătrat", pl: "metri pătrați", g: "m" },
  mp: { sg: "metru pătrat", pl: "metri pătrați", g: "m" },
  "m³": { sg: "metru cub", pl: "metri cubi", g: "m" },
  m3: { sg: "metru cub", pl: "metri cubi", g: "m" },
  mc: { sg: "metru cub", pl: "metri cubi", g: "m" },
  m: { sg: "metru", pl: "metri", g: "m" },
  kg: { sg: "kilogram", pl: "kilograme", g: "n" },
  g: { sg: "gram", pl: "grame", g: "n" },
  t: { sg: "tonă", pl: "tone", g: "f" },
  ml: { sg: "mililitru", pl: "mililitri", g: "m" },
  l: { sg: "litru", pl: "litri", g: "m" },
  bar: { sg: "bar", pl: "bari", g: "m" },
  h: { sg: "oră", pl: "ore", g: "f" },
  min: { sg: "minut", pl: "minute", g: "n" },
  rpm: { sg: "rotație pe minut", pl: "rotații pe minut", g: "f" },
  "°C": { sg: "grad Celsius", pl: "grade Celsius", g: "n" },
};

/** "buc" / "buc." after a number, any case. */
const PIECE: Noun = { sg: "bucată", pl: "bucăți", g: "f" };

/**
 * Nouns written as words after a number: the number agrees with them and
 * gets "de" when needed; the noun stays as written. Singular and plural.
 */
const NOUNS: Array<[string, string, Gender]> = [
  ["bucată", "bucăți", "f"], ["zi", "zile", "f"], ["săptămână", "săptămâni", "f"], ["lună", "luni", "f"], ["an", "ani", "m"],
  ["oră", "ore", "f"], ["minut", "minute", "n"], ["secundă", "secunde", "f"], ["metru", "metri", "m"], ["kilogram", "kilograme", "n"],
  ["tonă", "tone", "f"], ["litru", "litri", "m"], ["leu", "lei", "m"], ["ban", "bani", "m"], ["euro", "euro", "m"],
  ["dolar", "dolari", "m"], ["procent", "procente", "n"], ["piesă", "piese", "f"], ["echipament", "echipamente", "n"],
  ["pompă", "pompe", "f"], ["furnizor", "furnizori", "m"], ["client", "clienți", "m"], ["ofertă", "oferte", "f"],
  ["comandă", "comenzi", "f"], ["cerere", "cereri", "f"], ["sarcină", "sarcini", "f"], ["oportunitate", "oportunități", "f"],
  ["set", "seturi", "n"], ["rolă", "role", "f"], ["palet", "paleți", "m"], ["cutie", "cutii", "f"], ["sac", "saci", "m"],
  ["bară", "bare", "f"], ["mesaj", "mesaje", "n"], ["email", "emailuri", "n"], ["to-do", "to-do-uri", "n"], ["lead", "lead-uri", "n"],
  ["variantă", "variante", "f"], ["poziție", "poziții", "f"], ["produs", "produse", "n"], ["motor", "motoare", "n"],
  ["ventilator", "ventilatoare", "n"], ["robinet", "robinete", "n"], ["grad", "grade", "n"], ["etapă", "etape", "f"],
];
const NOUN_BY_WORD = new Map<string, Noun>();
for (const [sg, pl, g] of NOUNS) {
  NOUN_BY_WORD.set(sg, { sg, pl, g });
  NOUN_BY_WORD.set(pl, { sg, pl, g });
}

const CURRENCIES: Array<{ re: string; noun: Noun; cents: Noun }> = [
  { re: "lei|leu|RON|ron|Lei", noun: { sg: "leu", pl: "lei", g: "m" }, cents: { sg: "ban", pl: "bani", g: "m" } },
  { re: "EUR|eur|euro|Euro|€", noun: { sg: "euro", pl: "euro", g: "m" }, cents: { sg: "cent", pl: "cenți", g: "m" } },
  { re: "USD|usd|\\$|dolari|dolar", noun: { sg: "dolar", pl: "dolari", g: "m" }, cents: { sg: "cent", pl: "cenți", g: "m" } },
];

/** Abbreviations read as words. Applied last, so they never meet digits. */
const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bTVA\b/g, "te-ve-a"],
  [/\bCUI\b/g, "ce-u-i"],
  [/\bS\.R\.L\.?(?![\p{L}])/gu, "S-R-L"],
  [/\bSRL\b/gi, "S-R-L"],
  [/\bS\.A\.(?![\p{L}])/gu, "S-A"],
  [/\bSA\b/g, "S-A"],
  [/\bde ex\.\s?/gi, "de exemplu "],
  [/\bex\.\s?/gi, "de exemplu "],
  [/\betc\.?(?![\p{L}])/gu, "etcetera"],
  [/\baprox\.\s?/gi, "aproximativ "],
  [/\bcca\.?\s/gi, "circa "],
  [/\bstr\.\s?/gi, "strada "],
  [/\btel\.\s?/gi, "telefon "],
  [/\bbuc\.?(?![\p{L}])/giu, "bucăți"],
  [/\s&\s/g, " și "],
  [/\s\+\s/g, " plus "],
];

const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

function dateWords(d: number, m: number, y: number | null): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const day = d === 1 ? "întâi" : numberWords(d, "m");
  return [day, MONTHS[m - 1], y !== null ? numberWords(y, "m") : null].filter(Boolean).join(" ");
}

function hourWords(h: number): string {
  if (h === 1) return "unu";
  if (h === 21) return "douăzeci și unu";
  return numberWords(h, "f");
}

// ── sayRo ──────────────────────────────────────────────────────────────────

/** A number as written: Romanian thousands "4.200,50", decimals "3,5" / "2.5", plain "4200". */
const NUM = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`;
/** Not glued to a letter or digit on the left (so "DN50" and "CR10" stay). */
const LEFT = String.raw`(?<![\p{L}\d.,])`;
const NOT_WORD = String.raw`(?![\p{L}\d])`;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const UNIT_RE = Object.keys(UNIT_TABLE)
  .sort((a, b) => b.length - a.length)
  .map(escape)
  .join("|");
const NOUN_RE = [...NOUN_BY_WORD.keys()].sort((a, b) => b.length - a.length).map(escape).join("|");

/** Turns `speakable` text into what a Romanian voice should read. Never throws. */
export function sayRo(text: string): string {
  if (!text) return "";
  try {
    return sayRoUnsafe(text);
  } catch {
    return text;
  }
}

function sayRoUnsafe(input: string): string {
  let s = input;

  // "nr. 3" → "numărul 3" first, so the dot isn't read as a decimal.
  s = s.replace(/\bnr\.\s?/gi, "numărul ");

  // Dates with a year.
  s = s.replace(new RegExp(String.raw`${LEFT}(\d{4})-(\d{2})-(\d{2})${NOT_WORD}`, "gu"), (all, y, m, d) => dateWords(+d, +m, +y) ?? all);
  s = s.replace(new RegExp(String.raw`${LEFT}(\d{1,2})[./](\d{1,2})[./](\d{4})${NOT_WORD}`, "gu"), (all, d, m, y) => dateWords(+d, +m, +y) ?? all);

  // Times: "ora 14:30", "10:00".
  s = s.replace(new RegExp(String.raw`(?:\b(?:ora|orele)\s+)?${LEFT}([01]?\d|2[0-3]):([0-5]\d)${NOT_WORD}`, "giu"), (_all, h, mm) => {
    const min = Number(mm);
    return `ora ${hourWords(Number(h))}${min ? ` și ${min === 1 ? "unu" : numberWords(min, "f")}` : ""}`;
  });

  // Money, currency after or before the amount.
  for (const c of CURRENCIES) {
    const money = (num: string) => {
      const p = parseNumber(num);
      const cents = p.dec === null ? 0 : Number(p.dec.padEnd(2, "0").slice(0, 2));
      if (p.int === 0 && cents > 0) return amount({ int: cents, dec: null }, c.cents);
      const main = amount({ int: p.int, dec: null }, c.noun);
      return cents > 0 ? `${main} și ${amount({ int: cents, dec: null }, c.cents)}` : main;
    };
    s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})\s?(?:${c.re})(?![\p{L}])`, "gu"), (_all, num) => money(num));
    s = s.replace(new RegExp(String.raw`(?<![\p{L}])(?:${c.re})\s?(${NUM})${NOT_WORD}`, "gu"), (_all, num) => money(num));
  }

  // Percentages.
  s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})\s?%`, "gu"), (_all, num) => {
    const p = parseNumber(num);
    const w = numberWords(p.int, "n");
    return `${p.dec !== null ? `${w} virgulă ${decimalWords(p.dec)}` : w} la sută`;
  });

  // Phones and long digit runs: digit by digit.
  s = s.replace(new RegExp(String.raw`${LEFT}\+?\d(?:[ \-]?\d){8,}${NOT_WORD}`, "gu"), (all) => digitWise(all));
  s = s.replace(new RegExp(String.raw`${LEFT}\d{7,}${NOT_WORD}`, "gu"), (all) => digitWise(all));

  // "2 × pompă" → "două bucăți de pompă"; "3 × 4" → "3 ori 4".
  s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})\s?×\s?(?=\d)`, "gu"), "$1 ori ");
  s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})\s?×\s?(?=\p{L})`, "gu"), (_all, num) => `${amount(parseNumber(num), PIECE)} de `);

  // Short dates without a year ("15.01"), when no unit follows.
  s = s.replace(new RegExp(String.raw`${LEFT}(\d{1,2})\.(\d{2})(?![\d.,])(?!\s?(?:${UNIT_RE}|buc)${NOT_WORD})`, "gu"), (all, d, m) => dateWords(+d, +m, null) ?? all);

  // Numbers with a unit symbol, then "buc".
  s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})\s?(${UNIT_RE})${NOT_WORD}`, "gu"), (_all, num, u) => amount(parseNumber(num), UNIT_TABLE[u]!));
  s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})\s?buc(?![\p{L}])\.?`, "giu"), (_all, num) => amount(parseNumber(num), PIECE));

  // Numbers before a known noun, with or without "de".
  s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})(\s+)(de\s+)?(${NOUN_RE})(?![\p{L}])`, "giu"), (_all, num, _sp, de: string | undefined, word: string) => {
    const noun = NOUN_BY_WORD.get(word.toLowerCase());
    const p = parseNumber(num);
    if (!noun) return `${plain(p)} ${de ?? ""}${word}`;
    if (p.dec !== null && /[1-9]/.test(p.dec)) return `${plain(p)} ${word}`;
    if (p.int === 1) return `${noun.g === "f" ? "o" : "un"} ${word}`;
    const w = numberWords(p.int, noun.g);
    return `${w}${de || needsDe(p.int) ? " de " : " "}${word}`;
  });

  // Every other number.
  s = s.replace(new RegExp(String.raw`${LEFT}(${NUM})${NOT_WORD}`, "gu"), (_all, num) => plain(parseNumber(num)));

  for (const [re, to] of ABBREVIATIONS) s = s.replace(re, to);
  return s.replace(/[ \t]+/g, " ").replace(/\s+([.,!?;:])/g, "$1").trim();
}

// ── cutting what's read ────────────────────────────────────────────────────

/** Where a clause may end: punctuation followed by a space (so "4.200,50" never splits), or a spaced dash. */
const CLAUSE_BREAKS: Array<RegExp> = [/[,;]\s/g, /:\s/g, /\s[–—-]\s/g];

function lastBreak(text: string, limit: number, minPos: number): number {
  for (const re of CLAUSE_BREAKS) {
    let best = -1;
    for (const m of text.matchAll(re)) {
      const cut = m[0].startsWith(" ") ? m.index : m.index + 1;
      if (cut <= limit && cut >= minPos) best = cut;
    }
    if (best > 0) return best;
  }
  const space = text.lastIndexOf(" ", limit);
  return space >= minPos ? space : -1;
}

/**
 * Splits a sentence longer than maxChars (default 180) into pieces of at most
 * maxChars, at the best break: comma or semicolon, then colon, then a dash,
 * then a space. A short sentence comes back as it is.
 */
export function chunkForSpeech(sentence: string, opts: { maxChars?: number } = {}): string[] {
  const max = Math.max(20, opts.maxChars ?? 180);
  const out: string[] = [];
  let rest = sentence.trim();
  while (rest.length > max) {
    let cut = lastBreak(rest, max, Math.floor(max * 0.3));
    if (cut <= 0) cut = lastBreak(rest, max, 1);
    if (cut <= 0) cut = max;
    const piece = rest.slice(0, cut).replace(/\s[–—-]$/, "").trim();
    if (piece) out.push(piece);
    rest = rest.slice(cut).replace(/^\s*[–—-]?\s*/, "").trim();
  }
  if (rest) out.push(rest);
  return out.length ? out : [sentence];
}

/**
 * While an answer streams: when its first sentence isn't finished yet but
 * already has a clause break after at least minChars, the clause to read
 * now. Null when a sentence already ended first (splitSentences takes it),
 * or there's no break yet. A comma not followed by a space ("4.200,50", or
 * the stream cut just after it) never counts.
 */
export function firstClause(buffer: string, minChars = 40): { clause: string; rest: string } | null {
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i]!;
    const next = buffer[i + 1];
    if (c === "\n") return null;
    if ((c === "." || c === "!" || c === "?" || c === "…") && next !== undefined && /\s/.test(next)) return null;
    if (i + 1 < minChars) continue;
    if ((c === "," || c === ";" || c === ":") && next !== undefined && /\s/.test(next)) {
      const clause = buffer.slice(0, i + 1).trim();
      return /[\p{L}\p{N}]/u.test(clause) ? { clause, rest: buffer.slice(i + 1).replace(/^\s+/, "") } : null;
    }
    if ((c === "–" || c === "—" || c === "-") && buffer[i - 1] === " " && next === " ") {
      const clause = buffer.slice(0, i).trim();
      return /[\p{L}\p{N}]/u.test(clause) ? { clause, rest: buffer.slice(i + 1).replace(/^\s+/, "") } : null;
    }
  }
  return null;
}
