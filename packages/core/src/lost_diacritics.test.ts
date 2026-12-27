import { describe, expect, it } from "vitest";
import { fitsLost, guessRepair, hasLostLetters, repairFromSource, vocabulary } from "./lost_diacritics";

describe("hasLostLetters", () => {
  it("sees a ? inside or at the end of a word", () => {
    expect(hasLostLetters("Pomp?")).toBe(true);
    expect(hasLostLetters("Ac?ion?ri")).toBe(true);
    expect(hasLostLetters("Pompe �i")).toBe(true);
  });
  it("leaves a real question mark and clean text alone", () => {
    expect(hasLostLetters("Pompe ?")).toBe(false);
    expect(hasLostLetters("Pompă")).toBe(false);
  });
});

describe("fitsLost", () => {
  it("lets each ? stand for one non-ASCII letter", () => {
    expect(fitsLost("Pomp?", "Pompă")).toBe(true);
    expect(fitsLost("Ac?ion?ri", "Acționări")).toBe(true);
    expect(fitsLost("ac?ion?ri", "ACŢIONĂRI")).toBe(true);
  });
  it("refuses another word or an ASCII letter in place of ?", () => {
    expect(fitsLost("Pomp?", "Pompe")).toBe(false);
    expect(fitsLost("Pomp?", "Pompele")).toBe(false);
    expect(fitsLost("Pompe", "Pompe")).toBe(false);
  });
});

describe("repairFromSource", () => {
  it("takes the one entry of the correct list that fits", () => {
    expect(repairFromSource("Ac?ion?ri", ["Pompe", "Acționări", "Rulmenți"])).toBe("Acționări");
  });
  it("turns old cedilla letters from the CRM into comma ones", () => {
    expect(repairFromSource("Ac?ion?ri", ["Acţionări"])).toBe("Acționări");
  });
  it("gives nothing when no entry or several fit", () => {
    expect(repairFromSource("Pomp?", ["Pompe"])).toBeNull();
    expect(repairFromSource("p?s?", ["pâsă", "păsă"])).toBeNull();
  });
});

describe("guessRepair", () => {
  const words = vocabulary(["Pompe hidraulice", "Mașini unelte"], ["acționări", "pompă"]);
  it("fixes every word that has exactly one fit, keeping capitals", () => {
    expect(guessRepair("Ac?ion?ri electrice", words)).toEqual({ value: "Acționări electrice" });
    expect(guessRepair("MA?INI UNELTE", words)).toEqual({ value: "MAȘINI UNELTE" });
  });
  it("lists the choices when a word has several fits", () => {
    const g = guessRepair("p?s?", new Set(["pâsă", "păsă"]));
    expect(g.value).toBeNull();
    expect(g.value === null && new Set(g.options)).toEqual(new Set(["păsă", "pâsă"]));
  });
  it("names the words nothing fits", () => {
    const g = guessRepair("Fl?n?e", words);
    expect(g).toEqual({ value: null, options: [], unknown: ["Fl?n?e"] });
  });
});
