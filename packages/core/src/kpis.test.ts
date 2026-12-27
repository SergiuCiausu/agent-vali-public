import { describe, expect, it } from "vitest";
import { countRo, formatMoneyShort, kpiTiles, splitByCurrency, type KpiCounts } from "./kpis";

const nbsp = (s: string) => s.replace(/\s/g, " ");

const zero: KpiCounts = {
  todos: { today: 0, overdue: 0 },
  open: { count: 0, sums: [] },
  offers: { sent: 0, replies: 0 },
  orders: { late: 0, toPlace: 0 },
  future: { due: 0, total: 0 },
  capped: { todos: false, open: false, orders: false, future: false },
};

describe("countRo", () => {
  it("uses the Romanian plural with 'de' from 20", () => {
    expect(countRo(1, "sarcină", "sarcini")).toBe("1 sarcină");
    expect(countRo(0, "sarcină", "sarcini")).toBe("0 sarcini");
    expect(countRo(3, "sarcină", "sarcini")).toBe("3 sarcini");
    expect(countRo(19, "sarcină", "sarcini")).toBe("19 sarcini");
    expect(countRo(20, "sarcină", "sarcini")).toBe("20 de sarcini");
    expect(countRo(100, "sarcină", "sarcini")).toBe("100 de sarcini");
    expect(countRo(101, "sarcină", "sarcini")).toBe("101 sarcini");
    expect(countRo(120, "sarcină", "sarcini")).toBe("120 de sarcini");
  });
});

describe("formatMoneyShort", () => {
  it("drops the decimals", () => {
    expect(nbsp(formatMoneyShort(184500.4, "RON"))).toBe("184.500 RON");
    expect(nbsp(formatMoneyShort(12400, "EUR"))).toBe("12.400 EUR");
  });
});

describe("splitByCurrency", () => {
  it("sums per currency, the one with most deals first, RON on a tie", () => {
    const s = splitByCurrency([
      { amount: 100, currency: "EUR" },
      { amount: 1000, currency: null },
      { amount: null, currency: "RON" },
      { amount: 50, currency: "EUR" },
      { amount: 200, currency: "RON" },
      { amount: 10, currency: "USD" },
    ]);
    expect(s).toEqual([
      { currency: "RON", amount: 1200, deals: 2 },
      { currency: "EUR", amount: 150, deals: 2 },
      { currency: "USD", amount: 10, deals: 1 },
    ]);
  });

  it("is empty with no amounts", () => {
    expect(splitByCurrency([{ amount: null, currency: "RON" }])).toEqual([]);
  });
});

describe("kpiTiles", () => {
  it("shows zeros without notes or alerts", () => {
    const tiles = kpiTiles(zero);
    expect(tiles.map((t) => t.value)).toEqual(["0", "0", "0", "0", "0"]);
    expect(tiles.every((t) => t.note === null && !t.alert)).toBe(true);
  });

  it("fills notes, alerts and the accessible name", () => {
    const tiles = kpiTiles({
      ...zero,
      todos: { today: 3, overdue: 1 },
      open: { count: 4, sums: [{ currency: "RON", amount: 184500, deals: 3 }, { currency: "EUR", amount: 12400, deals: 1 }] },
      offers: { sent: 6, replies: 2 },
      orders: { late: 2, toPlace: 1 },
      future: { due: 1, total: 5 },
    });
    const by = Object.fromEntries(tiles.map((t) => [t.key, t]));
    expect(by.todos).toMatchObject({ value: "3", note: "+1 restantă", alert: true });
    expect(by.todos!.aria).toBe("Sarcini azi: 3, +1 restantă. Întreabă asistentul.");
    expect(nbsp(by.open!.value)).toBe("184.500 RON");
    expect(nbsp(by.open!.note!)).toBe("+ 12.400 EUR");
    expect(by.offers).toMatchObject({ value: "6", note: "2 cu răspuns nou", alert: true });
    expect(by.orders).toMatchObject({ value: "2", note: "1 de plasat", alert: true });
    expect(by.future).toMatchObject({ value: "1", note: "din 5 în Viitoare", alert: true });
  });

  it("counts open deals when there's one currency", () => {
    const [, open] = kpiTiles({ ...zero, open: { count: 4, sums: [{ currency: "RON", amount: 10, deals: 2 }] } });
    expect(open!.note).toBe("4 oportunități");
  });

  it("marks capped reads", () => {
    const [todos] = kpiTiles({ ...zero, todos: { today: 500, overdue: 0 }, capped: { ...zero.capped, todos: true } });
    expect(todos!.value).toBe("500+");
  });
});
