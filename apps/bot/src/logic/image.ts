/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

export type ImageMime = "image/png" | "image/jpeg" | "image/gif";
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Identify an image by its magic bytes (never trust Content-Type). */
export function sniffImage(buf: Uint8Array): ImageMime | null {
  const b = buf;
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  )
    return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (
    b.length >= 6 &&
    b[0] === 0x47 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) &&
    b[5] === 0x61
  )
    return "image/gif";
  return null;
}

export const toDataUri = (buf: Uint8Array, mime: ImageMime): string =>
  `data:${mime};base64,${Buffer.from(buf).toString("base64")}`;

export const isHttpUrl = (s: string): boolean => {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * Uploaded files are stored with the public APP_URL in their address. The bot talks to the API
 * directly, so rewrite those to the internal API address. Without this, a bot that cannot reach the
 * public URL (for example when `pnpm dev` runs on other ports) fails with "fetch failed".
 */
export function resolveAssetUrl(url: string, appUrl: string, apiUrl: string): string {
  const prefix = `${appUrl.replace(/\/+$/, "")}/api/v1/uploads/`;
  if (!url.startsWith(prefix)) return url;
  return `${apiUrl.replace(/\/+$/, "")}/api/v1/uploads/${url.slice(prefix.length)}`;
}
