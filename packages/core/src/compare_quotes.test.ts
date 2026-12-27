import { describe, expect, it } from "vitest";
import { canonUnit, compareQuotes, normalizeQuote, normalizedForRanking, type CmpQuote } from "./compare_quotes";
import { rankQuotes } from "./rank_quotes";
import { cleanQuoteLine, vatFromText } from "./quote_rules";

const cable = { id: "i1", qty: 150, unit: "m" };
const rates = { EUR: 5, RON: 1 };
const base: CmpQuote = {
  id: "q", needItemId: "i1", providerId: "p", unitPrice: 1, currency: "RON", qty: null, unit: "m", packQty: null, vatIncluded: false,
  deliveryCost: null, leadTimeDays: null, validUntil: null, source: "email_ai", status: "confirmed", superseded: false,
};
const q = (over: Partial<CmpQuote>): CmpQuote => ({ ...base, ...over });
const o = { rates, vatPct: 21, today: "2026-11-28" };

describe("normalizeQuote", () => {
  it("EUR → lei, VAT taken out, roll price → per m, whole rolls for the quantity", () => {
    const n = normalizeQuote(q({ unitPrice: 121, currency: "EUR", vatIncluded: true, packQty: 100, unit: "rola" }), cable, o);
    // 121 EUR × 5 = 605 lei with VAT = 500 net per 100 m roll; 150 m → 2 rolls.
    expect(n).toMatchObject({ unitRonNet: 5, packs: 2, lineRonNet: 1000, flags: [] });
  });
  it("VAT not said: taken as without, flagged; a web price uses the site's habit", () => {
    expect(normalizeQuote(q({ unitPrice: 10, vatIncluded: null }), cable, o)).toMatchObject({ lineRonNet: 1500, flags: ["TVA nespecificat (luat fără TVA)"] });
    const web = normalizeQuote(q({ unitPrice: 12.1, vatIncluded: null, source: "web" }), cable, { ...o, siteVat: { p: true } });
    expect(web).toMatchObject({ unitRonNet: 10, flags: ["TVA după obiceiul site-ului"] });
  });
  it("units that don't convert are flagged; a currency without a rate gives no price", () => {
    expect(normalizeQuote(q({ unitPrice: 300, unit: "rola" }), cable, o).flags).toEqual(["preț pe rola, piesa e în m", "rolă fără lungime: verifică câți metri are"]);
    expect(normalizeQuote(q({ unitPrice: 3, currency: "CHF" }), cable, o)).toMatchObject({ unitRonNet: null, flags: ["fără curs BNR pentru CHF"] });
  });
  it("units read the same however they're written", () => {
    expect(["ml", "metri", "M"].map(canonUnit)).toEqual(["m", "m", "m"]);
    expect(canonUnit("Bucăți")).toBe("buc");
  });
});

