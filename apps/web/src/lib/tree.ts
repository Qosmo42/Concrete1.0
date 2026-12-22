import { type Item, type ItemStatus } from "@agent-board/contracts";

export interface OutlineRow {
  item: Item;
  depth: number;
  /** Hierarchical number such as "3.2". */
  number: string;
  childCount: number;
}

/** Groups a project's items by parent, each list sorted by position. */
export function childrenByParent(items: readonly Item[]): Map<string | null, Item[]> {
  const map = new Map<string | null, Item[]>();
  for (const item of items) {
    const list = map.get(item.parentId) ?? [];
    list.push(item);
    map.set(item.parentId, list);
  }
  for (const list of map.values()) list.sort((a, b) => a.position - b.position);
  return map;
}

/** Depth-first rows for the outline, skipping the children of collapsed items. */
export function outlineRows(items: readonly Item[], collapsed: ReadonlySet<string>): OutlineRow[] {
  const children = childrenByParent(items);
  const rows: OutlineRow[] = [];
  const visit = (parentId: string | null, depth: number, prefix: string) => {
    (children.get(parentId) ?? []).forEach((item, index) => {
      const number = prefix ? `${prefix}.${index + 1}` : String(index + 1);
      const childCount = children.get(item.id)?.length ?? 0;
      rows.push({ item, depth, number, childCount });
      if (!collapsed.has(item.id)) visit(item.id, depth + 1, number);
    });
  };
  visit(null, 0, "");
  return rows;
}

export type StatusCounts = Record<ItemStatus, number>;

const emptyCounts = (): StatusCounts => ({ none: 0, todo: 0, in_progress: 0, done: 0 });

export function countStatuses(items: readonly Item[]): StatusCounts {
  const counts = emptyCounts();
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/** Direct children of each item, counted by status (for "2/4" progress chips). */
export function childProgress(
  items: readonly Item[],
): Map<string, { done: number; total: number }> {
  const result = new Map<string, { done: number; total: number }>();
  for (const item of items) {
    if (!item.parentId) continue;
    const entry = result.get(item.parentId) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (item.status === "done") entry.done += 1;
    result.set(item.parentId, entry);
  }
  return result;
}

/** Where an item lands when indented: under its previous sibling, as the last child. */
export function indentTarget(items: readonly Item[], item: Item): Item | null {
  const siblings = childrenByParent(items).get(item.parentId) ?? [];
  const index = siblings.findIndex((sibling) => sibling.id === item.id);
  return index > 0 ? (siblings[index - 1] ?? null) : null;
}

/** Where an item lands when outdented: right after its parent, at the parent's level. */
export function outdentTarget(
  items: readonly Item[],
  item: Item,
): { parentId: string | null; afterId: string } | null {
  if (!item.parentId) return null;
  const parent = items.find((candidate) => candidate.id === item.parentId);
  if (!parent) return null;
  return { parentId: parent.parentId, afterId: parent.id };
}

export function lastChild(items: readonly Item[], parentId: string): Item | null {
  return childrenByParent(items).get(parentId)?.at(-1) ?? null;
}
