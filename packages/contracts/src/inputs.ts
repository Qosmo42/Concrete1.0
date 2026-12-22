import { z } from "zod";
import { HexColor, ItemStatus, ProjectKey } from "./domain.js";

const hasAnyField = (value: Record<string, unknown>) =>
  Object.values(value).some((field) => field !== undefined);

export const CreateProjectInput = z.object({
  name: z.string().trim().min(1).max(120),
  /** Derived from the name when omitted. */
  key: ProjectKey.optional(),
  description: z.string().max(2000).default(""),
  goal: z.string().max(200).default(""),
  /** Picked from a palette when omitted. */
  color: HexColor.optional(),
});
export type CreateProjectInput = z.input<typeof CreateProjectInput>;

export const UpdateProjectInput = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().max(2000).optional(),
    goal: z.string().max(200).optional(),
    color: HexColor.optional(),
    archived: z.boolean().optional(),
  })
  .refine(hasAnyField, "Provide at least one field to change");
export type UpdateProjectInput = z.input<typeof UpdateProjectInput>;

export const CreateItemInput = z.object({
  projectId: z.string().min(1),
  parentId: z.string().min(1).nullable().default(null),
  title: z.string().trim().min(1).max(500),
  status: ItemStatus.default("none"),
  notes: z.string().max(20_000).default(""),
  /** Insert right after this sibling. `null` puts it first; omitted appends it last. */
  afterId: z.string().min(1).nullable().optional(),
});
export type CreateItemInput = z.input<typeof CreateItemInput>;

export const UpdateItemInput = z
  .object({
    title: z.string().trim().min(1).max(500).optional(),
    status: ItemStatus.optional(),
    notes: z.string().max(20_000).optional(),
  })
  .refine(hasAnyField, "Provide at least one field to change");
export type UpdateItemInput = z.input<typeof UpdateItemInput>;

export const MoveItemInput = z.object({
  /** New parent. `null` moves the item to the top level of its project. */
  parentId: z.string().min(1).nullable(),
  /** Place right after this sibling. `null` puts it first; omitted appends it last. */
  afterId: z.string().min(1).nullable().optional(),
});
export type MoveItemInput = z.input<typeof MoveItemInput>;

export const ImportOutlineInput = z.object({
  projectId: z.string().min(1),
  parentId: z.string().min(1).nullable().default(null),
  /**
   * An indented Markdown list. Two spaces (or one tab) per level. An optional status
   * marker may follow the bullet: `[ ]` todo, `[~]` in progress, `[x]` done.
   */
  outline: z.string().min(1).max(50_000),
});
export type ImportOutlineInput = z.input<typeof ImportOutlineInput>;

export const ListEventsQuery = z.object({
  projectId: z.string().min(1).optional(),
  itemId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Return events with an id lower than this (for paging back). */
  beforeId: z.coerce.number().int().positive().optional(),
});
export type ListEventsQuery = z.input<typeof ListEventsQuery>;
