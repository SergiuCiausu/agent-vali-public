import { describe, expect, it } from "vitest";
import { bucharestDay, formatDayShort, formatMonthTitle } from "./format";

describe("format", () => {
  it("finds the Bucharest day around midnight", () => {
    expect(bucharestDay(Date.parse("2026-11-22T22:30:00Z"))).toBe("2026-11-23"); // 00:30 local
    expect(bucharestDay(Date.parse("2026-11-22T21:30:00Z"))).toBe("2026-11-22");
    expect(bucharestDay(Date.parse("2026-07-01T21:30:00Z"))).toBe("2026-07-02"); // summer, UTC+3
  });

  it("formats days in Romanian", () => {
    expect(formatMonthTitle("2026-11-21")).toBe("noiembrie 2026");
    expect(formatDayShort("2026-11-23")).toMatch(/23 nov/);
  });
});
