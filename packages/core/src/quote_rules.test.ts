import { describe, expect, it } from "vitest";
import { cleanCurrency, cleanQuoteLine, parseAmount, quotesReadiness, reminderDue, replyDeadline } from "./quote_rules";

describe("parseAmount", () => {
  it("reads Romanian and English number formats", () => {
    expect(parseAmount("1.250,50 lei")).toBe(1250.5);
    expect(parseAmount("1,250.50")).toBe(1250.5);
    expect(parseAmount("1250.5")).toBe(1250.5);
    expect(parseAmount("1.250")).toBe(1250);
    expect(parseAmount("12.500 lei")).toBe(12500);
    expect(parseAmount("1.250.000")).toBe(1250000);
    expect(parseAmount("0.125")).toBe(0.125);
    expect(parseAmount("48.50")).toBe(48.5);
    expect(parseAmount(1.125)).toBe(1.125);
    expect(parseAmount(99)).toBe(99);
    expect(parseAmount("la cerere")).toBeNull();
  });
});

describe("cleanQuoteLine", () => {
  it("normalises currency and drops nonsense", () => {
    expect(cleanCurrency("lei")).toBe("RON");
    expect(cleanCurrency("€")).toBe("EUR");
    expect(cleanCurrency("xx")).toBe("RON");
    const r = cleanQuoteLine({ unitPrice: "2.300,00", currency: "euro", qty: "2", leadTimeDays: "10", validUntil: "2026-12-31", deliveryCost: -5 });
    expect(r).toEqual({
      ok: true,
      value: { unitPrice: 2300, currency: "EUR", qty: 2, unit: null, deliveryCost: null, leadTimeDays: 10, validUntil: "2026-12-31", warranty: null, notes: null, vatIncluded: null, packQty: null },
    });
    expect(cleanQuoteLine({ unitPrice: 0 }).ok).toBe(false);
  });
});

describe("reply window", () => {
  it("is two working days, skipping weekends and public holidays", () => {
    expect(replyDeadline("2026-11-20")).toBe("2026-11-24"); // Friday → Tuesday
    expect(replyDeadline("2026-11-27")).toBe("2026-12-03"); // Friday → Thursday (30 Nov and 1 Dec are holidays)
  });
  it("reminds only requests still waiting", () => {
    expect(reminderDue({ id: "r", status: "sent", sentDay: "2026-11-20" }, "2026-11-23")).toBe(false);
    expect(reminderDue({ id: "r", status: "sent", sentDay: "2026-11-20" }, "2026-11-24")).toBe(true);
    expect(reminderDue({ id: "r", status: "answered", sentDay: "2026-11-20" }, "2026-11-30")).toBe(false);
  });
});

describe("quotesReadiness", () => {
  const rfqs = [
    { id: "a", status: "answered", sentDay: "2026-11-20" },
    { id: "b", status: "sent", sentDay: "2026-11-20" },
  ];
  it("needs a confirmed price for every piece", () => {
    const r = quotesReadiness(["i1", "i2"], rfqs, [{ needItemId: "i1" }], "2026-11-25");
    expect(r).toEqual({ ready: false, missing: ["i2"], waiting: [] });
  });
  it("waits for suppliers still inside their window, then stops waiting", () => {
    const prices = [{ needItemId: "i1" }, { needItemId: "i2" }];
    expect(quotesReadiness(["i1", "i2"], rfqs, prices, "2026-11-23")).toEqual({ ready: false, missing: [], waiting: ["b"] });
    expect(quotesReadiness(["i1", "i2"], rfqs, prices, "2026-11-24").ready).toBe(true);
  });
  it("is never ready with no pieces", () => {
    expect(quotesReadiness([], [], [], "2026-11-24").ready).toBe(false);
  });
});
