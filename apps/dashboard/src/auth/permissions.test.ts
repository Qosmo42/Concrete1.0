/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { allows } from "./permissions";
import { loginUrl, safeNext } from "./redirect";
import { breadcrumbsFor, visibleSections } from "../layouts/nav";

describe("allows", () => {
  it("checks a single permission, any-of lists and the empty requirement", () => {
    expect(allows(["tickets.read"], "tickets.read")).toBe(true);
    expect(allows(["tickets.read"], "staff.manage")).toBe(false);
    expect(allows(["tickets.read"], ["staff.manage", "tickets.read"])).toBe(true);
    expect(allows([], ["staff.manage"])).toBe(false);
    expect(allows([], undefined)).toBe(true);
  });
});

describe("redirect helpers", () => {
  it("only accepts same-origin paths", () => {
    expect(safeNext("/tickets?q=a")).toBe("/tickets?q=a");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/login")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
  it("builds the login url with next", () => {
    expect(loginUrl("/inbox/abc?x=1")).toBe("/login?next=%2Finbox%2Fabc%3Fx%3D1");
    expect(loginUrl("/")).toBe("/login");
  });
});

describe("navigation", () => {
  it("hides items the user lacks permission for", () => {
    const labels = visibleSections(["tickets.read"]).flatMap((s) => s.items.map((i) => i.label));
    expect(labels).toContain("Inbox");
    expect(labels).toContain("Profile");
    expect(labels).not.toContain("Staff");
    expect(labels).not.toContain("Webhooks");
  });
  it("derives breadcrumbs", () => {
    expect(breadcrumbsFor("/tickets/abc").map((c) => c.label)).toEqual(["Threads", "Details"]);
    expect(breadcrumbsFor("/settings/api").map((c) => c.label)).toEqual([
      "Configuration",
      "API management",
    ]);
  });
});
