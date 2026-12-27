import { describe, expect, it } from "vitest";
import { allConfirmed, allPlaced, channelFor, confirmationDue, findDifferences, orderCallScript, orderEmailTemplate, orderSubtotal, orderTab, siteList, type OrderTextInput } from "./order_rules";

const p = { preferredChannel: "email" as const, emails: ["a@b.ro"], website: "https://b.ro", phones: ["0722"], whatsapp: null };

describe("order channel", () => {
  it("follows the supplier's preference when it can", () => {
    expect(channelFor(p)).toBe("email");
    expect(channelFor({ ...p, preferredChannel: "web" })).toBe("site");
    expect(channelFor({ ...p, preferredChannel: "phone" })).toBe("phone");
    expect(channelFor({ ...p, preferredChannel: "whatsapp" })).toBe("message");
    expect(channelFor({ ...p, preferredChannel: "web", website: null })).toBe("email");
    expect(channelFor({ ...p, emails: [], website: null, phones: [] })).toBe("phone");
  });
});

const input: OrderTextInput = {
  supplierName: "Pompe Expert SRL",
  contactPerson: "Mihai Pop",
  lines: [
    { description: "Pompă 5 kW", partCode: "P-500", qty: 2, unit: "buc", unitPrice: 1000 },
    { description: "Cablu 3x2,5", partCode: null, qty: 10.5, unit: "m", unitPrice: 3.2 },
  ],
  currency: "RON",
  deliveryCost: 50,
  quoteRef: "oferta dumneavoastră din 12 noiembrie",
  deliveryAddress: "Str. Fabricii 1, București",
  billing: { name: "Alfa Tehnic SRL", cui: "RO123", regCom: "J40/1/2020", address: "Str. Fabricii 1, București" },
  senderName: "Ana Pop",
  senderPhone: "0722 000 000",
  reference: "Fabrica SRL",
};

describe("order texts", () => {
  it("the email has every line, the total, address and billing", () => {
    const raw = orderEmailTemplate(input);
    const e = { ...raw, body: raw.body.replace(/[\u00a0\u202f]/g, " ") };
    expect(e.subject).toBe("Comandă Fabrica SRL – Pompe Expert SRL");
    expect(e.body).toMatch(/^Bună ziua, Mihai,/);
    expect(e.body).toContain("1. Pompă 5 kW (cod P-500) – 2 buc × 1.000,00 RON = 2.000,00 RON");
    expect(e.body).toContain("2. Cablu 3x2,5 – 10,5 m × 3,20 RON = 33,60 RON");
    expect(e.body).toContain("Transport: 50,00 RON");
    expect(e.body).toContain("Total comandă: 2.083,60 RON (fără TVA).");
    expect(e.body).toContain("Date de facturare: Alfa Tehnic SRL, CUI RO123, Reg. Com. J40/1/2020");
    expect(orderSubtotal(input.lines)).toBe(2033.6);
  });

  it("the site list is codes and quantities; the call script asks for the order number", () => {
    expect(siteList(input).split("\n")[0]).toBe("P-500 Pompă 5 kW – 2 buc");
    expect(orderCallScript(input)).toContain("numărul comenzii");
  });
});

describe("confirmation check", () => {
  const ordered = [
    { id: "a", description: "Pompă", qty: 2, unitPrice: 1000 },
    { id: "b", description: "Cablu", qty: 10, unitPrice: 3.2 },
  ];
  it("flags a different price or quantity, not rounding", () => {
    expect(findDifferences(ordered, [{ id: "a", unitPrice: 1004, qty: 2 }, { id: "b", unitPrice: 3.2, qty: null }])).toEqual([]);
    expect(findDifferences(ordered, [{ id: "a", unitPrice: 1100, qty: 2 }])).toEqual([
      { id: "a", description: "Pompă", orderedPrice: 1000, confirmedPrice: 1100, orderedQty: 2, confirmedQty: null },
    ]);
    expect(findDifferences(ordered, [{ id: "b", unitPrice: null, qty: 8 }])[0]).toMatchObject({ id: "b", confirmedQty: 8, confirmedPrice: null });
  });
});

describe("deal moves", () => {
  it("all placed / all confirmed ignore cancelled orders", () => {
    expect(allPlaced(["placed", "confirmed", "cancelled"])).toBe(true);
    expect(allPlaced(["placed", "to_place"])).toBe(false);
    expect(allPlaced(["cancelled"])).toBe(false);
    expect(allConfirmed(["confirmed", "shipped", "cancelled"])).toBe(true);
    expect(allConfirmed(["confirmed", "placed"])).toBe(false);
  });

  it("puts an order on its /comenzi tab", () => {
    expect(orderTab({ status: "to_place", promisedDate: null }, "2026-11-21")).toBe("to_place");
    expect(orderTab({ status: "placed", promisedDate: null }, "2026-11-21")).toBe("waiting");
    expect(orderTab({ status: "confirmed", promisedDate: "2026-11-20" }, "2026-11-21")).toBe("late");
    expect(orderTab({ status: "confirmed", promisedDate: "2026-11-21" }, "2026-11-21")).toBe("transit");
    expect(orderTab({ status: "cancelled", promisedDate: null }, "2026-11-21")).toBeNull();
  });
});

describe("confirmation reminder", () => {
  it("is due two working days after placing", () => {
    // Fri 2026-11-20 → Tue 2026-11-24 (weekend skipped).
    expect(confirmationDue("2026-11-20", "2026-11-23")).toBe(false);
    expect(confirmationDue("2026-11-20", "2026-11-24")).toBe(true);
  });
});
