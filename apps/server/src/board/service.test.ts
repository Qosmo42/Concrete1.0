import type { BoardEvent } from "@agent-board/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { agent, createTestService, human } from "../test/helpers.js";
import { ConflictError, InvalidInputError, NotFoundError } from "./errors.js";
import type { BoardService } from "./service.js";

let board: BoardService;
let projectId: string;

beforeEach(() => {
  board = createTestService();
  projectId = board.createProject({ name: "Example Site", goal: "Ship v1" }, human).id;
});

function latest(): BoardEvent {
  const event = board.listEvents({ limit: 1 })[0];
  if (!event) throw new Error("no events");
  return event;
}

const titles = () => board.listItems({ projectId }).map((item) => item.title);

describe("projects", () => {
  it("derives a key from the name and keeps keys unique", () => {
    expect(board.getProject(projectId).key).toBe("ES");
    const second = board.createProject({ name: "Extra Stuff" }, human);
    expect(second.key).toBe("ES2");
    expect(board.getProject("es2").id).toBe(second.id);
  });

  it("rejects invalid input with a readable message", () => {
    expect(() => board.createProject({ name: "  " }, human)).toThrow(InvalidInputError);
    expect(() => board.createProject({ name: "X", key: "bad key" }, human)).toThrow(
      InvalidInputError,
    );
  });

  it("archives and restores, and undo reverts an archive", () => {
    board.updateProject(projectId, { archived: true }, human);
    expect(board.listProjects().map((p) => p.id)).not.toContain(projectId);
    expect(() => board.createItem({ projectId, title: "Nope" }, human)).toThrow(/archived/);
    const [archiveEvent] = board.listEvents({ projectId, limit: 1 });
    board.undo(archiveEvent?.id ?? 0, human);
    expect(board.getProject(projectId).archivedAt).toBeNull();
  });
});

describe("items", () => {
  it("creates items with sequential short ids and outline order", () => {
    const a = board.createItem({ projectId, title: "A" }, human);
    const b = board.createItem({ projectId, title: "B" }, human);
    const first = board.createItem({ projectId, title: "First", afterId: null }, human);
    const between = board.createItem({ projectId, title: "Between", afterId: a.id }, agent);
    const child = board.createItem({ projectId, title: "Child", parentId: a.shortId }, human);

    expect([a.shortId, b.shortId, first.shortId]).toEqual(["ES-1", "ES-2", "ES-3"]);
    expect(titles()).toEqual(["First", "A", "Child", "Between", "B"]);
    expect(between.createdBy).toEqual(agent);
    expect(child.parentId).toBe(a.id);
    expect(board.getItem("es-5").id).toBe(child.id);
  });

  it("only puts items with a status on the board filter", () => {
    board.createItem({ projectId, title: "Group" }, human);
    board.createItem({ projectId, title: "Doing", status: "in_progress" }, human);
    const onBoard = board.listItems({ statuses: ["todo", "in_progress", "done"] });
    expect(onBoard.map((item) => item.title)).toEqual(["Doing"]);
  });

  it("records only real changes when updating", () => {
    const item = board.createItem({ projectId, title: "Task", status: "todo" }, human);
    const before = board.listEvents().length;
    board.updateItem(item.id, { status: "todo" }, human);
    expect(board.listEvents()).toHaveLength(before);
    const updated = board.updateItem(item.id, { status: "done", title: "Task!" }, agent);
    expect(updated.updatedBy).toEqual(agent);
    expect(board.listEvents()[0]?.summary).toBe('ES-1 "Task": set to Done, renamed to "Task!"');
  });

  it("moves items, reorders siblings and blocks cycles", () => {
    const parent = board.createItem({ projectId, title: "Parent" }, human);
    const child = board.createItem({ projectId, title: "Child", parentId: parent.id }, human);
    const other = board.createItem({ projectId, title: "Other" }, human);

    expect(() => board.moveItem(parent.id, { parentId: child.id }, human)).toThrow(/inside itself/);
    board.moveItem(other.id, { parentId: parent.id, afterId: null }, human);
    expect(titles()).toEqual(["Parent", "Other", "Child"]);
    board.moveItem(child.id, { parentId: null, afterId: null }, human);
    expect(titles()).toEqual(["Child", "Parent", "Other"]);
  });

  it("keeps inserting between neighbours without losing order", () => {
    const a = board.createItem({ projectId, title: "A" }, human);
    board.createItem({ projectId, title: "Z" }, human);
    for (let i = 0; i < 60; i++)
      board.createItem({ projectId, title: `m${i}`, afterId: a.id }, human);
    const order = titles();
    expect(order[0]).toBe("A");
    expect(order.at(-1)).toBe("Z");
    expect(order[1]).toBe("m59");
  });

  it("soft-deletes a subtree and undo restores it", () => {
    const parent = board.createItem({ projectId, title: "Parent" }, human);
    board.createItem({ projectId, title: "Child", parentId: parent.id }, human);
    const { deletedIds } = board.deleteItem(parent.shortId, agent);
    expect(deletedIds).toHaveLength(2);
    expect(titles()).toEqual([]);
    expect(() => board.getItem(parent.id)).toThrow(NotFoundError);

    const deleteEvent = board.listEvents()[0];
    board.undo(deleteEvent?.id ?? 0, human);
    expect(titles()).toEqual(["Parent", "Child"]);
  });
});

