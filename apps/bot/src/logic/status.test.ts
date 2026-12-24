/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { DEFAULT_STATUS, parseStatus, renderStatusText } from "./status";

describe("bot status", () => {
  it("falls back to defaults for junk input", () => {
    expect(parseStatus(null)).toEqual(DEFAULT_STATUS);
    expect(parseStatus({ state: "nope", activity: 5 })).toEqual(DEFAULT_STATUS);
  });
  it("keeps valid values and clamps text length", () => {
    const s = parseStatus({ state: "dnd", activity: "watching", text: "x".repeat(300) });
    expect(s.state).toBe("dnd");
    expect(s.activity).toBe("watching");
    expect(s.text).toHaveLength(128);
  });
  it("renders placeholders", () => {
    expect(renderStatusText("{open} open on {servers} servers", { open: 3, servers: 2 })).toBe(
      "3 open on 2 servers",
    );
    expect(renderStatusText("  ", { open: 0, servers: 0 })).toBe("");
  });
});
