import type { DatabaseSync } from "node:sqlite";
import {
  Actor,
  type BoardEvent,
  type BoardSnapshot,
  CreateItemInput,
  CreateProjectInput,
  EventType,
  ImportOutlineInput,
  type Item,
  ItemStatus,
  ListEventsQuery,
  MoveItemInput,
  type OutlineNode,
  type Project,
  ProjectKey,
  STATUS_LABELS,
  UpdateItemInput,
  UpdateProjectInput,
  parseOutline,
} from "@agent-board/contracts";
import { z } from "zod";
import {
  type Row,
  readNullableNumber,
  readNullableString,
  readNumber,
  readString,
  transaction,
} from "../db/database.js";
import { ConflictError, InvalidInputError, NotFoundError } from "./errors.js";
import { PROJECT_COLORS, deriveProjectKey, newId, parseShortId } from "./ids.js";
import {
  EventPayload,
  type ItemFields,
  type Placement,
  type ProjectFields,
  UNDOABLE_KINDS,
} from "./payloads.js";
import { parseInput } from "./validation.js";

export type ChangeListener = (event: BoardEvent) => void;

export interface ListItemsFilter {
  projectId?: string;
  statuses?: readonly ItemStatus[];
}

const ITEM_SELECT = `SELECT i.*, p.key AS project_key FROM items i JOIN projects p ON p.id = i.project_id`;
const POSITION_EPSILON = 1e-6;

const quote = (item: Pick<Item, "shortId" | "title">) => `${item.shortId} "${item.title}"`;

/**
 * The single place that reads and changes board data. HTTP routes and MCP tools are thin
 * adapters over this class, so every change is validated, attributed and logged the same way.
 */
export class BoardService {
  private readonly listeners = new Set<ChangeListener>();
  private pending: BoardEvent[] = [];

