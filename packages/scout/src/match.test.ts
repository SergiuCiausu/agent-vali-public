import { describe, expect, it } from "vitest";
import { matchFind, pieceQuery, typeWords, type Piece } from "./match.ts";
import { conflicts, readSpecs } from "./specs.ts";

const f = (title: string, extra: Partial<{ sku: string; brand: string; url: string; gtin: string }> = {}) => ({
  title,
  sku: extra.sku ?? null,
  brand: extra.brand ?? null,
  gtin: extra.gtin ?? null,
  url: extra.url ?? "https://ex.ro/p/1",
});

describe("readSpecs", () => {
  it("sizes, sections, current, power, poles, IP, DN, thread, curve", () => {
    const s = readSpecs("Cablu NYY-J 3x2,5 mm²");
    expect([...s.values.size!]).toEqual(["3x2p5"]);
    expect([...readSpecs("Conductor FY 6 mm² galben-verde").values.mm2!]).toEqual(["6"]);
    const b = readSpecs("Întrerupător automat 1P C16 6kA");
    expect([...b.values.amps!]).toEqual(["16"]);
    expect([...b.values.curve!]).toEqual(["c"]);
    expect([...b.values.poles!]).toEqual(["1p"]);
    expect([...readSpecs("Motor 2,2 kW").values.watts!]).toEqual(["2200"]);
    expect([...readSpecs("Motor 2200W").values.watts!]).toEqual(["2200"]);
    expect([...readSpecs("Doză IP 65").values.ip!]).toEqual(["65"]);
    expect([...readSpecs("Robinet DN50").values.dn!]).toEqual(["50"]);
    expect([...readSpecs("Șurub M8x20").values.thread!]).toEqual(["8"]);
  });
  it("codes are letters+digits, not units or sizes", () => {
    expect([...readSpecs("Siemens 5SL6116-7 întrerupător 16A").codes]).toEqual(["5sl6116"]);
    expect([...readSpecs("Cablu 3x2,5 100m 230V IP65 M8").codes]).toEqual([]);
  });
  it("a different value on a stated dimension is a conflict", () => {
    expect(conflicts(readSpecs("cablu 3x2,5"), readSpecs("cablu 3 x 1.5 mmp"))).toEqual(["size"]);
    expect(conflicts(readSpecs("cablu 3x2,5"), readSpecs("cablu nyy"))).toEqual([]);
  });
});

describe("matchFind", () => {
  const cable: Piece = { id: "1", description: "Cablu NYY-J 3x2,5 mm²", qty: 100, unit: "m" };

  it("same type and size: yes", () => {
    expect(matchFind(cable, f("Cablu electric NYY-J 3x2,5 mm², rolă 100 m")).verdict).toBe("yes");
    expect(matchFind(cable, f("Rola cablu NYY-J 3 x 2.5 mmp 50 m")).verdict).toBe("yes");
  });
  it("another size: no, with the reason", () => {
    const m = matchFind(cable, f("Cablu NYY-J 3x1,5 mm² rolă 100 m"));
    expect(m.verdict).toBe("no");
    expect(m.reasons[0]).toContain("secțiune");
  });
  it("another cable type, same size: not yes", () => {
    expect(matchFind(cable, f("Cablu CYY-F 3x2,5 mm²")).verdict).not.toBe("yes");
  });
  it("unrelated product: no", () => {
    expect(matchFind(cable, f("Priză dublă cu împământare albă")).verdict).toBe("no");
  });
  it("the size isn't on the find: unsure", () => {
    expect(matchFind(cable, f("Cablu NYY-J negru")).verdict).toBe("unsure");
  });
  it("the piece's code on the page: yes", () => {
    const p: Piece = { id: "2", description: "Întrerupător automat Siemens 5SL6116-7 1P C16" , brand: "Siemens" };
    expect(matchFind(p, f("Siguranță automată 1P C16 6kA", { sku: "5SL6116-7", brand: "Siemens" }))).toMatchObject({ verdict: "yes", by: "rules" });
  });
  it("named brand: another brand is equivalent, an unknown brand is unsure", () => {
    const p: Piece = { id: "3", description: "Întrerupător automat 1P C16", brand: "Schneider" };
    expect(matchFind(p, f("Întrerupător automat 1P C16 6kA", { brand: "ABB" })).verdict).toBe("equivalent");
    expect(matchFind(p, f("Întrerupător automat 1P C16 6kA")).verdict).toBe("unsure");
    expect(matchFind(p, f("Întrerupător automat Schneider 1P C16")).verdict).toBe("yes");
    // C16 vs C20 is never equivalent.
    expect(matchFind(p, f("Întrerupător automat 1P C20", { brand: "ABB" })).verdict).toBe("no");
  });
});

