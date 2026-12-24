/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { DEFAULT_ROLE_PERMISSIONS, hasAllPermissions, hasPermission, isPermission } from "./index";

describe("permissions", () => {
  it("viewer is read-only", () => {
    const v = DEFAULT_ROLE_PERMISSIONS.VIEWER;
    expect(hasPermission(v, "tickets.read")).toBe(true);
    expect(hasPermission(v, "tickets.reply")).toBe(false);
  });
  it("staff can reply and add notes but not manage staff", () => {
    const s = DEFAULT_ROLE_PERMISSIONS.STAFF;
    expect(hasAllPermissions(s, ["tickets.reply", "tickets.note"])).toBe(true);
    expect(hasPermission(s, "staff.manage")).toBe(false);
  });
  it("only owner may delete tickets", () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.OWNER, "tickets.delete")).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.ADMIN, "tickets.delete")).toBe(false);
  });
  it("validates permission strings", () => {
    expect(isPermission("tickets.read")).toBe(true);
    expect(isPermission("nope")).toBe(false);
  });
});
