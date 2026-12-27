/**
 * How an offer's PDF looks (docs/offer-pdf-first-plan.md §3): its texts,
 * columns, style and the order of its sections. DEFAULT_LAYOUT is the firm's
 * template. What is printed as an amount never comes from here. Pure.
 *
 * Saved whole, on the offer and on each format. Everything that comes from
 * outside goes through `changeLayout`, which keeps the result drawable.
 */

export const SECTIONS = ["client", "intro", "table", "mentions", "terms", "closing"] as const;
export const COLUMNS = ["nr", "name", "unit", "qty", "price", "total", "leadTime"] as const;
export const LABELS = ["client", "contact", "mobile", "phone", "email", "subtotal", "discount", "total", "vat", "gross", "mentions", "currency", "delivery", "leadTime", "validity", "payment"] as const;
export const TEXTS = ["title", "greeting", "intro", "currency", "delivery", "closing", "signoff", "signer", "signerTitle"] as const;
export const COLORS = ["text", "warning", "border", "header"] as const;

export type SectionId = (typeof SECTIONS)[number];
export type ColumnKey = (typeof COLUMNS)[number];
export type LabelKey = (typeof LABELS)[number];
export type TextKey = (typeof TEXTS)[number];

export type LayoutColumn = { key: ColumnKey; label: string; /** Second row of the header. */ sub: string | null; /** In points; null = as wide as it needs. */ width: number | null };
export type LayoutBlock =
  | { id: string; kind: "text"; text: string; look: "normal" | "bold" | "warning"; align: "left" | "center" | "right" }
  | { id: string; kind: "table"; head: string[]; rows: string[][] }
  | { id: string; kind: "image"; /** An offerFiles id. */ file: string; width: number; align: "left" | "center" | "right"; caption: string | null }
  | { id: string; kind: "break" };

export type OfferLayout = {
  page: "LETTER" | "A4";
  show: { logo: boolean; company: boolean; strip: boolean; footer: boolean; /** VAT and the total with VAT, under TOTAL. */ vat: boolean };
  textSize: number;
  spacing: "compact" | "normal" | "airy";
  borders: "all" | "rows" | "none";
  /** "#rrggbb"; header: the table header's background, null = none. */
  colors: { text: string; warning: string; border: string; header: string | null };
  /** null = not printed. `delivery`, `signer`, `signerTitle`: "" = what the app writes by itself. */
  texts: Record<TextKey, string | null>;
  labels: Record<LabelKey, string>;
  /** Left to right; a column that isn't here isn't printed. */
  columns: LayoutColumn[];
  /** Top to bottom: sections and blocks' ids; what isn't here isn't printed. */
  sections: string[];
  blocks: LayoutBlock[];
};

const COLUMN: Record<ColumnKey, LayoutColumn> = {
  nr: { key: "nr", label: "Nr.", sub: null, width: 30 },
  name: { key: "name", label: "Denumirea", sub: null, width: null },
  unit: { key: "unit", label: "U.M.", sub: null, width: 33 },
  qty: { key: "qty", label: "Cantitate", sub: null, width: 53.25 },
  price: { key: "price", label: "Pret Unitar", sub: "fara TVA", width: null },
  total: { key: "total", label: "Valoare totala", sub: "fara TVA", width: null },
  leadTime: { key: "leadTime", label: "Termen", sub: "de livrare", width: 80 },
};

/** The firm's template (docs/offer-template-plan.md §1). */
export const DEFAULT_LAYOUT: OfferLayout = {
  page: "LETTER",
  show: { logo: true, company: true, strip: true, footer: true, vat: false },
  textSize: 10,
  spacing: "normal",
  borders: "all",
  colors: { text: "#000000", warning: "#ff0000", border: "#000000", header: null },
  texts: {
    title: "OFERTA Nr. {numar}/{data}",
    greeting: "Stimate partener,",
    intro: "In urma discutiilor purtate, {firma} va prezinta oferta pentru:",
    currency: "este exprimata in RON, nu contine TVA.",
    delivery: "",
    closing: "Asteptam raspunsul dumneavoastra.",
    signoff: "Cu deosebita stima",
    signer: "",
    signerTitle: "",
  },
  labels: {
    client: "Client:", contact: "In atentia:", mobile: "Mob:", phone: "Tel:", email: "e-mail:",
    subtotal: "Subtotal", discount: "Discount", total: "TOTAL", vat: "TVA", gross: "TOTAL CU TVA",
    mentions: "MENTIUNI:", currency: "Valoarea produselor", delivery: "Conditia de livrare", leadTime: "Termen de livrare", validity: "Valabilitate oferta", payment: "Modalitate de plata:",
  },
  columns: (["nr", "name", "unit", "qty", "price", "total"] as const).map((k) => COLUMN[k]),
  sections: [...SECTIONS],
  blocks: [],
};

