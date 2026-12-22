import { z } from "zod";

/** Every item has exactly one status. "none" items live only in the outline, not on the board. */
export const ITEM_STATUSES = ["none", "todo", "in_progress", "done"] as const;
export const ItemStatus = z.enum(ITEM_STATUSES);
export type ItemStatus = z.infer<typeof ItemStatus>;

/** Statuses that get a board column, in display order. */
export const BOARD_STATUSES = [
  "todo",
  "in_progress",
  "done",
] as const satisfies readonly ItemStatus[];
export type BoardStatus = (typeof BOARD_STATUSES)[number];

export const STATUS_LABELS: Readonly<Record<ItemStatus, string>> = {
  none: "No status",
  todo: "Todo",
  in_progress: "In progress",
  done: "Done",
};

export const isBoardStatus = (status: ItemStatus): status is BoardStatus => status !== "none";

/** Who made a change. Agents and humans are first-class and shown differently in the UI. */
export const ActorKind = z.enum(["human", "agent"]);
export type ActorKind = z.infer<typeof ActorKind>;

export const Actor = z.object({
  kind: ActorKind,
  name: z.string().trim().min(1).max(80),
});
export type Actor = z.infer<typeof Actor>;

/** Short, human-friendly project prefix used in item ids such as `WEB-12`. */
export const ProjectKey = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{1,5}$/, "Use 2-6 uppercase letters or digits, starting with a letter");
export type ProjectKey = z.infer<typeof ProjectKey>;

export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #38bdf8");

export const Project = z.object({
  id: z.string(),
  key: ProjectKey,
  name: z.string(),
  description: z.string(),
  goal: z.string(),
  color: HexColor,
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});
export type Project = z.infer<typeof Project>;

export const Item = z.object({
  id: z.string(),
  projectId: z.string(),
  parentId: z.string().nullable(),
  /** Stable, readable reference such as `WEB-12`. Agents can use it instead of `id`. */
  shortId: z.string(),
  title: z.string(),
  status: ItemStatus,
  notes: z.string(),
  /** Order among siblings. Lower comes first. */
  position: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  createdBy: Actor,
  updatedBy: Actor,
});
export type Item = z.infer<typeof Item>;

export const EVENT_TYPES = [
  "project.created",
  "project.updated",
  "item.created",
  "item.updated",
  "item.moved",
  "item.deleted",
  "event.undone",
] as const;
export const EventType = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof EventType>;

/** One entry in the history log. Every change to the board produces exactly one event. */
export const BoardEvent = z.object({
  id: z.number().int(),
  at: z.string(),
  actor: Actor,
  type: EventType,
  projectId: z.string(),
  itemId: z.string().nullable(),
  summary: z.string(),
  undoneByEventId: z.number().int().nullable(),
  undoable: z.boolean(),
});
export type BoardEvent = z.infer<typeof BoardEvent>;

/** Everything a client needs to render the board, in one payload. */
export const BoardSnapshot = z.object({
  projects: z.array(Project),
  items: z.array(Item),
});
export type BoardSnapshot = z.infer<typeof BoardSnapshot>;
