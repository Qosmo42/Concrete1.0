import { ItemStatus } from "@agent-board/contracts";
import { z } from "zod";

/**
 * What each history event stores so it can be undone. Internal to the server;
 * clients only see the human-readable summary.
 */
const ItemFields = z.object({ title: z.string(), status: ItemStatus, notes: z.string() }).partial();
export type ItemFields = z.infer<typeof ItemFields>;

const ProjectFields = z
  .object({
    name: z.string(),
    description: z.string(),
    goal: z.string(),
    color: z.string(),
    archivedAt: z.string().nullable(),
  })
  .partial();
export type ProjectFields = z.infer<typeof ProjectFields>;

const Placement = z.object({ parentId: z.string().nullable(), position: z.number() });
export type Placement = z.infer<typeof Placement>;

export const EventPayload = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project.created") }),
  z.object({ kind: z.literal("project.updated"), before: ProjectFields, after: ProjectFields }),
  z.object({ kind: z.literal("item.created") }),
  z.object({ kind: z.literal("item.updated"), before: ItemFields, after: ItemFields }),
  z.object({ kind: z.literal("item.moved"), before: Placement, after: Placement }),
  z.object({ kind: z.literal("item.deleted"), ids: z.array(z.string()) }),
  z.object({
    kind: z.literal("event.undone"),
    eventId: z.number().int(),
    deletedIds: z.array(z.string()).optional(),
  }),
]);
export type EventPayload = z.infer<typeof EventPayload>;

export const UNDOABLE_KINDS: ReadonlySet<EventPayload["kind"]> = new Set([
  "project.updated",
  "item.created",
  "item.updated",
  "item.moved",
  "item.deleted",
]);
