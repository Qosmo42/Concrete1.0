/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { truncate } from "./limits";

export const SELECT_LABEL_MAX = 100;
export const SELECT_DESCRIPTION_MAX = 100;
export const SELECT_MAX_OPTIONS = 25;
export const MODAL_LABEL_MAX = 45;
export const MODAL_PLACEHOLDER_MAX = 100;
export const MODAL_MAX_FIELDS = 5;
export const MODAL_TITLE_MAX = 45;
export const MODAL_VALUE_MAX = 1000;
export const SUBJECT_MAX = 100;
export const CUSTOM_ID_MAX = 100;

export interface FormField {
  key: string;
  label: string;
  required: boolean;
}

export interface CategoryLike {
  id: string;
  name: string;
  description?: string | null;
}

/** Parse Category.formFields defensively; at most 5 fields (Discord modal limit). */
export function parseFormFields(raw: unknown): FormField[] {
  if (!Array.isArray(raw)) return [];
  const out: FormField[] = [];
  for (const item of raw) {
    if (out.length >= MODAL_MAX_FIELDS) break;
    if (item === null || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const key = typeof r.key === "string" ? r.key.trim() : "";
    const label = typeof r.label === "string" ? r.label.trim() : "";
    if (!key && !label) continue;
    out.push({ key: key || label, label: label || key, required: r.required === true });
  }
  return out;
}

export interface SelectOption {
  label: string;
  value: string;
  description?: string;
}

export function buildSelectOptions(categories: readonly CategoryLike[]): SelectOption[] {
  return categories.slice(0, SELECT_MAX_OPTIONS).map((c) => {
    const opt: SelectOption = {
      label: truncate(c.name || "Category", SELECT_LABEL_MAX),
      value: c.id,
    };
    const d = c.description?.trim();
    if (d) opt.description = truncate(d, SELECT_DESCRIPTION_MAX);
    return opt;
  });
}

export interface ModalInput {
  customId: string;
  label: string;
  placeholder?: string;
  required: boolean;
  paragraph: boolean;
}

/** Text inputs are addressed by index (`f0`..`f4`) so keys never hit the 100-char custom id limit. */
export const fieldCustomId = (index: number): string => `f${index}`;

export function buildModalInputs(fields: readonly FormField[]): ModalInput[] {
  return fields.slice(0, MODAL_MAX_FIELDS).map((f, i) => ({
    customId: fieldCustomId(i),
    label: truncate(f.label, MODAL_LABEL_MAX),
    placeholder: truncate(f.label, MODAL_PLACEHOLDER_MAX),
    required: f.required,
    paragraph: true,
  }));
}

export const modalTitle = (categoryName: string): string =>
  truncate(categoryName || "Support request", MODAL_TITLE_MAX);

/** Collect answers keyed by field key; blank optional answers are dropped. */
export function collectAnswers(
  fields: readonly FormField[],
  read: (customId: string) => string | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  fields.slice(0, MODAL_MAX_FIELDS).forEach((f, i) => {
    const v = (read(fieldCustomId(i)) ?? "").trim();
    if (v) out[f.key] = truncate(v, MODAL_VALUE_MAX);
  });
  return out;
}

/** "<category> – <first line of message>", capped at 100 chars. */
export function buildSubject(categoryName: string, content: string): string {
  const first = (content.split(/\r?\n/).find((l) => l.trim()) ?? "").trim();
  return truncate(first ? `${categoryName} – ${first}` : categoryName, SUBJECT_MAX);
}

export type ComponentKind = "cat" | "form";
const PREFIX = "omm";

/** custom id: `omm:<kind>:<userId>[:<categoryId>]`; returns null if it would exceed Discord's limit. */
export function encodeCustomId(
  kind: ComponentKind,
  userId: string,
  categoryId?: string,
): string | null {
  const id = [PREFIX, kind, userId, ...(categoryId ? [categoryId] : [])].join(":");
  return id.length <= CUSTOM_ID_MAX ? id : null;
}

export function decodeCustomId(
  id: string,
): { kind: ComponentKind; userId: string; categoryId?: string } | null {
  const parts = id.split(":");
  if (parts[0] !== PREFIX || parts.length < 3 || parts.length > 4) return null;
  const [, kind, userId, categoryId] = parts;
  if ((kind !== "cat" && kind !== "form") || !userId) return null;
  return { kind, userId, ...(categoryId ? { categoryId } : {}) };
}

export const formAnswerFields = (
  fields: readonly FormField[],
  answers: Record<string, string>,
): { name: string; value: string }[] =>
  fields
    .filter((f) => answers[f.key])
    .map((f) => ({ name: truncate(f.label, 256), value: truncate(answers[f.key] ?? "", 1024) }));
