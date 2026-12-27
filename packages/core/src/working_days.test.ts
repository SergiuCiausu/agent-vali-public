import { describe, expect, it } from "vitest";
import { addDays, addMonths, isDay, monthGrid, mondayOf, weekDays, daysBetween } from "./days";
import { addWorkingDays, holidayName, isWorkingDay, orthodoxEaster, romanianHolidays, workingDaysBetween } from "./working_days";

describe("days", () => {
  it("does month and week maths on strings", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", -1)).toBe("2025-12-01");
    expect(mondayOf("2026-11-22")).toBe("2026-11-16"); // Sunday → its Monday
    expect(weekDays("2026-11-21")).toHaveLength(7);
    expect(daysBetween("2026-11-21", "2026-11-24")).toBe(3);
  });

  it("builds a 6-week grid starting on Monday", () => {
    const g = monthGrid("2026-11-21");
    expect(g.monthStart).toBe("2026-11-01");
    expect(g.days[0]).toBe("2026-10-26");
    expect(g.days).toHaveLength(42);
  });

  it("validates days", () => {
    expect(isDay("2026-02-28")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("26-02-01")).toBe(false);
  });
});

describe("orthodoxEaster", () => {
  it("matches known dates", () => {
    expect(orthodoxEaster(2024)).toBe("2024-05-05");
    expect(orthodoxEaster(2025)).toBe("2025-04-20");
    expect(orthodoxEaster(2026)).toBe("2026-04-12");
    expect(orthodoxEaster(2027)).toBe("2027-05-02");
  });
});

describe("romanian holidays", () => {
  it("includes fixed and Easter-based days", () => {
    const h = romanianHolidays(2026);
    expect(h.get("2026-12-01")).toBe("Ziua Națională");
    expect(h.get("2026-04-10")).toBe("Vinerea Mare");
    expect(h.get("2026-04-13")).toBe("Paștele");
    expect(h.get("2026-05-31")).toBe("Rusaliile");
    expect(holidayName("2026-01-07")).toBe("Sf. Ioan Botezătorul");
  });

  it("adds 6–7 January only from 2024", () => {
    expect(holidayName("2023-01-06")).toBeNull();
    expect(holidayName("2024-01-06")).toBe("Bobotează");
  });
});

describe("working days", () => {
  it("skips weekends and holidays", () => {
    expect(isWorkingDay("2026-11-23")).toBe(true); // Monday
    expect(isWorkingDay("2026-11-21")).toBe(false); // Saturday
    expect(isWorkingDay("2026-11-30")).toBe(false); // Sf. Andrei
  });

  it("adds working days across a long weekend", () => {
    // Fri 27 Nov + 3 → Mon 30 (holiday) and Tue 1 Dec (holiday) skipped → Wed 2, Thu 3, Fri 4
    expect(addWorkingDays("2026-11-27", 3)).toBe("2026-12-04");
    expect(addWorkingDays("2026-11-21", 0)).toBe("2026-11-23");
    expect(addWorkingDays("2026-12-24", 1)).toBe("2026-12-28");
  });

  it("counts working days between two days", () => {
    expect(workingDaysBetween("2026-11-20", "2026-11-23")).toBe(1);
    expect(workingDaysBetween("2026-11-27", "2026-12-04")).toBe(3);
    expect(workingDaysBetween("2026-11-23", "2026-11-20")).toBe(0);
  });
});
