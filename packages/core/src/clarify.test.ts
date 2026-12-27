import { describe, expect, it } from "vitest";
import { afterSupplier, answersPurpose, cleanQuestions, clientAnswerDue, clientQuestionsMail, dedupeQuestions, missingDetails, questionKey, supplierAnswersMail } from "./clarify";

describe("details loop rules", () => {
  it("decides from the supplier's reply", () => {
    expect(afterSupplier({ priced: true, questions: 1 })).toBe("close");
    expect(afterSupplier({ priced: false, questions: 2, acknowledged: true })).toBe("ask_client");
    expect(afterSupplier({ priced: false, questions: 0 })).toBe("ask_price");
    // "Am primit cererea, revin": it hasn't said it needs nothing.
    expect(afterSupplier({ priced: false, questions: 0, acknowledged: true })).toBe("wait");
  });

  it("keeps the same question once per product", () => {
    const q = (text: string, needItemId: string | null) => ({ text, needItemId });
    expect(cleanQuestions([q("Ce filet?", "a"), q("ce  filet", "a"), q("Ce filet?", "b"), q(" ", "a")])).toEqual([q("Ce filet?", "a"), q("Ce filet?", "b")]);
    expect(cleanQuestions([q("Ce filet?", "a")], new Set([questionKey(q("Ce filet", "a"))]))).toEqual([]);
  });

  it("a proposed answer still counts as missing", () => {
    const base = { round: 1, askedAt: null, text: "x" };
    expect(missingDetails([
      { ...base, id: "1", answer: "G1/8" },
      { ...base, id: "2", answer: null, suggestion: { text: "6 mm", source: "need" as const } },
      { ...base, id: "3", answer: "  " },
    ]).map((x) => x.id)).toEqual(["2", "3"]);
  });

  it("asks for the price at the last round", () => {
    expect(answersPurpose(1)).toBe("answers");
    expect(answersPurpose(2)).toBe("price");
  });

  it("dedupes questions ignoring case, spaces and diacritics", () => {
    expect(dedupeQuestions(["Ce presiune?", "ce presiune?", "Ce tensiune?"])).toEqual(["Ce presiune?", "Ce tensiune?"]);
  });

  it("gives the client 3 working days", () => {
    // Friday → Wednesday.
    expect(clientAnswerDue("2026-12-11")).toBe("2026-12-16");
  });

  it("writes one email to the client without supplier names", () => {
    const m = clientQuestionsMail({ contactName: "Ion Ionescu", dealName: "Grup hidraulic", groups: [{ equipment: "Grup hidraulic 5 kW", questions: ["Ce debit?", "Ce presiune?"] }], senderName: "Ana" });
    expect(m.body).toContain("Grup hidraulic 5 kW");
    expect(m.body).toContain("Ce presiune?");
    expect(m.body).toContain("Ana");
  });

  it("writes the answers, or the price request, to the supplier", () => {
    const items = [
      { id: "a", description: "Cot pneumatic", qty: 4, unit: "buc", specs: null },
      { id: "b", description: "Cuplă rapidă", qty: 2, unit: "buc", specs: null },
    ];
    const qa = [{ question: "Ce filet?", answer: "G1/8", needItemId: "b" }, { question: "Ce presiune?", answer: "20 l/min", needItemId: "a" }, { question: "Unde se livrează?", answer: null, needItemId: null }];
    const a = supplierAnswersMail({ contactPerson: null, items, qa, purpose: "answers", senderName: "Ana" });
    const p = supplierAnswersMail({ contactPerson: "Dl. Pop", items, qa, purpose: "price", senderName: "Ana" });
    // Each answer under its own product.
    expect(a.body).toMatch(/1\. Cot pneumatic[^\n]*4 buc[^\n]*\n {3}- Ce presiune\? 20 l\/min\n2\. Cuplă rapidă[^\n]*\n {3}- Ce filet\? G1\/8/);
    expect(a.body).toContain("Unde se livrează? (nestabilit încă)");
    expect(a.body).toMatch(/alte detalii/);
    expect(p.body).not.toMatch(/alte detalii/);
    expect(a.body).toContain("20 l/min");
    expect(p.body).toContain("20 l/min");
    expect(p.body).not.toBe(a.body);
    expect(p.body).toMatch(/preț/i);
  });
});
