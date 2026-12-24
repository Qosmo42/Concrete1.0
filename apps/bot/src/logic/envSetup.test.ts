/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { parseRoleMapEnv, parseSnowflake } from "./envSetup";

describe("env setup parsing", () => {
  it("parses role maps and skips invalid pairs", () => {
    expect(parseRoleMapEnv("111111:ADMIN, 222222:staff,bad,333:NOPE,444444:VIEWER")).toEqual([
      { discordRoleId: "111111", key: "ADMIN" },
      { discordRoleId: "222222", key: "STAFF" },
      { discordRoleId: "444444", key: "VIEWER" },
    ]);
    expect(parseRoleMapEnv(undefined)).toEqual([]);
    expect(parseRoleMapEnv("")).toEqual([]);
  });
  it("validates snowflakes", () => {
    expect(parseSnowflake(" 123456789012345678 ")).toBe("123456789012345678");
    expect(parseSnowflake("abc")).toBeUndefined();
    expect(parseSnowflake("")).toBeUndefined();
  });
});