  constructor(
    private readonly db: DatabaseSync,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Subscribes to committed changes. Returns an unsubscribe function. */
  onChange(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ---------------------------------------------------------------- reads

  snapshot(): BoardSnapshot {
    return { projects: this.listProjects({ includeArchived: true }), items: this.listItems() };
  }

  listProjects(options: { includeArchived?: boolean } = {}): Project[] {
    const where = options.includeArchived ? "" : "WHERE archived_at IS NULL";
    return this.db
      .prepare(`SELECT * FROM projects ${where} ORDER BY created_at`)
      .all()
      .map(toProject);
  }

  /** Finds a project by id or key (case-insensitive key). */
  getProject(ref: string): Project {
    const row =
      this.db.prepare("SELECT * FROM projects WHERE id = ?").get(ref) ??
      this.db.prepare("SELECT * FROM projects WHERE key = ?").get(ref.trim().toUpperCase());
    if (!row) throw new NotFoundError(`No project "${ref}"`);
    return toProject(row);
  }

  /** Live items, ordered by project, then depth-first in outline order. */
  listItems(filter: ListItemsFilter = {}): Item[] {
    const project = filter.projectId ? this.getProject(filter.projectId) : undefined;
    const rows = project
      ? this.db
          .prepare(`${ITEM_SELECT} WHERE i.deleted_at IS NULL AND i.project_id = ?`)
          .all(project.id)
      : this.db.prepare(`${ITEM_SELECT} WHERE i.deleted_at IS NULL`).all();
    const ordered = outlineOrder(rows.map(toItem));
    const statuses = filter.statuses;
    return statuses ? ordered.filter((item) => statuses.includes(item.status)) : ordered;
  }

  /** Finds a live item by id or short id such as `WEB-12`. */
  getItem(ref: string): Item {
    const item = this.findItem(ref);
    if (!item) throw new NotFoundError(`No item "${ref}"`);
    return item;
  }

  listEvents(query: ListEventsQuery = {}): BoardEvent[] {
    const { projectId, itemId, limit, beforeId } = parseInput(ListEventsQuery, query);
    const clauses: string[] = [];
    const params: Record<string, string | number> = { limit };
    if (projectId) {
      clauses.push("project_id = $projectId");
      params.projectId = this.getProject(projectId).id;
    }
    if (itemId) {
      clauses.push("item_id = $itemId");
      params.itemId = this.resolveItemId(itemId);
    }
    if (beforeId) {
      clauses.push("id < $beforeId");
      params.beforeId = beforeId;
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    return this.db
      .prepare(`SELECT * FROM events ${where} ORDER BY id DESC LIMIT $limit`)
      .all(params)
      .map(toEvent);
  }

  // -------------------------------------------------------------- projects

  createProject(input: CreateProjectInput, actor: Actor): Project {
    const data = parseInput(CreateProjectInput, input);
    return this.write(() => {
      const key = data.key ?? this.uniqueKey(deriveProjectKey(data.name));
      if (this.db.prepare("SELECT 1 FROM projects WHERE key = ?").get(key)) {
        throw new ConflictError(`Project key ${key} is already used`);
      }
      const count = readNumber(
        this.db.prepare("SELECT COUNT(*) AS n FROM projects").get() ?? {},
        "n",
      );
      const now = this.now();
      const id = newId("prj");
      this.db
        .prepare(
          `INSERT INTO projects (id, key, name, description, goal, color, created_at, updated_at)
           VALUES ($id, $key, $name, $description, $goal, $color, $now, $now)`,
        )
        .run({
          id,
          key,
          name: data.name,
          description: data.description,
          goal: data.goal,
          color: data.color ?? PROJECT_COLORS[count % PROJECT_COLORS.length] ?? "#38bdf8",
          now,
        });
      this.record(actor, id, null, `Created project ${key} "${data.name}"`, {
        kind: "project.created",
      });
      return this.getProject(id);
    });
  }

  updateProject(ref: string, input: UpdateProjectInput, actor: Actor): Project {
    const data = parseInput(UpdateProjectInput, input);
    return this.write(() => {
      const project = this.getProject(ref);
      const next: ProjectFields = {
        name: data.name,
        description: data.description,
        goal: data.goal,
        color: data.color,
        archivedAt: data.archived === undefined ? undefined : data.archived ? this.now() : null,
      };
      const { before, after } = diffFields(project, next);
      if (Object.keys(after).length === 0) return project;
      this.applyProjectFields(project.id, after);
      const label =
        after.archivedAt !== undefined ? (after.archivedAt ? "Archived" : "Restored") : "Updated";
      this.record(actor, project.id, null, `${label} project ${project.key} "${project.name}"`, {
        kind: "project.updated",
        before,
        after,
      });
      return this.getProject(project.id);
    });
  }

  // ----------------------------------------------------------------- items

  createItem(input: CreateItemInput, actor: Actor): Item {
    const data = parseInput(CreateItemInput, input);
    return this.write(() => this.insertItem(data, actor));
  }

  updateItem(ref: string, input: UpdateItemInput, actor: Actor): Item {
    const data = parseInput(UpdateItemInput, input);
    return this.write(() => {
      const item = this.getItem(ref);
      const { before, after } = diffFields(item, data);
      if (Object.keys(after).length === 0) return item;
      this.applyItemFields(item.id, after, actor);
      this.record(actor, item.projectId, item.id, describeUpdate(item, after), {
        kind: "item.updated",
        before,
        after,
      });
      return this.getItem(item.id);
    });
  }

  moveItem(ref: string, input: MoveItemInput, actor: Actor): Item {
    const data = parseInput(MoveItemInput, input);
    return this.write(() => {
      const item = this.getItem(ref);
      const parent = data.parentId === null ? null : this.getItem(data.parentId);
      if (parent && parent.projectId !== item.projectId) {
        throw new InvalidInputError("Items can only move within their own project");
      }
      if (parent && this.subtreeIds(item.id).includes(parent.id)) {
        throw new InvalidInputError("An item cannot move inside itself");
      }
      const afterId =
        data.afterId === undefined || data.afterId === null
          ? data.afterId
          : this.resolveItemId(data.afterId);
      if (afterId === item.id) return item;
      const parentId = parent?.id ?? null;
      const position = this.positionFor(item.projectId, parentId, afterId, item.id);
      const before: Placement = { parentId: item.parentId, position: item.position };
      const after: Placement = { parentId, position };
      this.applyPlacement(item.id, after, actor);
      const where = parent ? `under ${quote(parent)}` : "to the top level";
      const summary =
        parentId === item.parentId ? `Reordered ${quote(item)}` : `Moved ${quote(item)} ${where}`;
      this.record(actor, item.projectId, item.id, summary, { kind: "item.moved", before, after });
      return this.getItem(item.id);
    });
  }

  /** Soft-deletes an item and everything under it. Undo restores them all. */
  deleteItem(ref: string, actor: Actor): { deletedIds: string[] } {
    return this.write(() => {
      const item = this.getItem(ref);
      const ids = this.subtreeIds(item.id);
      const extra = ids.length > 1 ? ` and ${ids.length - 1} sub-item(s)` : "";
      const event = this.record(actor, item.projectId, item.id, `Deleted ${quote(item)}${extra}`, {
        kind: "item.deleted",
        ids,
      });
      this.softDelete(ids, event.id);
      return { deletedIds: ids };
    });
  }

  /** Adds a whole indented Markdown list at once. Returns the created items in order. */
  importOutline(input: ImportOutlineInput, actor: Actor): Item[] {
    const data = parseInput(ImportOutlineInput, input);
    const tree = parseOutline(data.outline);
    if (tree.length === 0) throw new InvalidInputError("The outline has no list items");
    return this.write(() => {
      const created: Item[] = [];
      const add = (nodes: readonly OutlineNode[], parentId: string | null) => {
        for (const node of nodes) {
          const item = this.insertItem(
            {
              projectId: data.projectId,
              parentId,
              title: node.title,
              status: node.status,
              notes: "",
              afterId: undefined,
            },
            actor,
          );
          created.push(item);
          add(node.children, item.id);
        }
      };
      add(tree, data.parentId);
      return created;
    });
  }

  // ------------------------------------------------------------------ undo

  /** Reverts one earlier change. Refuses if the data changed since, so nothing is lost silently. */
  undo(eventId: number, actor: Actor): BoardEvent {
    return this.write(() => {
      const row = this.db.prepare("SELECT * FROM events WHERE id = ?").get(eventId);
      if (!row) throw new NotFoundError(`No event #${eventId}`);
      const original = toEvent(row);
      if (original.undoneByEventId !== null) {
        throw new ConflictError(`Event #${eventId} was already undone`);
      }
      const payload = readPayload(row);
      if (!UNDOABLE_KINDS.has(payload.kind)) {
        throw new InvalidInputError(`"${original.type}" events cannot be undone`);
      }

      let deletedIds: string[] | undefined;
      switch (payload.kind) {
        case "item.created": {
          const item = this.requireRawItem(original.itemId);
          if (item.deletedAt) throw new ConflictError(`${item.shortId} was already deleted`);
          deletedIds = this.subtreeIds(item.id);
          break;
        }
        case "item.updated": {
          const item = this.requireLiveItem(original.itemId);
          assertUnchanged(item, payload.after, item.shortId);
          this.applyItemFields(item.id, payload.before, actor);
          break;
        }
        case "item.moved": {
          const item = this.requireLiveItem(original.itemId);
          if (item.parentId !== payload.after.parentId) {
            throw new ConflictError(`${item.shortId} was moved again since; undo that first`);
          }
          if (payload.before.parentId !== null) this.requireLiveItem(payload.before.parentId);
          this.applyPlacement(item.id, payload.before, actor);
          break;
        }
        case "item.deleted": {
          const root = this.requireRawItem(original.itemId);
          if (root.parentId !== null) this.requireLiveItem(root.parentId);
          this.db
            .prepare(
              "UPDATE items SET deleted_at = NULL, deleted_by_event = NULL WHERE deleted_by_event = ?",
            )
            .run(original.id);
          break;
        }
        case "project.updated": {
          const project = this.getProject(original.projectId);
          assertUnchanged(project, payload.after, project.key);
          this.applyProjectFields(project.id, payload.before);
          break;
        }
        default:
          throw new InvalidInputError(`"${original.type}" events cannot be undone`);
      }

      const undoEvent = this.record(
        actor,
        original.projectId,
        original.itemId,
        `Undid: ${original.summary}`,
        { kind: "event.undone", eventId: original.id, deletedIds },
      );
      if (deletedIds) this.softDelete(deletedIds, undoEvent.id);
      this.db
        .prepare("UPDATE events SET undone_by = ? WHERE id = ?")
        .run(undoEvent.id, original.id);
      return undoEvent;
    });
  }

  // --------------------------------------------------------------- helpers

  private now(): string {
    return this.clock().toISOString();
  }

  /** Runs a change in a transaction and notifies listeners only after it commits. */
  private write<T>(fn: () => T): T {
    this.pending = [];
    try {
      const result = transaction(this.db, fn);
      const committed = this.pending;
      for (const event of committed) for (const listener of this.listeners) listener(event);
      return result;
    } finally {
      this.pending = [];
    }
  }

  private record(
    actor: Actor,
    projectId: string,
    itemId: string | null,
    summary: string,
    payload: EventPayload,
  ): BoardEvent {
    const validActor = parseInput(Actor, actor);
    const result = this.db
      .prepare(
        `INSERT INTO events (at, actor, type, project_id, item_id, summary, payload)
         VALUES ($at, $actor, $type, $projectId, $itemId, $summary, $payload)`,
      )
      .run({
        at: this.now(),
        actor: JSON.stringify(validActor),
        type: payload.kind,
        projectId,
        itemId,
        summary,
        payload: JSON.stringify(payload),
      });
    const row = this.db.prepare("SELECT * FROM events WHERE id = ?").get(result.lastInsertRowid);
    if (!row) throw new Error("Event was not stored");
    const event = toEvent(row);
    this.pending.push(event);
    return event;
  }

  private insertItem(data: z.output<typeof CreateItemInput>, actor: Actor): Item {
    const project = this.getProject(data.projectId);
    if (project.archivedAt) throw new InvalidInputError(`Project ${project.key} is archived`);
    const parent = data.parentId === null ? null : this.getItem(data.parentId);
    if (parent && parent.projectId !== project.id) {
      throw new InvalidInputError("The parent item belongs to a different project");
    }
    const parentId = parent?.id ?? null;
    const afterId =
      data.afterId === undefined || data.afterId === null
        ? data.afterId
        : this.resolveItemId(data.afterId);
    const position = this.positionFor(project.id, parentId, afterId);
    const seqRow = this.db.prepare("SELECT next_seq FROM projects WHERE id = ?").get(project.id);
    const seq = readNumber(seqRow ?? {}, "next_seq");
    this.db.prepare("UPDATE projects SET next_seq = next_seq + 1 WHERE id = ?").run(project.id);
    const id = newId("itm");
    const now = this.now();
    const actorJson = JSON.stringify(parseInput(Actor, actor));
    this.db
      .prepare(
        `INSERT INTO items (id, project_id, parent_id, seq, title, status, notes, position,
                            created_at, updated_at, created_by, updated_by)
         VALUES ($id, $projectId, $parentId, $seq, $title, $status, $notes, $position,
                 $now, $now, $actor, $actor)`,
      )
      .run({
        id,
        projectId: project.id,
        parentId,
        seq,
        title: data.title,
        status: data.status,
        notes: data.notes,
        position,
        now,
        actor: actorJson,
      });
    const item = this.getItem(id);
    const where = parent ? ` under ${quote(parent)}` : "";
    const status = item.status === "none" ? "" : ` as ${STATUS_LABELS[item.status]}`;
    this.record(actor, project.id, id, `Added ${quote(item)}${where}${status}`, {
      kind: "item.created",
    });
    return item;
  }

  private applyItemFields(id: string, fields: ItemFields, actor: Actor): void {
    const sets: string[] = ["updated_at = $now", "updated_by = $actor"];
    const params: Record<string, string> = {
      id,
      now: this.now(),
      actor: JSON.stringify(parseInput(Actor, actor)),
    };
    for (const key of ["title", "status", "notes"] as const) {
      const value = fields[key];
      if (value === undefined) continue;
      sets.push(`${key} = $${key}`);
      params[key] = value;
    }
    this.db.prepare(`UPDATE items SET ${sets.join(", ")} WHERE id = $id`).run(params);
  }

  private applyProjectFields(id: string, fields: ProjectFields): void {
    const columns = {
      name: "name",
      description: "description",
      goal: "goal",
      color: "color",
      archivedAt: "archived_at",
    } as const;
    const sets: string[] = ["updated_at = $now"];
    const params: Record<string, string | null> = { id, now: this.now() };
    for (const [field, column] of Object.entries(columns) as [keyof ProjectFields, string][]) {
      const value = fields[field];
      if (value === undefined) continue;
      sets.push(`${column} = $${field}`);
      params[field] = value;
    }
    this.db.prepare(`UPDATE projects SET ${sets.join(", ")} WHERE id = $id`).run(params);
  }

  private applyPlacement(id: string, placement: Placement, actor: Actor): void {
    this.db
      .prepare(
        `UPDATE items SET parent_id = $parentId, position = $position, updated_at = $now,
                          updated_by = $actor WHERE id = $id`,
      )
      .run({
        id,
        parentId: placement.parentId,
        position: placement.position,
        now: this.now(),
        actor: JSON.stringify(parseInput(Actor, actor)),
      });
  }

  private softDelete(ids: readonly string[], eventId: number): void {
    const statement = this.db.prepare(
      "UPDATE items SET deleted_at = $now, deleted_by_event = $eventId WHERE id = $id",
    );
    const now = this.now();
    for (const id of ids) statement.run({ id, now, eventId });
  }

  /** The item and all its live descendants. */
  private subtreeIds(id: string): string[] {
    return this.db
      .prepare(
        `WITH RECURSIVE sub(id) AS (
           SELECT id FROM items WHERE id = ?
           UNION ALL
           SELECT i.id FROM items i JOIN sub ON i.parent_id = sub.id WHERE i.deleted_at IS NULL
         ) SELECT id FROM sub`,
      )
      .all(id)
      .map((row) => readString(row, "id"));
  }

  /** Picks a position among siblings. `afterId` undefined = last, null = first. */
  private positionFor(
    projectId: string,
    parentId: string | null,
    afterId: string | null | undefined,
    excludeId?: string,
  ): number {
    const siblings = this.siblingPositions(projectId, parentId).filter((s) => s.id !== excludeId);
    if (afterId === undefined) return (siblings.at(-1)?.position ?? 0) + 1;
    if (afterId === null) return (siblings[0]?.position ?? 2) - 1;
    const index = siblings.findIndex((s) => s.id === afterId);
    const anchor = siblings[index];
    if (!anchor) throw new InvalidInputError("`afterId` must be a sibling in the target parent");
    const next = siblings[index + 1];
    if (!next) return anchor.position + 1;
    if (next.position - anchor.position > POSITION_EPSILON) {
      return (anchor.position + next.position) / 2;
    }
    this.renumberSiblings(projectId, parentId);
    return this.positionFor(projectId, parentId, afterId, excludeId);
  }

  private siblingPositions(projectId: string, parentId: string | null) {
    return this.db
      .prepare(
        `SELECT id, position FROM items
         WHERE project_id = ? AND parent_id IS ? AND deleted_at IS NULL ORDER BY position`,
      )
      .all(projectId, parentId)
      .map((row) => ({ id: readString(row, "id"), position: readNumber(row, "position") }));
  }

  private renumberSiblings(projectId: string, parentId: string | null): void {
    const statement = this.db.prepare("UPDATE items SET position = ? WHERE id = ?");
    this.siblingPositions(projectId, parentId).forEach((sibling, index) =>
      statement.run(index + 1, sibling.id),
    );
  }

  private uniqueKey(base: string): string {
    const exists = (key: string) =>
      Boolean(this.db.prepare("SELECT 1 FROM projects WHERE key = ?").get(key));
    if (!exists(base)) return base;
    for (let n = 2; n < 1000; n++) {
      const candidate = `${base.slice(0, 6 - String(n).length)}${n}`;
      if (ProjectKey.safeParse(candidate).success && !exists(candidate)) return candidate;
    }
    throw new ConflictError("Could not pick a free project key; pass one explicitly");
  }

  private findItem(ref: string): Item | undefined {
    const short = parseShortId(ref);
    const row = short
      ? this.db
          .prepare(`${ITEM_SELECT} WHERE p.key = ? AND i.seq = ? AND i.deleted_at IS NULL`)
          .get(short.key, short.seq)
      : this.db.prepare(`${ITEM_SELECT} WHERE i.id = ? AND i.deleted_at IS NULL`).get(ref);
    return row ? toItem(row) : undefined;
  }

  private resolveItemId(ref: string): string {
    return this.getItem(ref).id;
  }

  private requireLiveItem(id: string | null): Item {
    if (id === null) throw new NotFoundError("Event has no item");
    const item = this.findItem(id);
    if (!item) throw new ConflictError("That item no longer exists; undo its deletion first");
    return item;
  }

  private requireRawItem(id: string | null): Item & { deletedAt: string | null } {
    if (id === null) throw new NotFoundError("Event has no item");
    const row = this.db.prepare(`${ITEM_SELECT} WHERE i.id = ?`).get(id);
    if (!row) throw new NotFoundError(`No item "${id}"`);
    return { ...toItem(row), deletedAt: readNullableString(row, "deleted_at") };
  }
}

// ------------------------------------------------------------------ mapping

function toProject(row: Row): Project {
  return {
    id: readString(row, "id"),
    key: readString(row, "key"),
    name: readString(row, "name"),
    description: readString(row, "description"),
    goal: readString(row, "goal"),
    color: readString(row, "color"),
    createdAt: readString(row, "created_at"),
    updatedAt: readString(row, "updated_at"),
    archivedAt: readNullableString(row, "archived_at"),
  };
}

function toItem(row: Row): Item {
  return {
    id: readString(row, "id"),
    projectId: readString(row, "project_id"),
    parentId: readNullableString(row, "parent_id"),
    shortId: `${readString(row, "project_key")}-${readNumber(row, "seq")}`,
    title: readString(row, "title"),
    status: ItemStatus.parse(readString(row, "status")),
    notes: readString(row, "notes"),
    position: readNumber(row, "position"),
    createdAt: readString(row, "created_at"),
    updatedAt: readString(row, "updated_at"),
    createdBy: Actor.parse(JSON.parse(readString(row, "created_by"))),
    updatedBy: Actor.parse(JSON.parse(readString(row, "updated_by"))),
  };
}

function toEvent(row: Row): BoardEvent {
  const type = EventType.parse(readString(row, "type"));
  const undoneBy = readNullableNumber(row, "undone_by");
  return {
    id: readNumber(row, "id"),
    at: readString(row, "at"),
    actor: Actor.parse(JSON.parse(readString(row, "actor"))),
    type,
    projectId: readString(row, "project_id"),
    itemId: readNullableString(row, "item_id"),
    summary: readString(row, "summary"),
    undoneByEventId: undoneBy,
    undoable: undoneBy === null && UNDOABLE_KINDS.has(type),
  };
}

function readPayload(row: Row): EventPayload {
  return EventPayload.parse(JSON.parse(readString(row, "payload")));
}

/** Depth-first outline order: each item is followed by its children. */
function outlineOrder(items: readonly Item[]): Item[] {
  const byParent = new Map<string, Item[]>();
  for (const item of items) {
    const key = `${item.projectId}/${item.parentId ?? ""}`;
    const list = byParent.get(key) ?? [];
    list.push(item);
    byParent.set(key, list);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.position - b.position);
  const result: Item[] = [];
  const visit = (projectId: string, parentId: string | null) => {
    for (const item of byParent.get(`${projectId}/${parentId ?? ""}`) ?? []) {
      result.push(item);
      visit(projectId, item.id);
    }
  };
  for (const projectId of new Set(items.map((item) => item.projectId))) visit(projectId, null);
  return result;
}

/** Returns only the fields that actually change, with their old and new values. */
function diffFields<T extends object, F extends object>(
  current: T,
  next: F,
): { before: Partial<F>; after: Partial<F> } {
  const before: Partial<F> = {};
  const after: Partial<F> = {};
  for (const key of Object.keys(next) as (keyof F & string)[]) {
    const value = next[key];
    if (value === undefined) continue;
    const old = (current as Record<string, unknown>)[key] as F[typeof key];
    if (old === value) continue;
    before[key] = old;
    after[key] = value;
  }
  return { before, after };
}

function assertUnchanged(current: object, expected: object, label: string): void {
  const record = current as Record<string, unknown>;
  for (const [key, value] of Object.entries(expected)) {
    if (value !== undefined && record[key] !== value) {
      throw new ConflictError(`${label} changed again since; undo the newer change first`);
    }
  }
}

function describeUpdate(item: Item, after: ItemFields): string {
  const parts: string[] = [];
  if (after.status !== undefined) parts.push(`set to ${STATUS_LABELS[after.status]}`);
  if (after.title !== undefined) parts.push(`renamed to "${after.title}"`);
  if (after.notes !== undefined) parts.push("notes edited");
  return `${quote(item)}: ${parts.join(", ")}`;
}
