/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

/** Validation and helpers for the branding form. The API requires "#rrggbb" and uploaded-file URLs. */

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif"] as const;
export const DEFAULT_ACCENT = "#5865f2";

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const HEX3 = /^#[0-9a-fA-F]{3}$/;

/** Normalise "#abc" / "#AABBCC" / "aabbcc" to lowercase "#rrggbb", or null if invalid. */
export function normalizeHex(input: string): string | null {
  const v = input.trim();
  const withHash = v.startsWith("#") ? v : `#${v}`;
  if (HEX6.test(withHash)) return withHash.toLowerCase();
  if (HEX3.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

export function validateAccent(input: string): string | null {
  return normalizeHex(input) ? null : "Use a hex colour like #5865f2.";
}

export function validateImage(file: { type: string; size: number }): string | null {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type))
    return "Use a PNG, JPEG or GIF image.";
  if (file.size > MAX_IMAGE_BYTES) return "The image must be 8 MB or smaller.";
  if (file.size === 0) return "The file is empty.";
  return null;
}

export function validateBrandName(name: string): string | null {
  return name.trim().length > 60 ? "Keep the name to 60 characters or fewer." : null;
}

/** Black or white, whichever reads better on the given background colour. */
export function contrastText(hex: string): "#000000" | "#ffffff" {
  const n = normalizeHex(hex) ?? DEFAULT_ACCENT;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.4 ? "#000000" : "#ffffff";
}
