import { describe, expect, it } from "vitest";
import { bearingFit, bearingOf } from "./bearing.ts";
import { matchFind } from "./match.ts";

describe("bearing codes", () => {
  it("reads them however they are written", () => {
    for (const t of ["Rulment 6205-2RS", "rulment 6205 2RS C3".replace(" C3", ""), "6205 2rs SKF", "Rulment SKF 6205.2RS 25x52x15"]) expect(bearingOf(t)).toMatchObject({ base: "6205", family: "rs", clearance: null });
    expect(bearingOf("Rulment 6205 2RS/C3")).toMatchObject({ family: "rs", clearance: "c3" });
    expect(bearingOf("NU 205 ECP")).toMatchObject({ base: "nu205", extra: ["ecp"] });
    expect(bearingOf("Lagar UCP205")).toMatchObject({ base: "ucp205" });
    expect(bearingOf("6205")).toMatchObject({ base: "6205", family: "open" });
  });

  it("isn't fooled by other numbers", () => {
    for (const t of ["Curea SPA 1250", "Motor 1500 rpm", "Furtun 2000 mm", "Teava 6205 buc", "Cablu, a nu depasi 250 A", "Lant 08B-1", ""]) expect(bearingOf(t)).toBeNull();
  });

  const fit = (asked: string, product: string) => bearingFit(bearingOf(asked)!, product);
  it("the same bearing, or one to check and why", () => {
    expect(fit("rulment 6205 2RS", "6205 2RS     (MSC) 25x52x15mm")).toEqual({ exact: true, check: null });
    expect(fit("rulment 6205 2RS", "6205-2RSH")).toEqual({ exact: false, check: "etanșare 2RSH, cerut 2RS" });
    expect(fit("rulment 6205 2RS", "6205 2RS C3 (KOYO)")!.check).toBe("joc C3");
    expect(fit("rulment 6205 2RS C3", "6205 2RS (KOYO)")!.check).toBe("joc normal, cerut C3");
    expect(fit("rulment 6205 ZZ", "6205.2ZR.C3")!.check).toContain("etanșare 2ZR");
    expect(fit("rulment 6205", "6205 /R/     (SKF) 25x52x15mm")!.exact).toBe(true);
    expect(fit("rulment 6205", "6205 NR")!.check).toContain("NR");
    expect(fit("rulment 6205 2RS", "W 6205-2RS1/C3")!.check).toContain("variantă W");
    expect(fit("NU 205 ECP", "NU 205 ECP/C3")!.check).toBe("joc C3");
    expect(fit("NU 205 ECP", "NU205-ECP")!.exact).toBe(true);
  });

  it("never another bearing", () => {
    for (const p of ["16205 2RS", "62052 2RS", "6305 2RS", "1726205-2RS1", "6205 ZZ", "6205", "NU 6205 2RS"]) expect(fit("rulment 6205 2RS", p)).toBeNull();
    expect(fit("NU 205", "NJ 205")).toBeNull();
    expect(fit("NU 205", "NU 2205")).toBeNull();
  });

  it("the web scout judges a bearing by its code", () => {
    const piece = { description: "Rulment 6205 2RS C3", specs: null, brand: null };
    const find = (title: string) => ({ title, sku: null, brand: null, gtin: null, url: "https://x.ro/p" });
    expect(matchFind(piece as never, find("6205 2RS C3 (KOYO)"))).toMatchObject({ verdict: "yes" });
    expect(matchFind(piece as never, find("6205-2RSH/C3"))).toMatchObject({ verdict: "unsure" });
    expect(matchFind(piece as never, find("Rulment 6305 2RS C3"))).toMatchObject({ verdict: "no" });
  });
});
