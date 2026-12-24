/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { truncate } from "./limits";

describe("truncate", () => {
  it("keeps short text", () => expect(truncate("abc", 5)).toBe("abc"));
  it("keeps text exactly at the limit", () => expect(truncate("abcde", 5)).toBe("abcde"));
  it("cuts long text to the limit including the ellipsis", () => {
    const out = truncate("a".repeat(5000), 2000);
    expect(out).toHaveLength(2000);
    expect(out.endsWith("…")).toBe(true);
  });
  it("handles tiny limits", () => {
    expect(truncate("abc", 0)).toBe("");
    expect(truncate("abc", 1)).toBe("…");
  });
});