describe("undo", () => {
  it("reverts an update and marks the event as undone", () => {
    const item = board.createItem({ projectId, title: "Task", status: "todo" }, human);
    board.updateItem(item.id, { status: "done" }, agent);
    const updateEvent = latest();
    const undoEvent = board.undo(updateEvent.id, human);

    expect(board.getItem(item.id).status).toBe("todo");
    expect(undoEvent.summary).toBe(`Undid: ${updateEvent.summary}`);
    const reloaded = board.listEvents().find((event) => event.id === updateEvent.id);
    expect(reloaded?.undoneByEventId).toBe(undoEvent.id);
    expect(reloaded?.undoable).toBe(false);
    expect(() => board.undo(updateEvent.id, human)).toThrow(ConflictError);
  });

  it("refuses to undo a stale change instead of overwriting newer work", () => {
    const item = board.createItem({ projectId, title: "Task", status: "todo" }, human);
    board.updateItem(item.id, { status: "in_progress" }, agent);
    const stale = latest();
    board.updateItem(item.id, { status: "done" }, human);
    expect(() => board.undo(stale.id, human)).toThrow(/changed again/);
  });

  it("undoes a create by removing the item, and a move by putting it back", () => {
    const parent = board.createItem({ projectId, title: "Parent" }, human);
    const item = board.createItem({ projectId, title: "Item" }, agent);
    board.moveItem(item.id, { parentId: parent.id }, agent);
    board.undo(latest().id, human);
    expect(board.getItem(item.id).parentId).toBeNull();

    const created = board
      .listEvents()
      .find((e) => e.type === "item.created" && e.itemId === item.id);
    board.undo(created?.id ?? 0, human);
    expect(titles()).toEqual(["Parent"]);
  });

  it("does not undo project creation or undo events", () => {
    const created = board.listEvents({ projectId }).at(-1);
    expect(created?.type).toBe("project.created");
    expect(() => board.undo(created?.id ?? 0, human)).toThrow(InvalidInputError);
  });
});

describe("importOutline", () => {
  it("creates a nested tree with statuses in one go", () => {
    const created = board.importOutline(
      {
        projectId,
        outline: "- [x] Research\n- Launch\n  - [~] Build\n  - [ ] Website\n    - Landing",
      },
      agent,
    );
    expect(created.map((item) => item.shortId)).toEqual(["ES-1", "ES-2", "ES-3", "ES-4", "ES-5"]);
    expect(titles()).toEqual(["Research", "Launch", "Build", "Website", "Landing"]);
    expect(board.getItem("ES-5").parentId).toBe(board.getItem("ES-4").id);
    expect(board.getItem("ES-3").status).toBe("in_progress");
  });
});

describe("change notifications", () => {
  it("notifies after commit and not for failed writes", () => {
    const seen: string[] = [];
    const stop = board.onChange((event) => seen.push(event.type));
    board.createItem({ projectId, title: "One" }, human);
    expect(() =>
      board.createItem({ projectId, title: "Bad", parentId: "itm_missing" }, human),
    ).toThrow();
    stop();
    board.createItem({ projectId, title: "Two" }, human);
    expect(seen).toEqual(["item.created"]);
  });
});
