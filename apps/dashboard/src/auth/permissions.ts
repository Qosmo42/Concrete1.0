/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { hasPermission, type Permission } from "@openmodmail/permissions";

export type { Permission };

/** True if `granted` contains the required permission (or, for an array, at least one of them). */
export function allows(
  granted: readonly string[],
  required: Permission | readonly Permission[] | undefined,
): boolean {
  if (required === undefined) return true;
  const list: readonly Permission[] = typeof required === "string" ? [required] : required;
  if (list.length === 0) return true;
  return list.some((p) => hasPermission(granted, p));
}
