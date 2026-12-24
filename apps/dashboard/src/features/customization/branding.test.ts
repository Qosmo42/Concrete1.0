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
  MAX_IMAGE_BYTES,
  contrastText,
  normalizeHex,
  validateAccent,
  validateBrandName,
  validateImage,
} from "./branding";

describe("branding validation", () => {
  it("normalises hex colours", () => {
    expect(normalizeHex("#5865F2")).toBe("#5865f2");
    expect(normalizeHex("abc")).toBe("#aabbcc");
    expect(normalizeHex(" #fff ")).toBe("#ffffff");
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
    expect(validateAccent("#zzzzzz")).not.toBeNull();
    expect(validateAccent("#00ff00")).toBeNull();
  });
  it("checks image type and size", () => {
    expect(validateImage({ type: "image/png", size: 1000 })).toBeNull();
    expect(validateImage({ type: "image/gif", size: MAX_IMAGE_BYTES })).toBeNull();
    expect(validateImage({ type: "image/svg+xml", size: 10 })).toMatch(/PNG/);
    expect(validateImage({ type: "image/png", size: MAX_IMAGE_BYTES + 1 })).toMatch(/8 MB/);
    expect(validateImage({ type: "image/png", size: 0 })).toMatch(/empty/);
  });
  it("limits the name length", () => {
    expect(validateBrandName("x".repeat(60))).toBeNull();
    expect(validateBrandName("x".repeat(61))).not.toBeNull();
  });
  it("picks a readable text colour", () => {
    expect(contrastText("#ffffff")).toBe("#000000");
    expect(contrastText("#000000")).toBe("#ffffff");
    expect(contrastText("#5865f2")).toBe("#ffffff");
    expect(contrastText("nonsense")).toBe("#ffffff");
  });
});