describe("compareQuotes: email, phone and web for one piece", () => {
  const quotes = [
    // Email reply: 6 lei/m without VAT, 200 lei transport for its 2 pieces, 5 days.
    q({ id: "email", providerId: "a", unitPrice: 6, deliveryCost: 200, leadTimeDays: 5, source: "email_ai" }),
    q({ id: "email2", providerId: "a", needItemId: "i2", unitPrice: 50, deliveryCost: 200, source: "email_ai" }),
    // Phone: 7,26 lei/m with VAT (= 6 net), no transport, 2 days.
    q({ id: "phone", providerId: "b", unitPrice: 7.26, vatIncluded: true, leadTimeDays: 2, source: "manual", status: "proposed" }),
    // Web: 385 lei with VAT per 50 m roll → 3 rolls = 954,55 net.
    q({ id: "web", providerId: "c", unitPrice: 385, unit: "m", packQty: 50, vatIncluded: true, source: "web", status: "proposed" }),
    // An older web price from supplier a, replaced by its email answer.
    q({ id: "oldweb", providerId: "a", unitPrice: 5, source: "web", superseded: true }),
    q({ id: "nope", providerId: "d", unitPrice: 1, status: "rejected" }),
  ];
  const [piece] = compareQuotes([cable, { id: "i2", qty: 1, unit: "buc" }], quotes, o);

  it("one footing: lei without VAT for the quantity, plus the transport share", () => {
    const by = Object.fromEntries(piece!.rows.map((r) => [r.quoteId, r]));
    expect(by.email).toMatchObject({ lineRonNet: 900, deliveryShareRon: 100, totalRon: 1000, kind: "oferta" });
    expect(by.phone).toMatchObject({ lineRonNet: 900, totalRon: 900, kind: "oferta", status: "proposed" });
    expect(by.web).toMatchObject({ lineRonNet: 954.55, packs: 3, totalRon: 954.55, kind: "listat" });
    expect(by.nope).toBeUndefined();
  });
  it("best per piece and why; the superseded web price is last and never best", () => {
    expect(piece!.bestQuoteId).toBe("phone");
    const best = piece!.rows[0]!;
    expect(best.reasons).toEqual(["cel mai mic total", "cel mai rapid", "neconfirmat încă"]);
    expect(piece!.rows.at(-1)).toMatchObject({ quoteId: "oldweb", superseded: true, best: false });
    expect(piece!.rows.find((r) => r.quoteId === "email")!.reasons).toEqual(["+11.1% față de cel mai ieftin"]);
  });
  it("expired offers say so", () => {
    const [p] = compareQuotes([cable], [q({ id: "x", validUntil: "2026-11-01" })], o);
    expect(p!.rows[0]).toMatchObject({ expired: true, best: true });
    expect(p!.rows[0]!.reasons).toContain("oferta a expirat");
  });
});

describe("rank_quotes on the same normalised prices", () => {
  it("the offer options agree with the table", () => {
    const items = [{ id: "i1", description: "Cablu", qty: 150 }];
    const quotes = [
      q({ id: "gross", providerId: "a", unitPrice: 7.26, vatIncluded: true }), // 6 net → 900
      q({ id: "roll", providerId: "b", unitPrice: 385, packQty: 50, vatIncluded: true }), // 954,55
    ];
    const r = rankQuotes(items, normalizedForRanking([cable], quotes, o), [], rates);
    expect(r.options[0]).toMatchObject({ totalRon: 900, lines: [{ quoteId: "gross", unitRon: 6 }] });
    const roll = rankQuotes(items, normalizedForRanking([cable], [quotes[1]!], o), [], rates);
    expect(roll.options[0]!.totalRon).toBe(954.55);
    const table = compareQuotes([cable], quotes, o)[0]!;
    expect(table.rows.map((x) => x.totalRon)).toEqual([900, 954.55]);
  });
  it("superseded and rejected quotes don't reach the ranking; no rate → passed as is (skipped)", () => {
    const out = normalizedForRanking([cable], [q({ id: "s", superseded: true }), q({ id: "r", status: "rejected" }), q({ id: "chf", currency: "CHF" })], o);
    expect(out.map((x) => [x.id, x.currency])).toEqual([["chf", "CHF"]]);
  });
});

describe("VAT and packs on quote lines", () => {
  it("VAT from the supplier's words", () => {
    expect(vatFromText("Prețurile sunt cu TVA inclus")).toBe(true);
    expect(vatFromText("preț 12 lei + TVA")).toBe(false);
    expect(vatFromText("Fără TVA, livrare 3 zile")).toBe(false);
    expect(vatFromText("livrare 3 zile")).toBeNull();
  });
  it("cleanQuoteLine keeps an explicit answer, else reads the notes; pack of 1 is no pack", () => {
    const line = (x: Record<string, unknown>) => {
      const r = cleanQuoteLine({ unitPrice: 10, ...x });
      if (!r.ok) throw new Error(r.error);
      return r.value;
    };
    expect(line({ vatIncluded: false, notes: "TVA inclus" }).vatIncluded).toBe(false);
    expect(line({ notes: "TVA inclus" }).vatIncluded).toBe(true);
    expect(line({ vatIncluded: "cu" }).vatIncluded).toBe(true);
    expect(line({}).vatIncluded).toBeNull();
    expect(line({ packQty: "100" }).packQty).toBe(100);
    expect(line({ packQty: 1 }).packQty).toBeNull();
  });
});
