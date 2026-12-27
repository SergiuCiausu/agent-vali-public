import { describe, expect, it } from "vitest";
import { checkOfferText, hideNames, settleLeadTimes, supplierNames, type LineFacts, type LineText, type TextFacts } from "./offer_text";

const text = (over: Partial<LineText> = {}): LineText => ({ name: "Pompă 5 kW", note: null, warning: null, leadTime: null, ...over });
const line = (over: Partial<LineFacts> = {}): LineFacts => ({ original: "Pompă 5 kW", current: text(), piece: ["DN50, 10 bar, zonă ATEX"], offered: ["garanție 24 luni, în cutii de 20 buc"], leadDays: 10, ...over });
const facts = (over: Partial<TextFacts> = {}): TextFacts => ({ lines: [line()], need: "2 pompe pentru stația 7", request: null, topic: "Pompă", mentions: null, secretNames: ["Pompe Expert"], costs: [1000, 37.5], ...over });
const check = (l: Partial<LineText>, f: TextFacts = facts(), n = 1) => checkOfferText({ topic: "Pompe", mentions: null, lines: [{ n, ...text(l) }] }, f);

describe("checkOfferText", () => {
  it("keeps a text whose numbers, sizes and codes were given", () => {
    const l = { name: "Pompă centrifugă 5kW, DN 50, 10 bar", note: "Garanție 24 luni\nCutii de 20 buc", warning: "NON-ATEX", leadTime: "10 zile lucrătoare" };
    expect(check(l)).toEqual({ topic: "Pompe", mentions: null, lines: [l], kept: [] });
    const codes = facts({ lines: [line({ original: "Rulment 6205 2RS", piece: ["40 x 60 x 10, Ø8 mm, 3x2,5"], current: text({ name: "Rulment 6205 2RS" }) })] });
    expect(check({ name: "Rulment 6205-2RS, 40x60x10, Ø8mm, 3x2.5" }, codes).kept).toEqual([]);
  });

  it.each([
    ["an invented number", { name: "Pompă 5 kW, 400 V" }, /400/],
    ["another unit", { name: "Pompă 5 kW, 10 mbar" }, /10 mbar/],
    ["an invented code", { name: "Pompă 5 kW P5-50" }, /p5-50/],
    ["two given numbers joined in a new code", { note: "Cod 24-5" }, /24-5/],
    ["an invented norm", { note: "Certificat TUV" }, /TUV/],
    ["a number of the client's that isn't about this piece, in the name", { name: "Pompă 5 kW, 7" }, /„7”/],
    ["a size that went missing", { name: "Pompă centrifugă" }, /nu mai conține „5”/],
    ["the supplier", { note: "Din stocul Pompe Expert" }, /numește furnizorul/],
    ["a sum", { note: "Include 24 lei manipulare" }, /o sumă/],
    ["the cost without a currency", { note: "Valoare 1.000" }, /cost/],
    ["a link", { note: "Vezi www.pompe.ro" }, /link/],
    ["an invented delivery time", { leadTime: "3 zile" }, /termen/],
    ["a delivery time in other words", { leadTime: "o săptămână" }, /termen/],
    ["stock nobody confirmed", { leadTime: "din stoc" }, /termen/],
  ])("refuses %s, and the whole line stays as it was", (_, l, why) => {
    const r = check(l);
    expect(r.lines).toEqual([text()]);
    expect(r.kept.join()).toMatch(why);
  });

  it("keeps the original when a line is missing or comes twice", () => {
    expect(check({}, facts(), 2).kept).toEqual(["Linia 1 a rămas cum era: textul lui Claude lipsește."]);
    expect(checkOfferText({ topic: "x", mentions: null, lines: [{ n: 1, ...text() }, { n: 1, ...text() }] }, facts()).kept).toHaveLength(1);
  });

  it("doesn't let a warning vanish on its own, only on request", () => {
    const current = text({ warning: "NON-ATEX" });
    expect(check({}, facts({ lines: [line({ current })] })).lines[0]!.warning).toBe("NON-ATEX");
    expect(check({}, facts({ lines: [line({ current })], request: "scoate avertismentul" })).lines[0]!.warning).toBeNull();
  });

  it("takes the user's request as a source, and stock from the supplier", () => {
    expect(check({ name: "Pompă 5 kW, 400 V" }, facts({ request: "adaugă 400 V" })).kept).toEqual([]);
    expect(check({ leadTime: "din stoc" }, facts({ lines: [line({ leadDays: 0 })] })).kept).toEqual([]);
  });

  it("checks the subject and the mentions too", () => {
    const r = checkOfferText({ topic: "Pompe Expert", mentions: "Garanție 36 luni", lines: [{ n: 1, ...text() }] }, facts({ mentions: "Montaj separat" }));
    expect(r).toMatchObject({ topic: "Pompă", mentions: "Montaj separat" });
    expect(r.kept).toHaveLength(2);
  });
});

describe("supplier names", () => {
  it("are hidden, unless the client or the brand says them", () => {
    const s = [{ name: "Pompe Expert SRL", shortName: "Pompe Expert", website: "https://www.pompe-expert.ro/x" }, { name: "Grundfos SRL", shortName: "Grundfos", website: null }];
    const names = supplierNames(s, ["pompă Grundfos"]);
    expect(names).toEqual(["Pompe Expert SRL", "pompe-expert.ro", "Pompe Expert", "Grundfos SRL"]);
    expect(hideNames("Oferta POMPE EXPERT SRL pentru Grundfos", names)).toBe("Oferta [...] pentru Grundfos");
  });
});

it("puts a delivery time shared by all lines on the offer", () => {
  expect(settleLeadTimes("10 zile", [null, null])).toEqual({ offer: "10 zile", lines: [null, null] });
  expect(settleLeadTimes(null, ["2 zile", "2 zile"])).toEqual({ offer: "2 zile", lines: [null, null] });
  expect(settleLeadTimes("10 zile", ["2 zile", null])).toEqual({ offer: null, lines: ["2 zile", "10 zile"] });
  expect(settleLeadTimes(null, ["2 zile", null])).toEqual({ offer: null, lines: ["2 zile", null] });
});
