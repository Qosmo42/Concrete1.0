/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { densify, lastDays } from "./series";

describe("analytics series", () => {
  const now = Date.UTC(2026, 2, 10, 15);
  it("lists the last N days ending today", () => {
    expect(lastDays(3, now)).toEqual(["2026-03-08", "2026-03-09", "2026-03-10"]);
  });
  it("fills missing days", () => {
    const days = lastDays(3, now);
    const s = [{ day: "2026-03-09", value: 4 }];
    expect(densify(days, s, 0)).toEqual([0, 4, 0]);
    expect(densify(days, s, null)).toEqual([null, 4, null]);
  });
});
