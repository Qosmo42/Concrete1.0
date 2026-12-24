/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { ACTIVE_STATUSES, parseFilters, serializeFilters, toApiFilters } from "./filters";

describe("ticket filters", () => {
  it("round-trips through the URL and omits defaults", () => {
    const f = parseFilters(new URLSearchParams("q=refund&priority=HIGH&page=2"));
    expect(f).toMatchObject({ q: "refund", priority: "HIGH", page: 2, status: "" });
    expect(serializeFilters(f).toString()).toBe("q=refund&priority=HIGH&page=2");
    expect(serializeFilters({ ...f, q: "", priority: "", page: 1 }, {}).toString()).toBe("");
  });
  it("ignores invalid values and keeps defaults", () => {
    const f = parseFilters(new URLSearchParams("status=bogus&priority=nope&page=-4"), {
      status: "active",
    });
    expect(f).toMatchObject({ status: "active", priority: "", page: 1 });
  });
  it("maps to API filters", () => {
    const f = parseFilters(new URLSearchParams("status=active&assignee=me&q=%20x%20"));
    expect(toApiFilters(f, 25)).toMatchObject({
      status: ACTIVE_STATUSES,
      assignee: "me",
      q: "x",
      pageSize: 25,
    });
  });
});
