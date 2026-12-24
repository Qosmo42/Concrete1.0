/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { CategoryFormField } from "../../api/types";

/** Discord modals allow at most five inputs, so a ticket form is capped there too. */
export const MAX_FORM_FIELDS = 5;

export const slugKey = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);

/** Returns a problem with the form fields, or null. Keys must be unique and match the API's pattern. */
export function formFieldsProblem(fields: readonly CategoryFormField[]): string | null {
  const keys = new Set<string>();
  for (const f of fields) {
    if (!f.label.trim()) return "Every question needs a label.";
    if (!/^[a-z0-9_]{1,30}$/.test(f.key))
      return `"${f.label}" needs letters or numbers in its label.`;
    if (keys.has(f.key)) return "Two questions would share the same key. Reword one of them.";
    keys.add(f.key);
  }
  return null;
}

export function passwordProblem(next: string, confirm: string): string | null {
  if (next.length < 10) return "Use at least 10 characters.";
  if (next.length > 200) return "That password is too long.";
  if (next !== confirm) return "The passwords do not match.";
  return null;
}

/** Returns a problem with the URL, or null. The server also blocks private addresses. */
export function webhookUrlProblem(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:"
      ? null
      : "The URL must start with https:// or http://.";
  } catch {
    return "Enter a full URL, like https://example.com/hooks/modmail.";
  }
}

export interface MappingRow {
  discordRoleId: string;
  roleId: string;
}

export const toRows = (m: Record<string, string>): MappingRow[] =>
  Object.entries(m).map(([discordRoleId, roleId]) => ({ discordRoleId, roleId }));

/** Rows with an id and a role become the mapping; blank rows are dropped. Returns an error for bad ids. */
export function rowsToMapping(rows: readonly MappingRow[]): {
  mapping: Record<string, string>;
  error: string | null;
} {
  const mapping: Record<string, string> = {};
  for (const r of rows) {
    const id = r.discordRoleId.trim();
    if (!id && !r.roleId) continue;
    if (!/^\d{5,25}$/.test(id))
      return { mapping, error: `"${id || "(empty)"}" is not a Discord role ID (a number).` };
    if (!r.roleId) return { mapping, error: `Choose an OpenModmail role for ${id}.` };
    mapping[id] = r.roleId;
  }
  return { mapping, error: null };
}
