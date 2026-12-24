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
  canAssignRole,
  groupPermissions,
  isSelectable,
  lockedPermissions,
  permissionLabel,
  togglePermission,
} from "./permissionGroups";

const ALL = ["tickets.read", "tickets.reply", "staff.read", "audit.read", "misc"];

describe("permission groups", () => {
  it("groups by the prefix before the dot, keeping order", () => {
    expect(groupPermissions(ALL)).toEqual([
      { group: "tickets", permissions: ["tickets.read", "tickets.reply"] },
      { group: "staff", permissions: ["staff.read"] },
      { group: "audit", permissions: ["audit.read"] },
      { group: "misc", permissions: ["misc"] },
    ]);
    expect(groupPermissions([])).toEqual([]);
  });
  it("labels permissions by action", () => {
    expect(permissionLabel("tickets.read")).toBe("Read");
    expect(permissionLabel("settings.manage")).toBe("Manage");
    expect(permissionLabel("misc")).toBe("Misc");
  });
  it("only lets you tick what you hold", () => {
    expect(isSelectable("tickets.read", ["tickets.read"])).toBe(true);
    expect(isSelectable("staff.read", ["tickets.read"])).toBe(false);
    expect(lockedPermissions(["tickets.read", "staff.read"], ["tickets.read"])).toEqual([
      "staff.read",
    ]);
  });
  it("toggles while preserving canonical order", () => {
    expect(togglePermission(["staff.read"], "tickets.read", true, ALL)).toEqual([
      "tickets.read",
      "staff.read",
    ]);
    expect(togglePermission(["tickets.read", "staff.read"], "staff.read", false, ALL)).toEqual([
      "tickets.read",
    ]);
  });
  it("allows assigning a role only when you hold all its permissions", () => {
    expect(canAssignRole(["tickets.read"], ["tickets.read", "staff.read"])).toBe(true);
    expect(canAssignRole(["tickets.read", "audit.read"], ["tickets.read"])).toBe(false);
    expect(canAssignRole([], [])).toBe(true);
  });
});