/** What can be changed, each part on its own. Lists replace the whole list; blocks change by id. */
export type LayoutChange = {
  page?: OfferLayout["page"];
  show?: Partial<OfferLayout["show"]>;
  textSize?: number;
  spacing?: OfferLayout["spacing"];
  borders?: OfferLayout["borders"];
  colors?: Partial<OfferLayout["colors"]>;
  texts?: Partial<Record<TextKey, string | null>>;
  labels?: Partial<Record<LabelKey, string>>;
  columns?: Array<{ key: ColumnKey; label?: string; sub?: string | null; width?: number | null }>;
  sections?: string[];
  /** New ones, or changes to the ones with the same id. A new one goes where `sections` says, else before the closing. */
  blocks?: LayoutBlock[];
  removeBlocks?: string[];
};

export const LAYOUT_LIMITS = { textSize: [8, 13], width: [20, 250], blocks: 12, blockText: 1500, tableRows: 30, tableCols: 6, imageWidth: [40, 450] } as const;
const HEX = /^#[0-9a-f]{6}$/;

const one = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const many = (s: unknown, max: number) => String(s ?? "").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").trim().slice(0, max);

/** The contrast with white paper, 1 to 21. */
function contrast(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** A change that can't be drawn, or would be unreadable; the message is for the user. */
export class LayoutProblem extends Error {}
const refuse = (why: string): never => {
  throw new LayoutProblem(why);
};
const oneOf = <T extends string>(x: unknown, all: readonly T[], what: string): T => (all.includes(x as T) ? (x as T) : refuse(`${what}: alege ${all.join(", ")}.`));
const between = (n: unknown, [min, max]: readonly [number, number], what: string): number => (typeof n === "number" && n >= min && n <= max ? Math.round(n * 4) / 4 : refuse(`${what}: între ${min} și ${max}.`));

function cleanBlock(b: LayoutBlock): LayoutBlock {
  const id = one(b.id, 40);
  if (!/^[a-z0-9-]+$/.test(id) || (SECTIONS as readonly string[]).includes(id)) refuse("Id-ul unui bloc are doar litere mici, cifre și cratimă, și nu e numele unei secțiuni.");
  const align = (x: unknown) => oneOf(x ?? "left", ["left", "center", "right"] as const, "Alinierea");
  switch (b.kind) {
    case "text": {
      const text = many(b.text, LAYOUT_LIMITS.blockText);
      if (!text) refuse("Textul adăugat e gol.");
      return { id, kind: "text", text, look: oneOf(b.look ?? "normal", ["normal", "bold", "warning"] as const, "Stilul textului"), align: align(b.align) };
    }
    case "table": {
      const cols = Math.max(b.head?.length ?? 0, ...(b.rows ?? []).map((r) => r.length));
      if (!cols || !b.rows?.length) refuse("Tabelul adăugat e gol.");
      if (cols > LAYOUT_LIMITS.tableCols || b.rows.length > LAYOUT_LIMITS.tableRows) refuse(`Un tabel adăugat are cel mult ${LAYOUT_LIMITS.tableCols} coloane și ${LAYOUT_LIMITS.tableRows} de rânduri.`);
      const row = (r: string[]) => Array.from({ length: cols }, (_, i) => one(r[i], 300));
      return { id, kind: "table", head: b.head?.length ? row(b.head) : [], rows: b.rows.map(row) };
    }
    case "image":
      return { id, kind: "image", file: one(b.file, 64) || refuse("Poza nu are fișier."), width: between(b.width, LAYOUT_LIMITS.imageWidth, "Lățimea pozei"), align: align(b.align), caption: one(b.caption, 200) || null };
    case "break":
      return { id, kind: "break" };
    default:
      return refuse("Bloc necunoscut.");
  }
}

/** The layout after a change. Throws LayoutProblem when the result couldn't be an offer. */
export function changeLayout(was: OfferLayout, c: LayoutChange): OfferLayout {
  const next: OfferLayout = structuredClone(was);
  if (c.page !== undefined) next.page = oneOf(c.page, ["LETTER", "A4"] as const, "Pagina");
  for (const [k, x] of Object.entries(c.show ?? {})) if (k in next.show && typeof x === "boolean") next.show[k as keyof OfferLayout["show"]] = x;
  if (c.textSize !== undefined) next.textSize = between(c.textSize, LAYOUT_LIMITS.textSize, "Mărimea textului");
  if (c.spacing !== undefined) next.spacing = oneOf(c.spacing, ["compact", "normal", "airy"] as const, "Spațierea");
  if (c.borders !== undefined) next.borders = oneOf(c.borders, ["all", "rows", "none"] as const, "Liniile tabelului");
  for (const k of COLORS) {
    const x = c.colors?.[k];
    if (x === undefined) continue;
    if (x === null) {
      if (k !== "header") refuse("Doar fundalul capului de tabel poate lipsi.");
      next.colors.header = null;
      continue;
    }
    const hex = x.trim().toLowerCase();
    if (!HEX.test(hex)) refuse(`Culoarea „${one(x, 20)}” nu e validă; scrie-o ca #rrggbb.`);
    const c21 = contrast(hex);
    if ((k === "text" || k === "warning") && c21 < 3) refuse("Culoarea textului e prea deschisă ca să se citească pe hârtie.");
    // The text on it stays readable.
    if (k === "header" && c21 > 3) refuse("Fundalul capului de tabel e prea închis pentru textul de pe el.");
    next.colors[k] = hex;
  }
  for (const k of TEXTS) {
    const x = c.texts?.[k];
    if (x === undefined) continue;
    next.texts[k] = x === null ? null : one(x, 500);
    if (k === "title" && !next.texts.title?.includes("{numar}")) refuse("Titlul trebuie să aibă numărul ofertei: {numar}.");
  }
  for (const k of LABELS) if (c.labels?.[k] !== undefined) next.labels[k] = one(c.labels[k], 60);
  if (c.columns) {
    const keys = c.columns.map((x) => oneOf(x.key, COLUMNS, "Coloana"));
    if (new Set(keys).size !== keys.length) refuse("O coloană apare de două ori.");
    if (!keys.includes("name") || !(keys.includes("total") || keys.includes("price"))) refuse("Tabelul are nevoie de denumire și de preț sau valoare.");
    next.columns = c.columns.map((x) => {
      const base = was.columns.find((y) => y.key === x.key) ?? COLUMN[x.key];
      return {
        key: x.key,
        label: x.label === undefined ? base.label : one(x.label, 40),
        sub: x.sub === undefined ? base.sub : one(x.sub, 40) || null,
        width: x.key === "name" ? null : x.width === undefined ? base.width : x.width === null ? null : between(x.width, LAYOUT_LIMITS.width, "Lățimea unei coloane"),
      };
    });
    if (next.columns.reduce((s, x) => s + (x.width ?? (x.key === "name" ? 120 : 71)), 0) > 477) refuse("Coloanele nu încap pe lățimea paginii; fă-le mai înguste sau scoate una.");
  }
  const gone = new Set(c.removeBlocks);
  next.blocks = next.blocks.filter((b) => !gone.has(b.id));
  next.sections = next.sections.filter((s) => !gone.has(s));
  for (const b of c.blocks ?? []) {
    const clean = cleanBlock(b);
    const at = next.blocks.findIndex((x) => x.id === clean.id);
    if (at >= 0) next.blocks[at] = clean;
    else {
      next.blocks.push(clean);
      const before = next.sections.indexOf("closing");
      next.sections.splice(before < 0 ? next.sections.length : before, 0, clean.id);
    }
  }
  if (next.blocks.length > LAYOUT_LIMITS.blocks) refuse(`Cel mult ${LAYOUT_LIMITS.blocks} blocuri adăugate.`);
  if (c.sections) {
    const known = new Set<string>([...SECTIONS, ...next.blocks.map((b) => b.id)]);
    const unknown = c.sections.find((s) => !known.has(s));
    if (unknown) refuse(`Secțiune necunoscută: ${one(unknown, 40)}.`);
    if (new Set(c.sections).size !== c.sections.length) refuse("O secțiune apare de două ori.");
    next.sections = [...c.sections];
  }
  if (!next.sections.includes("table")) refuse("Tabelul cu produse nu se poate scoate.");
  return next;
}

/** A layout as a format: without the pictures of one opportunity. */
export function formatLayout(l: OfferLayout): OfferLayout {
  const images = new Set(l.blocks.flatMap((b) => (b.kind === "image" ? [b.id] : [])));
  return { ...l, blocks: l.blocks.filter((b) => !images.has(b.id)), sections: l.sections.filter((s) => !images.has(s)) };
}

/** Everything in it that someone wrote, for the checks on what reaches the client. */
export function layoutTexts(l: OfferLayout): string[] {
  return [
    ...Object.values(l.texts).filter((x): x is string => !!x),
    ...Object.values(l.labels),
    ...l.columns.flatMap((c) => [c.label, c.sub ?? ""]),
    ...l.blocks.flatMap((b) => (b.kind === "text" ? [b.text] : b.kind === "table" ? [...b.head, ...b.rows.flat()] : b.kind === "image" ? [b.caption ?? ""] : [])),
  ].filter(Boolean);
}

/** What the client should see and this layout hides; said before the user confirms. */
export function layoutWarnings(l: OfferLayout): string[] {
  const no = (id: SectionId) => !l.sections.includes(id);
  return [
    ...(!l.show.company ? ["Datele firmei (CUI, Reg. Com., bancă, IBAN) nu apar pe ofertă."] : []),
    ...(!l.show.footer ? ["Contactul firmei din subsol nu apare pe ofertă."] : []),
    ...(no("client") ? ["Datele clientului nu apar pe ofertă."] : []),
    ...(no("terms") ? ["Condițiile (TVA, livrare, valabilitate, plată) nu apar pe ofertă."] : l.texts.currency === null ? ["Fraza că prețurile nu conțin TVA nu apare pe ofertă."] : []),
    ...(l.columns.some((c) => c.key === "total") ? [] : ["Valoarea fiecărei linii nu apare în tabel."]),
  ];
}

const SECTION_NAME: Record<SectionId, string> = { client: "clientul", intro: "introducerea", table: "tabelul", mentions: "mențiunile", terms: "condițiile", closing: "încheierea" };
const TEXT_NAME: Record<TextKey, string> = { title: "titlul", greeting: "salutul", intro: "introducerea", currency: "fraza despre TVA", delivery: "condiția de livrare", closing: "încheierea", signoff: "salutul final", signer: "semnatarul", signerTitle: "funcția semnatarului" };
const SHOW_NAME: Record<keyof OfferLayout["show"], string> = { logo: "Logo-ul", company: "Datele firmei", strip: "Banda cu poze", footer: "Subsolul", vat: "TVA și totalul cu TVA" };
const SPACING = { compact: "strânsă", normal: "normală", airy: "aerisită" } as const;
const BORDERS = { all: "toate", rows: "doar între rânduri", none: "fără" } as const;

/** One text for equal values: the database gives an object's keys back in another order. */
const same = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** The differences, as the user reads them. */
export function layoutDiff(a: OfferLayout, b: OfferLayout): string[] {
  const out: string[] = [];
  if (a.page !== b.page) out.push(`Pagina: ${b.page === "A4" ? "A4" : "Letter"}`);
  for (const k of Object.keys(b.show) as Array<keyof OfferLayout["show"]>) if (a.show[k] !== b.show[k]) out.push(`${SHOW_NAME[k]}: ${b.show[k] ? "apare" : "nu apare"}`);
  if (a.textSize !== b.textSize) out.push(`Mărimea textului: ${a.textSize} → ${b.textSize}`);
  if (a.spacing !== b.spacing) out.push(`Spațierea: ${SPACING[b.spacing]}`);
  if (a.borders !== b.borders) out.push(`Liniile tabelului: ${BORDERS[b.borders]}`);
  if (COLORS.some((k) => a.colors[k] !== b.colors[k])) out.push("Culorile se schimbă");
  for (const k of TEXTS) if (a.texts[k] !== b.texts[k]) out.push(`Textul: ${TEXT_NAME[k]} ${b.texts[k] === null ? "nu apare" : b.texts[k] === "" ? "cel obișnuit" : `„${one(b.texts[k], 160)}”`}`);
  const labels = LABELS.filter((k) => a.labels[k] !== b.labels[k]);
  for (const k of labels) out.push(`Eticheta „${a.labels[k]}” → „${b.labels[k]}”`);
  if (same(a.columns) !== same(b.columns)) out.push(`Coloanele: ${b.columns.map((c) => c.label || c.key).join(", ")}`);
  const was = new Map(a.blocks.map((x) => [x.id, same(x)]));
  for (const x of b.blocks) {
    if (was.get(x.id) === same(x)) continue;
    const what = x.kind === "text" ? `text „${one(x.text, 160)}”` : x.kind === "table" ? `tabel cu ${x.rows.length} rânduri` : x.kind === "image" ? "poză" : "pagină nouă";
    out.push(`${was.has(x.id) ? "Schimbat" : "Adăugat"}: ${what}`);
  }
  for (const x of a.blocks) if (!b.blocks.some((y) => y.id === x.id)) out.push(`Scos: ${x.kind === "text" ? `textul „${one(x.text, 80)}”` : x.kind === "table" ? "tabelul adăugat" : x.kind === "image" ? "poza" : "pagina nouă"}`);
  if (a.sections.join() !== b.sections.join()) out.push(`Ordinea: ${b.sections.map((s) => SECTION_NAME[s as SectionId] ?? "blocul adăugat").join(", ")}`);
  return out;
}
