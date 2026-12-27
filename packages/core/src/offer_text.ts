/**
 * Checks on the offer texts Claude writes (docs/offer-template-plan.md §3):
 * product names, notes, red warnings, delivery times, the file's subject and
 * "Mentiuni". A number, a unit or a code that isn't in what Claude was given,
 * a supplier's name or a cost, and the whole line keeps the text it had.
 * Amounts never come from here. Pure.
 */

export type LineText = { name: string; note: string | null; warning: string | null; leadTime: string | null };

export type LineFacts = {
  /** The text before Claude: its codes and sizes must still be in the new one. */
  original: string;
  current: LineText;
  /** The piece as the client asked for it: description, brand, specs, notes. */
  piece: string[];
  /** What the supplier said about it: warranty, notes. */
  offered: string[];
  leadDays: number | null;
};

export type TextFacts = {
  lines: LineFacts[];
  need: string | null;
  /** The user's request counts as a source. */
  request: string | null;
  topic: string | null;
  mentions: string | null;
  /** Supplier names that must not reach the client (supplierNames). */
  secretNames: string[];
  /** What the firm pays: unit prices, transport. */
  costs: number[];
};

export type WrittenText = { topic: string; mentions: string | null; lines: Array<{ n: number } & LineText> };
export type CheckedText = { topic: string | null; mentions: string | null; lines: LineText[]; /** For the user, in Romanian. */ kept: string[] };

export const TEXT_LIMITS = { name: 300, note: 600, warning: 600, leadTime: 120, topic: 80, mentions: 1500 } as const;

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const NUMBER = /^\d/;
/** "10,0" and "10" are the same; "1.200" is 1200. */
function num(s: string): string {
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return s.replace(/\./g, "");
  const x = s.replace(/,/g, ".");
  return /^\d+\.\d+$/.test(x) ? x.replace(/\.?0+$/, "") : x;
}

/** "DN50 x 2,5 mm" → dn, 50, x, 2.5, mm */
const atoms = (s: string): string[] => (fold(s).match(/\d+(?:[.,]\d+)*|[a-zø°%]+/g) ?? []).map((a) => (NUMBER.test(a) ? num(a) : a));

const UNIT_GROUPS = [
  ["mm"], ["cm"], ["m", "metri", "metru", "ml"], ["km"], ["kg"], ["g", "gr"], ["t", "tone"], ["kw"], ["w"], ["kva"], ["kv"], ["v", "vdc", "vac"], ["a"], ["ma"], ["bar"], ["mbar"], ["mpa"],
  ["l", "litri", "litru"], ["hz"], ["rpm"], ["nm"], ["%"], ["°c", "°"], ["zi", "zile"], ["saptamana", "saptamani"], ["luna", "luni"], ["an", "ani"], ["ora", "ore", "h"], ["buc", "bucati", "bucata"],
];
const UNIT = new Map(UNIT_GROUPS.flatMap((g) => g.map((u) => [u, g[0]!] as const)));

type Source = { atoms: string[]; has: Set<string>; units: Map<string, Set<string>> };
function source(texts: Array<string | null | undefined>): Source {
  // "|" keeps two texts from reading as one code.
  const all = texts.flatMap((t) => (t ? [...atoms(t), "|"] : []));
  const units = new Map<string, Set<string>>();
  all.forEach((a, i) => {
    const unit = NUMBER.test(a) ? UNIT.get(all[i + 1] ?? "") : undefined;
    if (unit) units.set(a, (units.get(a) ?? new Set()).add(unit));
  });
  return { atoms: all, has: new Set(all), units };
}

const follows = (all: string[], part: string[]) => all.some((_, i) => part.every((p, k) => all[i + k] === p));

/** Capitals that aren't a code or a brand. */
const PLAIN_CAPITALS = new Set(["non", "atentie", "produs", "inlocuitor", "nu"]);
const capitals = (s: string): string[] => (s.normalize("NFC").match(/(?<![\p{L}\d])\p{Lu}{2,}(?![\p{L}\d])/gu) ?? []).filter((w) => !PLAIN_CAPITALS.has(fold(w)));

