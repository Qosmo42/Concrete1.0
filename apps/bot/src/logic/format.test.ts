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
  attachmentLinks,
  formatCustomerDelivery,
  formatMirrorEmbed,
  type MirrorMessage,
} from "./format";

const base: MirrorMessage = {
  authorType: "CUSTOMER",
  source: "DISCORD",
  isInternal: false,
  authorName: "Sam",
  content: "hello",
  attachments: [],
};

describe("formatMirrorEmbed", () => {
  it("formats customer messages normally", () => {
    const e = formatMirrorEmbed(base);
    expect(e.author?.name).toBe("Sam");
    expect(e.title).toBeUndefined();
    expect(e.description).toBe("hello");
  });
  it("marks internal notes clearly", () => {
    const e = formatMirrorEmbed({
      ...base,
      authorType: "STAFF",
      isInternal: true,
      source: "DASHBOARD",
    });
    expect(e.title).toBe("Internal note");
    expect(e.footer?.text).toContain("Dashboard");
  });
  it("labels staff replies with their source", () => {
    const e = formatMirrorEmbed({ ...base, authorType: "STAFF", source: "API" });
    expect(e.footer?.text).toContain("API");
  });
  it("truncates to the embed description limit", () => {
    const e = formatMirrorEmbed({ ...base, content: "x".repeat(10000) });
    expect(e.description).toHaveLength(4096);
  });
  it("adds attachment links", () => {
    const e = formatMirrorEmbed({
      ...base,
      attachments: [{ filename: "a[1].png", url: "https://x/a.png" }],
    });
    expect(e.fields?.[0]?.value).toBe("[a1.png](https://x/a.png)");
  });
});

describe("formatCustomerDelivery", () => {
  it("uses staff display name and falls back", () => {
    expect(
      formatCustomerDelivery({ staffName: "Ann", content: "hi", attachments: [] }).author?.name,
    ).toBe("Ann");
    expect(
      formatCustomerDelivery({ staffName: null, content: "hi", attachments: [] }).author?.name,
    ).toBe("Support Team");
  });
});

describe("attachmentLinks", () => {
  it("is empty without attachments", () => expect(attachmentLinks([])).toBe(""));
});
