/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { createHash } from "node:crypto";
import type { EmbedData } from "./format";

export const DEFAULT_ACCENT = 0x6c7cff;

export interface Branding {
  name?: string;
  logoUrl?: string;
  bannerUrl?: string;
  accentColor?: string;
}

const nonEmpty = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

export function parseBranding(raw: unknown): Branding {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: Branding = {};
  const name = nonEmpty(r.name);
  const logoUrl = nonEmpty(r.logoUrl);
  const bannerUrl = nonEmpty(r.bannerUrl);
  const accentColor = nonEmpty(r.accentColor);
  if (name) out.name = name;
  if (logoUrl) out.logoUrl = logoUrl;
  if (bannerUrl) out.bannerUrl = bannerUrl;
  if (accentColor) out.accentColor = accentColor;
  return out;
}

/** "#6c7cff" / "6c7cff" / "#abc" -> integer; falls back to the default accent. */
export function hexToInt(hex: string | undefined, fallback: number = DEFAULT_ACCENT): number {
  if (!hex) return fallback;
  let h = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : fallback;
}

/** Hash of the image urls only (name/colour changes do not require re-uploading the images). */
export function imageHash(b: Branding): string {
  return createHash("sha256")
    .update(JSON.stringify([b.logoUrl ?? null, b.bannerUrl ?? null]))
    .digest("hex");
}

/** Apply the accent colour and (for DMs) the brand name footer. */
export function brandEmbed(embed: EmbedData, b: Branding, opts: { footer: boolean }): EmbedData {
  const out: EmbedData = { ...embed, color: hexToInt(b.accentColor) };
  if (opts.footer && b.name) {
    out.footer = { text: embed.footer ? `${embed.footer.text} · ${b.name}` : b.name };
    // The workspace logo doubles as the footer icon so DMs match the bot's avatar.
    if (b.logoUrl && /^https?:\/\//i.test(b.logoUrl)) out.footer.icon_url = b.logoUrl;
  }
  return out;
}
