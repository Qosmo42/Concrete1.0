/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { brandEmbed, DEFAULT_ACCENT, hexToInt, imageHash, parseBranding } from "./branding";
import { isHttpUrl, sniffImage, toDataUri } from "./image";

describe("branding", () => {
  it("parses defensively", () => {
    expect(
      parseBranding({ name: " Acme ", logoUrl: 3, bannerUrl: "", accentColor: "#fff" }),
    ).toEqual({ name: "Acme", accentColor: "#fff" });
    expect(parseBranding(null)).toEqual({});
    expect(parseBranding([])).toEqual({});
  });
  it("converts hex colours", () => {
    expect(hexToInt("#ff0000")).toBe(0xff0000);
    expect(hexToInt("0f0")).toBe(0x00ff00);
    expect(hexToInt("nope")).toBe(DEFAULT_ACCENT);
    expect(hexToInt(undefined)).toBe(DEFAULT_ACCENT);
  });
  it("hashes only image urls", () => {
    expect(imageHash({ logoUrl: "a", name: "x" })).toBe(imageHash({ logoUrl: "a", name: "y" }));
    expect(imageHash({ logoUrl: "a" })).not.toBe(imageHash({ logoUrl: "b" }));
  });
  it("brands embeds", () => {
    const e = brandEmbed(
      { description: "d", footer: { text: "f" } },
      { name: "Acme", accentColor: "#000000" },
      { footer: true },
    );
    expect(e.color).toBe(0);
    expect(e.footer?.text).toBe("f · Acme");
    expect(brandEmbed({}, { name: "Acme" }, { footer: false }).footer).toBeUndefined();
    expect(brandEmbed({}, { name: "Acme" }, { footer: true }).footer?.text).toBe("Acme");
  });
});

describe("image sniffing", () => {
  it("detects formats", () => {
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      "image/png",
    );
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe("image/gif");
  });
  it("rejects non-images", () => {
    expect(sniffImage(new TextEncoder().encode("<html></html>"))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
  it("builds data uris and validates urls", () => {
    expect(toDataUri(Uint8Array.from([1, 2]), "image/png")).toBe("data:image/png;base64,AQI=");
    expect(isHttpUrl("https://x.y/a.png")).toBe(true);
    expect(isHttpUrl("file:///etc/passwd")).toBe(false);
    expect(isHttpUrl("nope")).toBe(false);
  });
});
