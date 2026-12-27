import { describe, expect, it } from "vitest";
import { itemStep, NO_FACTS, progressByKind, progressSummary, storedProgress, type ItemFacts } from "./item_progress";

const f = (over: Partial<ItemFacts>): ItemFacts => ({ ...NO_FACTS, ...over });

describe("itemStep", () => {
  it("is the furthest step reached", () => {
    expect(itemStep(NO_FACTS)).toBe("identified");
    expect(itemStep(f({ requested: true }))).toBe("requested");
    expect(itemStep(f({ requested: true, priced: true }))).toBe("priced");
    expect(itemStep(f({ priced: true, offered: true }))).toBe("offered");
    expect(itemStep(f({ ordered: true }))).toBe("ordered");
    // A price typed by hand without a request still counts as priced.
    expect(itemStep(f({ priced: true }))).toBe("priced");
  });

  it("is received only when every order line of the item is delivered", () => {
    expect(itemStep(f({ ordered: true, orderLines: [{ qty: 10, deliveredQty: 4 }] }))).toBe("ordered");
    expect(itemStep(f({ ordered: true, orderLines: [{ qty: 10, deliveredQty: 10 }, { qty: 2, deliveredQty: 0 }] }))).toBe("ordered");
    expect(itemStep(f({ ordered: true, orderLines: [{ qty: 10, deliveredQty: 10 }] }))).toBe("received");
  });
});

describe("progressByKind", () => {
  const items = [
    { id: "a", kind: "piece" as const, description: "Țeavă" },
    { id: "b", kind: null, description: "Cot" },
    { id: "c", kind: "piece" as const, description: "Robinet" },
    { id: "d", kind: "equipment" as const, description: "Stație de pompare" },
  ];
  const facts = new Map<string, ItemFacts>([
    ["a", f({ ordered: true, orderLines: [{ qty: 1, deliveredQty: 1 }] })],
    ["b", f({ ordered: true, orderLines: [{ qty: 1, deliveredQty: 0 }] })],
    ["d", f({ requested: true })],
  ]);
  const p = progressByKind(items, facts);

  it("counts pieces and equipment apart, older rows as pieces", () => {
    expect(p.piece).toMatchObject({ total: 3, done: 1, counts: { received: 1, ordered: 1, identified: 1 } });
    expect(p.equipment).toMatchObject({ total: 1, done: 0, counts: { requested: 1 } });
  });

  it("names the item furthest behind", () => {
    expect(p.piece.slowest).toEqual({ step: "identified", description: "Robinet" });
    expect(p.equipment.slowest).toEqual({ step: "requested", description: "Stație de pompare" });
  });

  it("summarises furthest steps first", () => {
    expect(progressSummary(p.piece)).toBe("1/3 recepționate · 1 comandate · 1 necerute");
    expect(progressSummary(p.equipment)).toBe("0/1 recepționate · 1 fără preț");
    expect(progressSummary({ total: 0, counts: p.piece.counts })).toBe("");
  });

  it("stores only the counts", () => {
    expect(storedProgress(p)).toEqual({ piece: { total: 3, counts: p.piece.counts }, equipment: { total: 1, counts: p.equipment.counts } });
  });
});
