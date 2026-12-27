import { describe, expect, it } from "vitest";
import { pieceSizes, sizesIn } from "./sizes.ts";

describe("sizes of a piece in catalog names", () => {
  it("reads thread, hose and DN sizes, not other numbers", () => {
    expect(pieceSizes('Cot pneumatic cu filet 1/8" pentru furtun de 6 mm').sort()).toEqual(["1/8", "6"]);
    expect(pieceSizes("Vană DN50, set de 4")).toEqual(["50"]);
    expect(pieceSizes("Furtun 8x6 mm").sort()).toEqual(["6", "8"]);
    expect(pieceSizes("Manometru")).toEqual([]);
  });
  it("6 mm isn't 6 inch", () => {
    expect(pieceSizes('Cuplă 2" pentru furtun')).toEqual(['2"']);
    expect(sizesIn(["6"], 'Kamlock-Kupplung (D) Rp 6"(IG), Messing')).toBe(0);
    expect(sizesIn(["6"], 'Kupplungsdose (NW7,2) 6 (1/4")mm Schlauch, Messing')).toBe(1);
    expect(sizesIn(["1/4"], 'Schlauchkupplung, G 1/4"(AG)')).toBe(1);
  });
  it("finds them as whole numbers in a product's name", () => {
    expect(sizesIn(["1/8", "6"], "QSW-1/8-6 (130597) Push-in fitting")).toBe(2);
    expect(sizesIn(["1/8", "6"], "QSW-1/8-4 (130596) Push-in fitting")).toBe(1);
    expect(sizesIn(["1/8", "6"], "QSW-1/4-16 (130599)")).toBe(0);
  });
});