/** The first number, size or code in `text` that the source doesn't have. */
function notInSource(text: string, s: Source): string | null {
  // Codes and sizes written as one word: "6205-2RS", "40x60x10", "8mm".
  for (const raw of fold(text).match(/[a-z0-9ø°%]+(?:[.,/:+_-][a-z0-9ø°%]+)*/g) ?? []) {
    if (!/\d/.test(raw)) continue;
    const a = atoms(raw);
    const size = a.length === 2 && NUMBER.test(a[0]!) && UNIT.has(a[1]!) && s.has.has(a[0]!);
    if (!size && !follows(s.atoms, a)) return raw;
  }
  // "8 cm" where the source says 8 mm.
  const all = atoms(text);
  for (const [i, a] of all.entries()) {
    const known = s.units.get(a);
    const unit = UNIT.get(all[i + 1] ?? "");
    if (known && unit && !known.has(unit)) return `${a} ${all[i + 1]}`;
  }
  return capitals(text).find((w) => !s.has.has(fold(w))) ?? null;
}

/** What the new text dropped from the original: a size, a code, a brand in capitals. */
function dropped(original: string, text: string): string | null {
  const now = new Set(atoms(text));
  const words = /\p{Ll}/u.test(original) ? capitals(original).map(fold) : [];
  return [...atoms(original).filter((a) => NUMBER.test(a)), ...words].find((a) => !now.has(a)) ?? null;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const named = (text: string, name: string) => new RegExp(`(?<![a-z0-9])${escape(fold(name))}(?![a-z0-9])`).test(fold(text));

/**
 * The names to keep from the client: the supplier's full and short name, and
 * its site. Not one the client wrote or that is the piece's brand.
 */
export function supplierNames(suppliers: Array<{ name: string; shortName: string; website: string | null }>, clientTexts: Array<string | null>): string[] {
  const said = clientTexts.filter(Boolean).join("\n");
  const host = (w: string | null) => w?.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0] || null;
  return [...new Set(suppliers.flatMap((s) => [s.name.trim(), s.shortName.trim(), host(s.website)]))]
    .filter((n): n is string => !!n && n.length >= 3 && !named(said, n))
    .sort((a, b) => b.length - a.length);
}

