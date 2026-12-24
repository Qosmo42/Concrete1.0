import { describe, expect, it } from "vitest";
import {
  getBusinessDateKey,
  getBusinessDayRangeForKey,
  getRecentBusinessDateKeys,
} from "@/lib/business-time";
import { roundAverageMinorUnits } from "@/lib/daily-sales";

describe("business calendar boundaries", () => {
  it("uses the configured zone instead of the server's UTC date", () => {
    expect(getBusinessDateKey(new Date("2026-12-20T21:59:00.000Z"), "Asia/Hebron")).toBe("20261220");
    expect(getBusinessDateKey(new Date("2026-12-20T22:00:00.000Z"), "Asia/Hebron")).toBe("20261221");
  });

  it("uses 23-hour and 25-hour business days across DST transitions", () => {
    const springForward = getBusinessDayRangeForKey("20260308", "America/New_York");
    const fallBack = getBusinessDayRangeForKey("20261101", "America/New_York");
    expect((springForward.end.getTime() - springForward.start.getTime()) / 3_600_000).toBe(23);
    expect(springForward.start.toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect((fallBack.end.getTime() - fallBack.start.getTime()) / 3_600_000).toBe(25);
    expect(fallBack.start.toISOString()).toBe("2026-11-01T04:00:00.000Z");
  });

  it("includes each local date in a stable seven-day sequence", () => {
    expect(getRecentBusinessDateKeys(new Date("2026-01-03T22:00:00.000Z"), "UTC", 7)).toEqual([
      "20251228", "20251229", "20251230", "20251231", "20260101", "20260102", "20260103",
    ]);
  });
});

describe("daily financial summaries", () => {
  it("returns zero for an empty day and rounds the average half up", () => {
    expect(roundAverageMinorUnits(0, 0)).toBe(0);
    expect(roundAverageMinorUnits(10, 4)).toBe(3);
    expect(roundAverageMinorUnits(11, 4)).toBe(3);
    expect(roundAverageMinorUnits(12, 4)).toBe(3);
    expect(roundAverageMinorUnits(13, 4)).toBe(3);
    expect(roundAverageMinorUnits(14, 4)).toBe(4);
  });
});
