/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

export const PERMISSIONS = [
  "tickets.read",
  "tickets.reply",
  "tickets.note",
  "tickets.claim",
  "tickets.close",
  "tickets.assign",
  "tickets.delete",
  "customers.read",
  "staff.read",
  "staff.manage",
  "roles.manage",
  "settings.manage",
  "integrations.manage",
  "analytics.read",
  "audit.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const DEFAULT_ROLES = ["OWNER", "ADMIN", "STAFF", "VIEWER"] as const;
export type DefaultRole = (typeof DEFAULT_ROLES)[number];

const VIEWER: Permission[] = ["tickets.read", "customers.read", "staff.read", "analytics.read"];
const STAFF: Permission[] = [
  ...VIEWER,
  "tickets.reply",
  "tickets.note",
  "tickets.claim",
  "tickets.close",
];
/** Owner is a superset of Admin; both are enumerated explicitly so the matrix is auditable. */
export const DEFAULT_ROLE_PERMISSIONS: Record<DefaultRole, readonly Permission[]> = {
  OWNER: PERMISSIONS,
  ADMIN: PERMISSIONS.filter((p) => p !== "tickets.delete"),
  STAFF,
  VIEWER,
};

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

export function hasPermission(granted: Iterable<string>, required: Permission): boolean {
  for (const p of granted) if (p === required) return true;
  return false;
}

export function hasAllPermissions(
  granted: Iterable<string>,
  required: readonly Permission[],
): boolean {
  const set = new Set(granted);
  return required.every((p) => set.has(p));
}
