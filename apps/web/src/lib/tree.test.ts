import type { Item, ItemStatus } from "@agent-board/contracts";
import { describe, expect, it } from "vitest";
import { childProgress, indentTarget, outdentTarget, outlineRows } from "./tree";

const actor = { kind: "human", name: "Sam" } as const;
const item = (
  id: string,
  parentId: string | null,
  position: number,
  status: ItemStatus = "none",
): Item => ({
  id,
  projectId: "p",
  parentId,
  shortId: `T-${id}`,
  title: id,
  status,
  notes: "",
  position,
  createdAt: "",
  updatedAt: "",
  createdBy: actor,
  updatedBy: actor,
});

const items = [
  item("b", null, 2),
  item("a", null, 1, "done"),
  item("b2", "b", 2, "done"),
  item("b1", "b", 1, "todo"),
  item("b1x", "b1", 1),
];

describe("outlineRows", () => {
  it("orders depth-first with hierarchical numbers", () => {
    expect(
      outlineRows(items, new Set()).map((row) => `${row.number} ${row.item.id}@${row.depth}`),
    ).toEqual(["1 a@0", "2 b@0", "2.1 b1@1", "2.1.1 b1x@2", "2.2 b2@1"]);
  });

  it("hides children of collapsed items", () => {
    expect(outlineRows(items, new Set(["b"])).map((row) => row.item.id)).toEqual(["a", "b"]);
  });
});

describe("tree helpers", () => {
  it("computes child progress", () => {
    expect(childProgress(items).get("b")).toEqual({ done: 1, total: 2 });
  });

  it("finds indent and outdent targets", () => {
    expect(indentTarget(items, items[3] as Item)).toBeNull();
    expect(indentTarget(items, items[2] as Item)?.id).toBe("b1");
    expect(outdentTarget(items, items[4] as Item)).toEqual({ parentId: "b", afterId: "b1" });
    expect(outdentTarget(items, items[0] as Item)).toBeNull();
  });
});