describe("typeWords", () => {
  it("capital type codes, not common acronyms, not an all-caps description", () => {
    expect(typeWords("Cablu NYY-J 3x2,5 mm²")).toEqual(["nyy"]);
    expect(typeWords("Țeavă PPR 20 mm PN20")).toEqual(["ppr"]);
    expect(typeWords("Tub PVC flexibil 20 mm")).toEqual([]);
    expect(typeWords("CABLU NYY-J 3X2,5 PENTRU EXTERIOR")).toEqual([]);
  });
});

describe("pieceQuery", () => {
  it("drops brackets and keeps 8 words", () => {
    expect(pieceQuery({ id: "x", description: "Cablu NYY-J 3x2,5 (pentru exterior; îngropat) rolă de 100 m negru cupru izolat" })).toBe("Cablu NYY-J 3x2,5 rolă de 100 m negru");
  });
});

describe("matchFind: another kind of product", () => {
  const chain: Piece = { id: "p", description: "Lant 04B-1", qty: 10, unit: "m" };
  const find = (title: string, brand: string | null = null) => ({ title, sku: null, brand, url: "https://shop-a.example.com/x", gtin: null });
  it("a sprocket for the chain is no, even with the same code", () => {
    expect(matchFind(chain, find("Roata de lant 04B-1 Z=08"))).toMatchObject({ verdict: "no", reasons: ["alt tip de produs: roata, nu lant"] });
  });
  it("the chain itself still matches, also with the brand first", () => {
    expect(matchFind(chain, find("Lant 04B-1 Vision")).verdict).toBe("yes");
    expect(matchFind(chain, find("IWIS Lant 04B-1 Elite", "IWIS")).verdict).toBe("yes");
  });
});

describe("matchFind: a catalog in another language", () => {
  const piece: Piece = { id: "p", description: "Furtun de pompieri" };
  const hose = { title: "Feuerlöschschlauch DIN 14811, DN25-25-D, weiß, Klasse 1-L1, 5mtr.", sku: "FS-25", brand: null, gtin: null, url: "https://www.shop-b.example.com/artikel/de/x/FS-25" };

  it("the German term counts like the Romanian words", () => {
    expect(matchFind(piece, hose).reasons).toContain("0% din cuvinte");
    const m = matchFind({ ...piece, alt: { lang: "de", terms: ["Feuerlöschschlauch", "Druckschlauch"] } }, hose);
    expect(m.verdict).toBe("yes");
    expect(m.reasons).toContain("100% din cuvinte");
  });

  it("an unrelated German product is not a match", () => {
    const sprocket = { ...hose, title: "Kettenrad 08B-1, 17 Zähne", url: "https://www.shop-b.example.com/artikel/de/x/KR-08" };
    expect(matchFind({ ...piece, alt: { lang: "de", terms: ["Feuerlöschschlauch", "Druckschlauch"] } }, sprocket).verdict).not.toBe("yes");
  });
});

describe("pieceQuery: where to look isn't what to look for", () => {
  it("drops 'din catalogul X' in or out of brackets", () => {
    expect(pieceQuery({ id: "x", description: "Furtun de pompieri (din catalogul ShopB)" })).toBe("Furtun de pompieri");
    expect(pieceQuery({ id: "x", description: "Furtun de pompieri din catalogul ShopB" })).toBe("Furtun de pompieri");
    expect(pieceQuery({ id: "x", description: "Lant 08B-1 catalog ShopA" })).toBe("Lant 08B-1");
  });
});