const AMOUNT = /\d{1,3}(?:[. \u00a0]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/g;

/**
 * Why a text someone typed can't be printed on the offer, or null: it names a
 * supplier, or has a cost. A plain number equal to a cost is innocent ("250
 * bar"); with bani or a currency it isn't.
 */
export function leak(text: string, names: string[], costs: number[]): string | null {
  const name = names.find((n) => named(text, n));
  if (name) return `numește furnizorul (${name})`;
  for (const m of text.matchAll(AMOUNT)) {
    const raw = m[0];
    const grouped = /^\d{1,3}(?:[. \u00a0]\d{3})+(?:,\d+)?$/.test(raw);
    const n = Number((grouped ? raw.replace(/[. \u00a0]/g, "") : raw).replace(",", "."));
    const around = `${text.slice(Math.max(0, m.index - 5), m.index)}|${text.slice(m.index + raw.length, m.index + raw.length + 6)}`;
    const money = /(lei|ron|eur|€|\$|usd)\s*\||\|\s*(lei|ron|eur|€|\$|usd)/i.test(around) || /[.,]\d{2}$/.test(raw);
    if (money && costs.some((c) => Math.abs(c - n) < 0.005)) return `conține ${raw}, cât costul de la furnizor`;
  }
  return null;
}

/** Supplier text for Claude, without who wrote it. */
export const hideNames = (text: string, names: string[]): string =>
  names.reduce((t, n) => t.replace(new RegExp(`(?<![\\p{L}\\d])${escape(n)}(?![\\p{L}\\d])`, "giu"), "[...]"), text);

const MONEY = /(\d\s*(lei|ron|eur|euro|usd)(?![a-z]))|((?<![a-z])(lei|ron|eur|euro|usd)\s*\d)|[€$£]/;
const INSIDE = /(?<![a-z])(marja|marje|adaos|adaosul|furnizor[a-z]*|achizitie)(?![a-z])/;

/** Why a text can't go to the client, or null. `open`: the texts in which a number equal to a cost is innocent. */
function forbidden(text: string, f: TextFacts, open: Source): string | null {
  const t = fold(text);
  if (/https?:|www\.|\S@\S/.test(t)) return "conține un link sau o adresă";
  if (MONEY.test(t)) return "conține o sumă";
  const name = f.secretNames.find((n) => named(text, n));
  if (name) return `numește furnizorul (${name})`;
  if (INSIDE.test(t)) return "vorbește despre furnizor sau adaos";
  const costs = new Set(f.costs.map((c) => num(String(c))));
  const cost = atoms(text).find((a) => costs.has(a) && !open.has.has(a));
  return cost ? `conține ${cost}, cât costul de la furnizor` : null;
}

/** One line of text; `lines`: keeps the line breaks. */
function clean(s: string | null | undefined, max: number, lines = false): string | null {
  const t = (s ?? "").replace(lines ? /[^\S\n]+/g : /\s+/g, " ").replace(/ ?\n\s*/g, "\n").trim();
  return t && t.length <= max ? t : t ? `${t.slice(0, max - 1).trimEnd()}…` : null;
}

/**
 * Claude's text against what it was given. Without a request from the user, a
 * field Claude left empty keeps what it had, so a warning can't vanish.
 */
export function checkOfferText(w: WrittenText, f: TextFacts): CheckedText {
  const kept: string[] = [];
  const mayEmpty = !!f.request;
  const lines = f.lines.map((l, i): LineText => {
    const refuse = (why: string) => {
      kept.push(`Linia ${i + 1} a rămas cum era: textul lui Claude ${why}.`);
      return l.current;
    };
    const mine = w.lines.filter((x) => x.n === i + 1);
    const name = clean(mine[0]?.name, TEXT_LIMITS.name);
    if (mine.length !== 1 || !name) return refuse("lipsește");
    const x = mine[0]!;
    const next: LineText = {
      name,
      note: clean(x.note, TEXT_LIMITS.note, true) ?? (mayEmpty ? null : l.current.note),
      warning: clean(x.warning, TEXT_LIMITS.warning, true) ?? (mayEmpty ? null : l.current.warning),
      leadTime: clean(x.leadTime, TEXT_LIMITS.leadTime) ?? l.current.leadTime,
    };
    const client = [l.original, ...l.piece, f.request, l.current.name, l.current.note, l.current.warning];
    const about = [next.name, next.note, next.warning].filter(Boolean).join("\n");
    const bad = forbidden(`${about}\n${next.leadTime === l.current.leadTime ? "" : (next.leadTime ?? "")}`, f, source([...client, f.need, l.leadDays === null ? null : `${l.leadDays} zile`]));
    if (bad) return refuse(bad);
    // The name only from this piece's own texts: a code from another piece would sell the wrong product.
    const own = source([...client, ...l.offered]);
    const all = source([...client, ...l.offered, f.need]);
    const extra = notInSource(next.name, own) ?? notInSource([next.note, next.warning].filter(Boolean).join("\n"), all);
    if (extra) return refuse(`conține „${extra}”, care nu e în datele piesei`);
    const gone = dropped(l.original, about);
    if (gone) return refuse(`nu mai conține „${gone}”`);
    if (next.leadTime && next.leadTime !== l.current.leadTime) {
      const said = [...l.offered, f.request, l.current.leadTime];
      const extraTime = notInSource(next.leadTime, source([...said, l.leadDays === null ? null : `${l.leadDays} zile`]));
      const stock = /(?<![a-z])stoc/;
      const known = /\d/.test(next.leadTime) || (stock.test(fold(next.leadTime)) && (l.leadDays === 0 || said.some((s) => s && stock.test(fold(s)))));
      if (extraTime || !known) return refuse(`are un termen de livrare nesigur („${next.leadTime}”)`);
    }
    return next;
  });

  const everything = source([f.need, f.request, f.topic, f.mentions, ...f.lines.flatMap((l) => [l.original, ...l.piece, ...l.offered, l.current.name, l.current.note])]);
  const open = source([f.need, f.request, f.topic, f.mentions, ...f.lines.flatMap((l) => [l.original, ...l.piece])]);
  const whole = (label: string, text: string | null, before: string | null): string | null => {
    if (!text || text === before) return text ?? before;
    const extra = notInSource(text, everything);
    const bad = forbidden(text, f, open) ?? (extra && `conține „${extra}”, care nu e în date`);
    if (bad) kept.push(`${label}: textul lui Claude ${bad}, deci nu l-am folosit.`);
    return bad ? before : text;
  };
  const mentions = clean(w.mentions, TEXT_LIMITS.mentions, true);
  return {
    topic: whole("Subiectul fișierului", clean(w.topic, TEXT_LIMITS.topic), f.topic),
    mentions: !mentions && mayEmpty ? null : whole("Mențiuni", mentions, f.mentions),
    lines,
    kept,
  };
}

/**
 * Delivery times after a rewrite: the same one on every line goes back to the
 * offer's own row, different ones stay on their lines.
 */
export function settleLeadTimes(offer: string | null, lines: Array<string | null>): { offer: string | null; lines: Array<string | null> } {
  if (lines.every((l) => l === null)) return { offer, lines };
  const all = lines.map((l) => l ?? offer);
  if (all[0] && all.every((l) => l === all[0])) return { offer: all[0], lines: all.map(() => null) };
  return { offer: null, lines: all };
}
