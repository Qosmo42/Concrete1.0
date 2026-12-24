/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { areaPath, formatMs, linePath, linearScale, nearestIndex, niceMax, ticks } from "./scale";

describe("chart math", () => {
  it("scales linearly and tolerates a flat domain", () => {
    const s = linearScale([0, 10], [100, 0]);
    expect(s(0)).toBe(100);
    expect(s(5)).toBe(50);
    expect(s(10)).toBe(0);
    expect(linearScale([3, 3], [7, 9])(3)).toBe(7);
  });
  it("rounds maxima up to nice numbers", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(480)).toBe(500);
    expect(niceMax(Number.NaN)).toBe(1);
    expect(ticks(10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
  });
  it("builds line and area paths", () => {
    expect(
      linePath([
        { x: 0, y: 10 },
        { x: 5, y: 4.123 },
      ]),
    ).toBe("M0 10L5 4.12");
    expect(
      linePath([
        { x: 0, y: 1 },
        { x: 1, y: null },
        { x: 2, y: 3 },
      ]),
    ).toBe("M0 1M2 3");
    expect(linePath([])).toBe("");
    expect(
      areaPath(
        [
          { x: 0, y: 5 },
          { x: 10, y: 2 },
        ],
        20,
      ),
    ).toBe("M0 5L10 2L10 20L0 20Z");
    expect(areaPath([], 20)).toBe("");
  });
  it("finds the nearest evenly spaced point", () => {
    expect(nearestIndex(0, 0, 100, 5)).toBe(0);
    expect(nearestIndex(100, 0, 100, 5)).toBe(4);
    expect(nearestIndex(49, 0, 100, 5)).toBe(2);
    expect(nearestIndex(-20, 0, 100, 5)).toBe(0);
    expect(nearestIndex(50, 0, 100, 1)).toBe(0);
  });
  it("formats milliseconds into human units", () => {
    expect(formatMs(null)).toBe("—");
    expect(formatMs(450)).toBe("450ms");
    expect(formatMs(12_000)).toBe("12s");
    expect(formatMs(318_000)).toBe("5.3m");
    expect(formatMs(3.4 * 3_600_000)).toBe("3.4h");
    expect(formatMs(3 * 86_400_000)).toBe("3d");
  });
});
