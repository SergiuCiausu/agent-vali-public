import { describe, expect, it } from "vitest";
import { countRo, nameList, needFailedBody, needResultBody, newNeedNotification } from "./notification_text";

const deal = { name: "Produse Festo", accountName: "Prefab S.A." };
const many = (n: number) => Array.from({ length: n }, (_, i) => `Piesa ${i + 1}`);

describe("notification texts", () => {
  it("counts in Romanian", () => {
    expect([0, 1, 2, 19, 20, 100, 101, 119, 120].map((n) => countRo(n, "piesă", "piese"))).toEqual([
      "0 piese", "1 piesă", "2 piese", "19 piese", "20 de piese", "100 de piese", "101 piese", "119 piese", "120 de piese",
    ]);
  });

  it("names two products, then counts the rest", () => {
    expect(nameList(many(1))).toBe("Piesa 1");
    expect(nameList(many(2))).toBe("Piesa 1 și Piesa 2");
    expect(nameList(many(5))).toBe("Piesa 1, Piesa 2 și încă 3");
    expect(nameList(["x".repeat(300)])).toHaveLength(60);
  });

  it("says which product has no supplier", () => {
    expect(needResultBody(deal, ["Cilindru"], ["Cilindru"])).toBe("Produse Festo · fără furnizor: Cilindru");
    expect(needResultBody(deal, ["Cilindru", "Cablu", "Pompă"], ["Cilindru"])).toBe("Produse Festo · furnizori pentru 2 din 3 poziții, fără furnizor: Cilindru");
    expect(needResultBody(deal, many(1), [])).toBe("Produse Festo · furnizori găsiți: Piesa 1");
    expect(needResultBody(deal, many(20), [])).toBe("Produse Festo · furnizori pentru toate cele 20 de poziții");
    expect(needFailedBody(deal, "Nevoia e goală.")).toBe("Produse Festo · nu am putut extrage piesele: Nevoia e goală.");
  });

  it("says who it is from and what they ask for", () => {
    expect(newNeedNotification({ ...deal, needText: "2 cilindri\n\nDSBC" })).toEqual({ title: "Nevoie nouă: Prefab S.A.", body: "Produse Festo · 2 cilindri DSBC" });
    expect(newNeedNotification({ name: "Pompe", accountName: null })).toEqual({ title: "Nevoie nouă: client necunoscut", body: "Pompe" });
  });

  it("stays short, and a long opportunity name leaves room for the result", () => {
    const long = { name: "n".repeat(500), accountName: "c".repeat(500) };
    const n = newNeedNotification({ ...long, needText: "t".repeat(5000) });
    expect(n.title.length).toBeLessThanOrEqual(160);
    for (const b of [n.body, needResultBody(long, many(40), many(39)), needFailedBody(long, "r".repeat(500))]) expect(b.length).toBeLessThanOrEqual(240);
    expect(needResultBody(long, many(40), many(39))).toContain("fără furnizor: Piesa 1, Piesa 2 și încă 37");
  });
});
