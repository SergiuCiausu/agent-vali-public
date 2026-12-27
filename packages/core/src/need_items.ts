/**
 * The need split into what's asked of suppliers (plan.md §5 stage 1, step 1).
 * Claude proposes, the user edits; both go through cleanNeedItem before
 * they're stored.
 *
 * Two kinds:
 * - piece: quoted on its own; any supplier, several per supplier.
 * - equipment: an assembly delivered complete by ONE supplier at ONE price.
 *   Its parts live in `components`, so everything downstream (requests,
 *   quotes, comparison, offer, orders) sees one line and one supplier.
 * Services (montaj, transport…) are not items: the split lists them aside.
 */
import { fixDiacritics } from "./romanian";

export const NEED_ITEMS_MAX = 40;
export const NEED_COMPONENTS_MAX = 30;

export type NeedKind = "piece" | "equipment";

export type NeedComponent = {
  description: string;
  qty: number | null;
  unit: string | null;
  specs: string | null;
};

export type NeedItemInput = {
  kind: NeedKind;
  description: string;
  category: string | null;
  brand: string | null;
  qty: number | null;
  unit: string | null;
  specs: string | null;
  notes: string | null;
  components: NeedComponent[];
};

type Raw<T> = Partial<Record<keyof T, unknown>>;

const text = (v: unknown, max: number): string | null => {
  const s = fixDiacritics(String(v ?? "").replace(/[ \t]+/g, " ").trim());
  return s ? s.slice(0, max) : null;
};

const quantity = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
};

export function cleanNeedComponent(raw: Raw<NeedComponent>): NeedComponent | null {
  const description = text(raw.description, 300);
  if (!description) return null;
  return { description, qty: quantity(raw.qty), unit: text(raw.unit, 20), specs: text(raw.specs, 500) };
}

export function cleanNeedItem(raw: Raw<NeedItemInput>): NeedItemInput | null {
  const description = text(raw.description, 300);
  if (!description) return null;
  const kind: NeedKind = raw.kind === "equipment" ? "equipment" : "piece";
  const components =
    kind === "equipment" && Array.isArray(raw.components)
      ? (raw.components as Raw<NeedComponent>[])
          .map(cleanNeedComponent)
          .filter((c): c is NeedComponent => c !== null)
          .slice(0, NEED_COMPONENTS_MAX)
      : [];
  return {
    kind,
    description,
    category: text(raw.category, 80),
    brand: text(raw.brand, 80),
    qty: quantity(raw.qty),
    unit: text(raw.unit, 20),
    specs: text(raw.specs, 1000),
    notes: text(raw.notes, 1000),
    components,
  };
}

export function cleanNeedItems(raw: Array<Raw<NeedItemInput>>): NeedItemInput[] {
  return raw.map(cleanNeedItem).filter((i): i is NeedItemInput => i !== null).slice(0, NEED_ITEMS_MAX);
}

/** Rows stored before equipment existed have no kind: they are pieces. */
export const itemKind = (k: NeedKind | null | undefined): NeedKind => k ?? "piece";

export const itemKindLabel = (k: NeedKind | null | undefined): string => (itemKind(k) === "equipment" ? "Echipament" : "Piesă");

/** "2 × pompă CR 10 (5 kW)" */
export function componentText(c: NeedComponent): string {
  const qty = c.qty !== null ? `${String(c.qty).replace(".", ",")}${c.unit && c.unit !== "buc" ? ` ${c.unit}` : ""} × ` : "";
  return `${qty}${c.description}${c.specs ? ` (${c.specs})` : ""}`;
}

/** "3 piese · 1 echipament" */
export function kindSummary(items: Array<{ kind?: NeedKind | null }>): string {
  const eq = items.filter((i) => itemKind(i.kind) === "equipment").length;
  const pc = items.length - eq;
  return [
    pc ? `${pc} ${pc === 1 ? "piesă" : "piese"}` : null,
    eq ? `${eq} ${eq === 1 ? "echipament" : "echipamente"}` : null,
  ].filter(Boolean).join(" · ");
}

// -----------------------------------------------------------------------------
// Whole equipment or only the listed products (docs/item-scope-plan.md)
// -----------------------------------------------------------------------------

/** Not sure whether the client wants these as one equipment or as separate products. Same `group` on each item of a group. */
export type UnsureScope = { group: string; name: string; why: string };

/** The same text on every item, else null. */
const shared = (values: Array<string | null>): string | null => (values.length && values.every((v) => v === values[0]) ? values[0]! : null);

