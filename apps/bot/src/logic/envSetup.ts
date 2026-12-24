/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

/** Pure parsing for the optional Discord channel/role settings in .env. */
export const SYSTEM_ROLE_KEYS = ["OWNER", "ADMIN", "STAFF", "VIEWER"] as const;
export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number];

export interface RoleMapEntry {
  discordRoleId: string;
  key: SystemRoleKey;
}

/** "123456789012345678:ADMIN, 234567890123456789:STAFF" -> entries. Invalid pairs are skipped. */
export function parseRoleMapEnv(raw: string | undefined): RoleMapEntry[] {
  if (!raw) return [];
  const out: RoleMapEntry[] = [];
  for (const part of raw.split(",")) {
    const [id, key] = part.split(":").map((s) => s.trim());
    const upper = key?.toUpperCase();
    if (id && /^\d{5,25}$/.test(id) && SYSTEM_ROLE_KEYS.includes(upper as SystemRoleKey))
      out.push({ discordRoleId: id, key: upper as SystemRoleKey });
  }
  return out;
}

/** A Discord snowflake id, or undefined when empty/invalid. */
export function parseSnowflake(raw: string | undefined): string | undefined {
  const v = raw?.trim();
  return v && /^\d{5,25}$/.test(v) ? v : undefined;
}
