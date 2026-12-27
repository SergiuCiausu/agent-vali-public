import { describe, expect, it } from "vitest";
import { allowedEdits, buildLexicon, correctTranscript, editDistance, foldPhonetic, needsCheck, pickAlternative, scoreTranscript, type LexiconEntry } from "./voice_lexicon";

const ENTRIES: LexiconEntry[] = [
  { text: "Grundfos", kind: "brand" },
  { text: "Flygt", kind: "brand" },
  { text: "Wilo", kind: "brand" },
  { text: "Hidroinstal", kind: "supplier" },
  { text: "Pompe Nord SRL", kind: "supplier" },
  { text: "Ferma Ionescu", kind: "client" },
  { text: "Ferma Ionescu", kind: "deal" },
  { text: "Agro Nord", kind: "client" },
  { text: "Delta Construct", kind: "client" },
  { text: "pompe", kind: "category" },
  { text: "stații de pompare", kind: "stage" },
  { text: "Ofertă trimisă", kind: "stage" },
  { text: "Ana Popescu", kind: "person" },
  { text: "Total", kind: "supplier" },
];
const lex = buildLexicon(ENTRIES);
const fix = (t: string) => correctTranscript(t, lex);

describe("foldPhonetic", () => {
  it("makes Romanian sound-alikes equal", () => {
    expect(foldPhonetic("Ștefănescu")).toBe(foldPhonetic("stefanescu"));
    expect(foldPhonetic("Țîrlea")).toBe(foldPhonetic("tirlea"));
    expect(foldPhonetic("Wilo")).toBe(foldPhonetic("vilo"));
    expect(foldPhonetic("Philips")).toBe(foldPhonetic("filips"));
    expect(foldPhonetic("Kessel")).toBe(foldPhonetic("chesel"));
    expect(foldPhonetic("Xylem")).toBe(foldPhonetic("csilem"));
    expect(foldPhonetic("Busch")).toBe(foldPhonetic("bus"));
    expect(foldPhonetic("Grundfoss")).toBe(foldPhonetic("Grundfos"));
  });

  it("drops Romanian case endings on names, on both sides", () => {
    expect(foldPhonetic("Ionescului")).toBe(foldPhonetic("Ionescu"));
    expect(foldPhonetic("Grundfosul")).toBe(foldPhonetic("Grundfos"));
    expect(foldPhonetic("Grundfosului")).toBe(foldPhonetic("Grundfos"));
    // Short words keep their ending.
    expect(foldPhonetic("Paul")).toBe("paul");
  });
});

describe("editDistance", () => {
  it("counts edits and swaps, and gives up above the limit", () => {
    expect(editDistance("grandfos", "grundfos", 2)).toBe(1);
    expect(editDistance("flihgt", "flight", 2)).toBe(1);
    expect(editDistance("abc", "abcdef", 1)).toBe(2);
    expect(allowedEdits(4)).toBe(0);
    expect(allowedEdits(8)).toBe(1);
    expect(allowedEdits(11)).toBe(2);
  });
});

describe("correctTranscript", () => {
  it("joins a brand heard as two words", () => {
    expect(fix("pompe grand fos")).toEqual({ text: "pompe Grundfos", corrections: [{ heard: "grand fos", to: "Grundfos", kind: "brand" }] });
  });

  it("joins a supplier heard in two pieces", () => {
    expect(fix("cere preț de la hidro instal")).toEqual({
      text: "cere preț de la Hidroinstal",
      corrections: [{ heard: "hidro instal", to: "Hidroinstal", kind: "supplier" }],
    });
  });

  it("only fixes capitals on a name heard right, and doesn't call it a correction", () => {
    expect(fix("care e situația la ferma ionescu?")).toEqual({ text: "care e situația la Ferma Ionescu?", corrections: [] });
  });

  it("keeps a Romanian case ending", () => {
    expect(fix("oferta grundfosului a venit")).toEqual({ text: "oferta Grundfosului a venit", corrections: [] });
  });

  it("corrects a misheard short brand only when it sounds exactly the same", () => {
    expect(fix("vreau pompe vilo")).toEqual({ text: "vreau pompe Wilo", corrections: [{ heard: "vilo", to: "Wilo", kind: "brand" }] });
    // 4 letters, one edit away: too risky to change.
    expect(fix("vreau pompe vila").text).toBe("vreau pompe vila");
  });

  it("fixes Flygt heard as flight", () => {
    expect(fix("pompa flight de 3 kW").text).toBe("pompa Flygt de 3 kW");
  });

  it("leaves ordinary speech alone", () => {
    for (const t of [
      "pune-mi un to-do mâine la zece",
      "ce am de făcut azi?",
      "trimite oferta la client",
      "mută oportunitatea în etapa următoare",
      "câte comenzi sunt întârziate săptămâna asta",
      "suma totală e 4.200 lei",
    ]) {
      expect(fix(t)).toEqual({ text: t, corrections: [] });
    }
  });

  it("never turns a common word into a name, even one in the list", () => {
    expect(fix("care e totalul?").corrections).toEqual([]);
    expect(fix("total").text).toBe("total");
  });

  it("doesn't touch numbers, emails, codes or times", () => {
    const t = "scrie la grundfos@exemplu.ro pentru CR10-3 la 10:30";
    expect(fix(t).text).toBe(t);
  });

  it("doesn't swallow a preposition into a long name", () => {
    expect(fix("de hidroinstal").text).toBe("de Hidroinstal");
  });

  it("leaves a word that sounds equally like two names", () => {
    const two = buildLexicon([
      { text: "Mareno", kind: "brand" },
      { text: "Marino", kind: "brand" },
    ]);
    expect(correctTranscript("pompe marano", two)).toEqual({ text: "pompe marano", corrections: [] });
  });

  it("uses categories and stages for scoring only", () => {
    expect(fix("pompe").text).toBe("pompe");
    expect(fix("oferta trimisa").text).toBe("oferta trimisa");
  });

  it("keeps punctuation and spacing around a corrected name", () => {
    expect(fix("  ai vorbit cu (hidro instal), azi?").text).toBe("  ai vorbit cu (Hidroinstal), azi?");
  });

  it("returns the text unchanged with an empty lexicon", () => {
    expect(correctTranscript("pompe grand fos", buildLexicon([]))).toEqual({ text: "pompe grand fos", corrections: [] });
  });
});

