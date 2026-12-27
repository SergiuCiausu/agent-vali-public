import { describe, expect, it } from "vitest";
import { parsePack } from "./units.ts";

describe("parsePack", () => {
  it.each([
    ["Cablu NYY-J 3x2,5 mm² rolă 100 m", { qty: 100, unit: "m" }],
    ["Cablu CYY-F 3x1.5 colac 50m", { qty: 50, unit: "m" }],
    ["Cablu MYYM 2x1,5 100m/rola", { qty: 100, unit: "m" }],
    ["Cablu FY 6 mm galben-verde 100 m", { qty: 100, unit: "m" }],
    ["Dibluri nylon 8 mm, cutie 100 buc", { qty: 100, unit: "buc" }],
    ["Set 10 bucăți coliere", { qty: 10, unit: "buc" }],
    ["Pachet 50 conectori Wago", { qty: 50, unit: "buc" }],
    ["Adeziv gresie sac 25 kg", { qty: 25, unit: "kg" }],
    ["Vopsea lavabilă 15 l bidon", { qty: 15, unit: "l" }],
  ])("%s", (title, pack) => expect(parsePack(title)).toMatchObject(pack));

  it.each([
    "Întrerupător automat 1P 16A curba C",
    "Șurub M8x20 inox",
    "Cablu NYY-J 3x2,5 mm²",
    "Tub PVC 2 m",
    "Set 3 mm burghie",
    null,
  ])("no pack: %s", (title) => expect(parsePack(title)).toBeNull());
});
