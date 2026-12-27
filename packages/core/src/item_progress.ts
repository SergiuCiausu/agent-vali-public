/**
 * How far each piece and each equipment of a deal has got, counted per kind:
 * pieces move much faster than equipment, so the deal shows one bar for each
 * instead of a single stage. Pure; the Convex side is convex/_itemProgress.ts.
 *
 * An item's step is the furthest it has reached, whatever older records say
 * (an item already ordered stays "comandat" even if a later draft request
 * still lists it).
 */
import { itemKind, type NeedKind } from "./need_items";
import { lineDone } from "./delivery_rules";

// "clarifying": its supplier was asked what it needs to know, and the details are still being gathered (clarify.ts).
export const ITEM_STEPS = ["identified", "clarifying", "requested", "priced", "offered", "ordered", "received"] as const;
export type ItemStep = (typeof ITEM_STEPS)[number];

export const ITEM_STEP_LABEL: Record<ItemStep, string> = {
  identified: "identificat",
  clarifying: "se strâng detaliile",
  requested: "cerut furnizorului",
  priced: "preț primit",
  offered: "ofertat clientului",
  ordered: "comandat",
  received: "recepționat",
};

/** Plural, for the summary line ("2 comandate"). */
const STEP_PLURAL: Record<ItemStep, string> = {
  identified: "necerute",
  clarifying: "la strâns detalii",
  requested: "fără preț",
  priced: "neofertate",
  offered: "necomandate",
  ordered: "comandate",
  received: "recepționate",
};

/** What the app knows about one item, gathered from rfqs, quotes, offers and orders. */
export type ItemFacts = {
  requested: boolean;
  /** What its supplier needs to know is still being settled (a clarification open). */
  clarifying?: boolean;
  priced: boolean;
  offered: boolean;
  ordered: boolean;
  /** Order lines of placed (or later) orders for this item; received when every one is delivered. */
  orderLines: Array<{ qty: number; deliveredQty: number }>;
};

export const NO_FACTS: ItemFacts = { requested: false, priced: false, offered: false, ordered: false, orderLines: [] };

export function itemStep(f: ItemFacts): ItemStep {
  if (f.orderLines.length > 0 && f.orderLines.every(lineDone)) return "received";
  if (f.ordered || f.orderLines.length > 0) return "ordered";
  if (f.offered) return "offered";
  if (f.priced) return "priced";
  if (f.clarifying) return "clarifying";
  if (f.requested) return "requested";
  return "identified";
}

export type StepCounts = Record<ItemStep, number>;

export type KindProgress = {
  total: number;
  /** How many items are exactly at each step. */
  counts: StepCounts;
  /** Items received. */
  done: number;
  /** The item furthest behind (first in the list among equals). */
  slowest: { step: ItemStep; description: string } | null;
};

export type DealProgress = Record<NeedKind, KindProgress>;

const zero = (): StepCounts => ({ identified: 0, clarifying: 0, requested: 0, priced: 0, offered: 0, ordered: 0, received: 0 });

export function progressByKind<T extends { id: string; kind?: NeedKind | null; description: string }>(
  items: T[],
  facts: ReadonlyMap<string, ItemFacts>,
): DealProgress {
  const out: DealProgress = {
    piece: { total: 0, counts: zero(), done: 0, slowest: null },
    equipment: { total: 0, counts: zero(), done: 0, slowest: null },
  };
  for (const it of items) {
    const p = out[itemKind(it.kind)];
    const step = itemStep(facts.get(it.id) ?? NO_FACTS);
    p.total++;
    p.counts[step]++;
    if (step === "received") p.done++;
    if (!p.slowest || ITEM_STEPS.indexOf(step) < ITEM_STEPS.indexOf(p.slowest.step)) p.slowest = { step, description: it.description };
  }
  return out;
}

/** "4/7 recepționate · 2 comandate · 1 fără preț": furthest steps first, empty ones left out. */
export function progressSummary(p: Pick<KindProgress, "total" | "counts">): string {
  if (p.total === 0) return "";
  const parts = [`${p.counts.received}/${p.total} ${STEP_PLURAL.received}`];
  for (const step of [...ITEM_STEPS].reverse()) {
    if (step === "received" || p.counts[step] === 0) continue;
    parts.push(`${p.counts[step]} ${STEP_PLURAL[step]}`);
  }
  return parts.join(" · ");
}

/** Counts stored before "clarifying" existed lack it. */
export const withAllSteps = (c: Partial<StepCounts>): StepCounts => ({ ...zero(), ...c });

/** The compact form stored on the deal for the board (no item names). */
export type StoredProgress = Record<NeedKind, { total: number; counts: StepCounts }>;

export const storedProgress = (p: DealProgress): StoredProgress => ({
  piece: { total: p.piece.total, counts: p.piece.counts },
  equipment: { total: p.equipment.total, counts: p.equipment.counts },
});