/** The pieces as one equipment: each piece becomes a component, the specs and brand kept in its text. */
export function toEquipment(items: NeedItemInput[], name: string): NeedItemInput {
  const brand = shared(items.map((i) => i.brand));
  const components = items.flatMap((i) =>
    i.kind === "equipment"
      ? i.components
      : [{ description: i.description, qty: i.qty, unit: i.unit, specs: [brand ? null : i.brand, i.specs].filter(Boolean).join(", ") || null }],
  );
  return cleanNeedItem({
    kind: "equipment",
    description: name.trim() || items[0]!.description,
    category: shared(items.map((i) => i.category)) ?? items.find((i) => i.category)?.category ?? null,
    brand,
    qty: 1,
    unit: "buc",
    specs: null,
    notes: items.map((i) => i.notes).filter(Boolean).join(" ") || null,
    components,
  })!;
}

/** An equipment as one piece per component. With 2 equipments of 3 pumps each, 6 pumps. */
export function toPieces(item: NeedItemInput): NeedItemInput[] {
  if (item.kind !== "equipment" || !item.components.length) return [{ ...item, kind: "piece", components: [] }];
  const times = item.qty && item.qty > 1 ? item.qty : 1;
  return item.components.map((c) => ({
    kind: "piece",
    description: c.description,
    category: item.category,
    brand: item.brand,
    qty: c.qty !== null ? Math.round(c.qty * times * 1000) / 1000 : times > 1 ? times : null,
    unit: c.unit,
    specs: c.specs,
    notes: null,
    components: [],
  }));
}

/**
 * The split's unsure groups as one mark per item (same order as `items`), or
 * null. A group is two pieces or more, or one equipment; an item in two groups
 * stays in the first.
 */
export function unsureMarks(
  items: Array<{ kind?: unknown }>,
  groups: Array<{ name: string; items: number[]; why: string }>,
): Array<UnsureScope | null> {
  const out: Array<UnsureScope | null> = items.map(() => null);
  groups.forEach((g, k) => {
    const at = [...new Set(g.items)].filter((i) => Number.isInteger(i) && i >= 0 && i < items.length && !out[i]);
    const one = at.length === 1 && items[at[0]!]!.kind === "equipment";
    const pieces = at.length >= 2 && at.every((i) => items[i]!.kind !== "equipment");
    const name = text(g.name, 120);
    if (!name || (!one && !pieces)) return;
    for (const i of at) out[i] = { group: `g${k + 1}`, name, why: text(g.why, 300) ?? "" };
  });
  return out;
}

/** A group the split wasn't sure about, with the items still marked. */
export type UnsureGroup = UnsureScope & { itemIds: string[]; items: string[] };

/** The marked groups, in list order: what is asked before any request. */
export function unsureGroups(items: ReadonlyArray<{ _id: string; description: string; unsureScope?: UnsureScope | null }>): UnsureGroup[] {
  const out = new Map<string, UnsureGroup>();
  for (const i of items) {
    const m = i.unsureScope;
    if (!m) continue;
    const g = out.get(m.group) ?? { ...m, itemIds: [], items: [] };
    g.itemIds.push(i._id);
    g.items.push(i.description);
    out.set(m.group, g);
  }
  return [...out.values()];
}

/** Why nothing is asked of suppliers yet: the model reads it, then asks the user. */
export function unsureText(names: readonly string[]): string {
  const list = names.map((n) => `„${n}”`).join(", ");
  return `Nu e clar dacă clientul vrea echipamentul întreg sau doar produsele enumerate: ${list}. Nu s-a cerut nimic furnizorilor. Arată-i utilizatorului alegerea (askItemScope) și aplic-o cu setItemScope; nicio cerere până atunci.`;
}

const folded = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const WHOLE = /\b(complet[a-z]*|intreg[a-z]*|ansamblu[a-z]*|la cheie|montat[a-z]*|impreuna)\b/;
const SEPARATE = /\b(doar|numai|separat[a-z]*|individual[a-z]*|bucata)\b/;
/** The first word of a name that says something (not "de", "cu"…), cut so endings don't matter. */
const stem = (s: string) => folded(s).split(" ").find((w) => w.length >= 4)?.slice(0, 5) ?? null;

/**
 * The groups a question for the client settles: it asks whole or separate, and
 * it is on one of the group's items, or names the group, or there is only one.
 * Their mark goes, as with setItemScope ask_client: the question now holds the requests.
 */
export function groupsAskedBy(text: string, needItemId: string | null, groups: readonly UnsureGroup[]): string[] {
  const t = folded(text);
  if (!groups.length || !WHOLE.test(t) || !SEPARATE.test(t)) return [];
  if (needItemId) {
    const own = groups.filter((g) => g.itemIds.includes(needItemId));
    if (own.length) return own.map((g) => g.group);
  }
  if (groups.length === 1) return [groups[0]!.group];
  const words = new Set(t.split(" ").map((w) => w.slice(0, 5)));
  return groups.filter((g) => [g.name, ...g.items].some((n) => { const w = stem(n); return !!w && words.has(w); })).map((g) => g.group);
}
