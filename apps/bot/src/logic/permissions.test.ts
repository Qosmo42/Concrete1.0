/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import {
  mappedRoleIds,
  parseRoleMappings,
  staffDiscordRoleIds,
  unionPermissions,
} from "./permissions";

describe("role mappings", () => {
  it("parses only string values from objects", () => {
    expect(parseRoleMappings({ a: "r1", b: 3, c: "" })).toEqual({ a: "r1" });
    expect(parseRoleMappings(null)).toEqual({});
    expect(parseRoleMappings(["x"])).toEqual({});
    expect(parseRoleMappings("x")).toEqual({});
  });
  it("maps member roles to role ids without duplicates", () => {
    const m = { d1: "r1", d2: "r1", d3: "r2" };
    expect(mappedRoleIds(m, ["d1", "d2", "zzz"])).toEqual(["r1"]);
    expect(mappedRoleIds(m, [])).toEqual([]);
  });
  it("unions permissions", () => {
    expect(unionPermissions([["a", "b"], ["b", "c"], []])).toEqual(["a", "b", "c"]);
  });
  it("lists staff roles", () => {
    expect(staffDiscordRoleIds({ d1: "r1", d2: "r2" })).toEqual(["d1", "d2"]);
  });
});
