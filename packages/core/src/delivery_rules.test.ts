import { describe, expect, it } from "vitest";
import { allDelivered, applyDelivery, arrivedEmailTemplate, isLate, lastExpected, margin, orderDelivered, partlyDelivered } from "./delivery_rules";

describe("deliveries", () => {
  const lines = [
    { id: "a", qty: 10, deliveredQty: 0 },
    { id: "b", qty: 2, deliveredQty: 0 },
  ];
  it("adds a partial delivery, then the rest", () => {
    const first = applyDelivery(lines, [{ id: "a", qty: 4 }]);
    expect(first).toEqual([{ id: "a", deliveredQty: 4 }, { id: "b", deliveredQty: 0 }]);
    const after = lines.map((l, i) => ({ ...l, deliveredQty: first[i]!.deliveredQty }));
    expect(partlyDelivered(after)).toBe(true);
    expect(orderDelivered(after)).toBe(false);
    const rest = applyDelivery(after, null);
    expect(rest).toEqual([{ id: "a", deliveredQty: 10 }, { id: "b", deliveredQty: 2 }]);
    expect(orderDelivered(after.map((l, i) => ({ ...l, deliveredQty: rest[i]!.deliveredQty })))).toBe(true);
  });
  it("never counts more than ordered, refuses negatives", () => {
    expect(applyDelivery(lines, [{ id: "b", qty: 5 }])[1]!.deliveredQty).toBe(2);
    expect(() => applyDelivery(lines, [{ id: "a", qty: -1 }])).toThrow();
  });
  it("all delivered ignores cancelled orders", () => {
    expect(allDelivered(["delivered", "cancelled"])).toBe(true);
    expect(allDelivered(["delivered", "shipped"])).toBe(false);
  });
});

describe("dates and margin", () => {
  it("late = confirmed or shipped and past the promised day", () => {
    expect(isLate({ status: "shipped", promisedDate: "2026-11-20" }, "2026-11-21")).toBe(true);
    expect(isLate({ status: "confirmed", promisedDate: "2026-11-21" }, "2026-11-21")).toBe(false);
    expect(isLate({ status: "delivered", promisedDate: "2026-11-01" }, "2026-11-21")).toBe(false);
  });
  it("the last piece is the latest promised day of what's still coming", () => {
    expect(lastExpected([{ status: "delivered", promisedDate: "2026-12-10" }, { status: "shipped", promisedDate: "2026-11-30" }, { status: "confirmed", promisedDate: "2026-12-02" }])).toEqual({ day: "2026-12-02", unknown: false });
    expect(lastExpected([{ status: "confirmed", promisedDate: null }]).unknown).toBe(true);
    expect(lastExpected([{ status: "delivered", promisedDate: "2026-12-10" }])).toEqual({ day: null, unknown: false });
  });
  it("margin against the offer", () => {
    expect(margin(3000, 2400)).toEqual({ amount: 600, pct: 20 });
    expect(margin(null, 100)).toBeNull();
  });
});

describe("arrived email (D15)", () => {
  it("lists the items and proposes the installation day", () => {
    const e = arrivedEmailTemplate({ contactName: "Ion Ionescu", items: [{ description: "Pompă 5 kW", qty: 2, unit: "buc" }], installDayText: "marți, 25 noiembrie", offerNumber: "OF-2026-0009", senderName: "Ana Pop", senderPhone: null });
    expect(e.subject).toBe("Echipamentele au sosit (oferta OF-2026-0009)");
    expect(e.body).toContain("Bună ziua, Ion,");
    expect(e.body).toContain("1. Pompă 5 kW – 2 buc");
    expect(e.body).toContain("montajul marți, 25 noiembrie");
  });
});
