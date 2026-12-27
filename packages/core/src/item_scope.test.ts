import { describe, expect, it } from "vitest";
import { scopeOptions } from "./item_scope";

describe("scopeOptions", () => {
  it("three answers, each a message naming the equipment", () => {
    const o = scopeOptions("Stație de pompare");
    expect(o.map((x) => x.scope)).toEqual(["equipment", "pieces", "ask_client"]);
    expect(o.every((x) => x.ask.includes("Stație de pompare"))).toBe(true);
  });
});
