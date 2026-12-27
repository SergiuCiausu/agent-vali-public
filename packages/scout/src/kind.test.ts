import { describe, expect, it } from "vitest";
import { headWord, productKind, sameKindOnly, sameWord } from "./kind.ts";

const pb = (name: string, ...categoryPath: string[]) => ({ name, categoryPath });

describe("head word", () => {
  it("ro: the first real word; codes, brands in capitals and leading 'set/dublu' are passed over", () => {
    expect(headWord("lant 04b", "ro")).toBe("lant");
    expect(headWord("Roata de lant 04B-1 Z=08", "ro")).toBe("roata");
    expect(headWord("IWIS Lant 04B-1", "ro")).toBe("lant");
    expect(headWord("Set lanț + pinion", "ro")).toBe("lant");
    expect(headWord("LANT 04B-1 SIMPLU", "ro")).toBe("lant"); // all in capitals: words still count
    expect(headWord("04B-1", "ro")).toBeNull();
    expect(headWord("Renold Lant", "ro", ["Renold"])).toBe("lant");
  });
  it("en: the last word before 'for/with'", () => {
    expect(headWord("roller chain 08B-1", "en")).toBe("chain");
    expect(headWord("chain sprocket for 08B-1", "en")).toBe("sprocket");
  });
  it("de: the first noun (compared by its end)", () => {
    expect(headWord("08B-1 - ELITE Rollenkette 1/2\"", "de")).toBe("rollenkette");
    expect(headWord("Kettenrad 08B-1 Z=12", "de")).toBe("kettenrad");
  });
  it("plurals and articles", () => {
    expect(sameWord("lant", "lanturi")).toBe(true);
    expect(sameWord("lant", "lantul")).toBe(true);
    expect(sameWord("roata", "roti")).toBe(true);
    expect(sameWord("lant", "lana")).toBe(false);
    expect(sameWord("kette", "ketten", "de")).toBe(true);
    expect(sameWord("kette", "kettenrad", "de")).toBe(false);
    expect(sameWord("lant", "lanterna")).toBe(false);
  });
});

describe("same kind of product", () => {
  it("ShopA, 'lant 04b': chains stay, sprockets go (the real names)", () => {
    const q = "lant 04b";
    expect(productKind(q, pb("Lant 04B-1 inox Renold SD", "Lanturi inox"), "ro")).toBe("same");
    expect(productKind(q, pb("Lant 04B-1 DTE", "Transmisii prin lanturi", "Lant 04b"), "ro")).toBe("same");
    expect(productKind(q, pb("Lant 04B-1 (445) Wippermann", "Lant 04b"), "ro")).toBe("same");
    expect(productKind(q, pb("Roata de lant 04B-1 Z=08", "Transmisii prin lanturi", "Roata lant cu butuc 04b"), "ro")).toBe("other");
    expect(productKind(q, pb("RL 04B-1 Z12", "Roata lant cu butuc 04b"), "ro")).toBe("other"); // name says nothing, category does
    expect(productKind(q, pb("Renold SD 04B-1", "Lanturi inox"), "ro")).toBe("same");
  });

  it("asking for the other thing turns it around", () => {
    expect(productKind("roata lant 04b", pb("Roata de lant 04B-1 Z=08", "Roata lant cu butuc 04b"), "ro")).toBe("same");
    expect(productKind("roti de lant", pb("Lant 04B-1", "Lant 04b"), "ro")).toBe("other");
  });

  it("careful: a brand first or nothing said keeps the product", () => {
    expect(productKind("lant 04b", pb("Renold Lant 04B-1"), "ro")).toBe("unknown");
    expect(productKind("lant 04b", pb("Zale 04B-1"), "ro")).toBe("unknown");
    expect(productKind("04B-1", pb("Roata de lant 04B-1"), "ro")).toBe("unknown"); // only a code: no filter
    expect(productKind("lant 04b", { name: "IWIS Roata lant 04B", categoryPath: [], brand: "IWIS" }, "ro")).toBe("unknown");
  });

  it("ShopB, German: a Rollenkette is a Kette, a Kettenrad is not", () => {
    expect(productKind("Kette 08B-1", pb("08B-1 - ELITE Rollenkette 1/2\" x 5/16\""), "de")).toBe("same");
    expect(productKind("Kette 08B-1", pb("Kettenrad 08B-1 Z=12"), "de")).toBe("other");
    expect(productKind("Rollenkette 08B-1", pb("Rollenkette 08B-1 vernickelt"), "de")).toBe("same");
    expect(productKind("Kettenrad 08B-1", pb("08B-1 - ELITE Rollenkette"), "de")).toBe("unknown");
    // A brand first (German capitalises every noun): still a chain. From the live ShopB run.
    expect(productKind("Rollenkette 08B-1", pb("EC8M-GL 5M FEV - Eurochain Rollenkette vernickelt im Karton K 08B-1", "iwis", "Eurochain Rollenketten"), "de")).toBe("same");
    expect(productKind("Kette 08B-1", pb("Ecoplus Kettenrad 08B-1", "Ecoplus Kettenräder"), "de")).toBe("other");
    expect(productKind("Kette", pb("Spannrad für Kette"), "de")).toBe("other");
  });

  it("English: chain vs chain sprocket", () => {
    expect(productKind("roller chain 08B-1", pb("chain sprocket 08B-1 Z12"), "en")).toBe("other");
    expect(productKind("roller chain 08B-1", pb("simplex roller chain 08B-1"), "en")).toBe("same");
  });

  it("never empties a result", () => {
    const rows = [pb("Roata de lant 04B-1 Z=08"), pb("Roata de lant 04B-1 Z=09")];
    expect(sameKindOnly("lant 04b", rows, "ro")).toEqual({ kept: rows, hidden: [] });
    const mixed = [pb("Lant 04B-1"), ...rows];
    const r = sameKindOnly("lant 04b", mixed, "ro");
    expect(r.kept.map((x) => x.name)).toEqual(["Lant 04B-1"]);
    expect(r.hidden).toHaveLength(2);
  });
});
