/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

/** Helpers for the permission checkbox matrix (roles) and API-key scope pickers. */

export interface PermissionGroup {
  /** The prefix before the dot, e.g. "tickets". */
  group: string;
  permissions: string[];
}

/** Group "tickets.read"-style permissions by their prefix, keeping first-seen order. */
export function groupPermissions(permissions: readonly string[]): PermissionGroup[] {
  const groups = new Map<string, string[]>();
  for (const p of permissions) {
    const group = p.includes(".") ? p.slice(0, p.indexOf(".")) : p;
    const list = groups.get(group);
    if (list) list.push(p);
    else groups.set(group, [p]);
  }
  return [...groups].map(([group, list]) => ({ group, permissions: list }));
}

/** "tickets.read" -> "Read"; "tickets.delete" -> "Delete". */
export function permissionLabel(permission: string): string {
  const action = permission.includes(".")
    ? permission.slice(permission.indexOf(".") + 1)
    : permission;
  return action.charAt(0).toUpperCase() + action.slice(1).replace(/[._]/g, " ");
}

/** You can only grant what you hold yourself (no privilege escalation). */
export function isSelectable(permission: string, held: readonly string[]): boolean {
  return held.includes(permission);
}

/** Add or remove a permission, preserving the order of `all` and dropping unknowns. */
export function togglePermission(
  selected: readonly string[],
  permission: string,
  on: boolean,
  all: readonly string[],
): string[] {
  const set = new Set(selected);
  if (on) set.add(permission);
  else set.delete(permission);
  return all.filter((p) => set.has(p));
}

/** Permissions of a role the current user holds none of the rights to change (kept as-is on save). */
export function lockedPermissions(selected: readonly string[], held: readonly string[]): string[] {
  return selected.filter((p) => !held.includes(p));
}

/** Can the user assign this role (they must hold every permission in it)? */
export function canAssignRole(
  rolePermissions: readonly string[],
  held: readonly string[],
): boolean {
  return rolePermissions.every((p) => held.includes(p));
}