describe("scoreTranscript and pickAlternative", () => {
  it("scores the app's names", () => {
    expect(scoreTranscript("ce a zis Ferma Ionescu", lex)).toBeGreaterThan(0.5);
    expect(scoreTranscript("ce am de făcut azi", lex)).toBe(0);
    // A near match counts half.
    expect(scoreTranscript("pompe grand fos", lex)).toBeLessThan(scoreTranscript("pompe Grundfos", lex));
  });

  it("picks the alternative that names a client", () => {
    const alts = [
      { transcript: "care e situația la ferma ion escu", confidence: 0.82 },
      { transcript: "care e situația la Ferma Ionescu", confidence: 0.78 },
    ];
    expect(pickAlternative(alts, lex)).toEqual({ transcript: "care e situația la Ferma Ionescu", confidence: 0.78, index: 1 });
  });

  it("keeps Chrome's first guess with no names, an empty lexicon, or unknown confidences", () => {
    const alts = [
      { transcript: "ce am azi", confidence: 0 },
      { transcript: "ce am mâine", confidence: 0.9 },
    ];
    expect(pickAlternative(alts, lex).index).toBe(0);
    expect(pickAlternative([{ transcript: "pompe Grundfos", confidence: 0.5 }, { transcript: "pompe Grundfos azi", confidence: 0.4 }], buildLexicon([])).index).toBe(0);
    expect(pickAlternative([], lex)).toEqual({ transcript: "", confidence: 0, index: -1 });
  });

  it("doesn't jump far down Chrome's list for a weak hit", () => {
    const alts = [
      { transcript: "comanda e gata", confidence: 0.95 },
      { transcript: "comanda e gata pompe", confidence: 0.4 },
    ];
    expect(pickAlternative(alts, lex).index).toBe(0);
  });
});

describe("needsCheck", () => {
  it("checks corrections, low confidence and lone words", () => {
    expect(needsCheck({ confidence: 0.9, corrections: 1, text: "pompe Grundfos" })).toBe(true);
    expect(needsCheck({ confidence: 0.45, corrections: 0, text: "ce am de făcut azi" })).toBe(true);
    expect(needsCheck({ confidence: 0.9, corrections: 0, text: "grundfos" })).toBe(true);
  });

  it("sends at once when sure, when confidence is unknown, and for one-word answers", () => {
    expect(needsCheck({ confidence: 0.85, corrections: 0, text: "ce am de făcut azi" })).toBe(false);
    expect(needsCheck({ confidence: 0, corrections: 0, text: "ce am de făcut azi" })).toBe(false);
    expect(needsCheck({ confidence: 0.9, corrections: 0, text: "Da." })).toBe(false);
    expect(needsCheck({ confidence: 0.9, corrections: 0, text: "gata" })).toBe(false);
    expect(needsCheck({ confidence: 0.2, corrections: 0, text: "" })).toBe(false);
  });
});

describe("speed", () => {
  it("corrects a 30-word transcript against 5,000 names in a few milliseconds", () => {
    const words = ["alfa", "bravo", "carpat", "delta", "estic", "fagar", "gorun", "hotar", "izvor", "jneapan", "codru", "luncar", "munte", "nistru", "olt", "prut"];
    const big: LexiconEntry[] = [...ENTRIES];
    for (let i = 0; i < 5000; i++) big.push({ text: `${words[i % 16]}${words[(i * 7) % 16]} ${words[(i * 3) % 16]}${i}`, kind: i % 2 ? "client" : "supplier" });
    const bigLex = buildLexicon(big);
    const text = "pune-mi un to-do mâine la zece să sun la hidro instal pentru pompe grand fos și apoi trimite oferta la ferma ionescu cu termenul de livrare de zece zile și transportul inclus";
    expect(text.split(" ").length).toBeGreaterThanOrEqual(30);
    correctTranscript(text, bigLex);
    const runs: number[] = [];
    for (let r = 0; r < 15; r++) {
      const t0 = performance.now();
      correctTranscript(text, bigLex);
      runs.push(performance.now() - t0);
    }
    runs.sort((a, b) => a - b);
    // Median; generous so a busy test machine doesn't flake.
    expect(runs[7]).toBeLessThan(15);
    expect(correctTranscript(text, bigLex).text).toContain("Hidroinstal pentru pompe Grundfos");
  });
});
