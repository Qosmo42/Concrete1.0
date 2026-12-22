import type { ItemStatus } from "./domain.js";

export interface OutlineNode {
  title: string;
  status: ItemStatus;
  children: OutlineNode[];
}

const STATUS_MARKERS: Readonly<Record<string, ItemStatus>> = {
  " ": "todo",
  "~": "in_progress",
  "/": "in_progress",
  x: "done",
  X: "done",
};

const LINE = /^(?<indent>[ \t]*)(?:[-*+]|\d+[.)])\s+(?:\[(?<mark>[ ~/xX])\]\s+)?(?<title>.+?)\s*$/;

/**
 * Parses an indented Markdown list into a tree. Blank lines and lines that are not
 * list items are ignored. A child indented deeper than one level below its parent
 * is attached to the nearest shallower item.
 */
export function parseOutline(source: string): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: { indent: number; node: OutlineNode }[] = [];

  for (const rawLine of source.split(/\r?\n/)) {
    const match = LINE.exec(rawLine);
    if (!match?.groups) continue;
    const indent = (match.groups.indent ?? "").replace(/\t/g, "  ").length;
    const mark = match.groups.mark;
    const node: OutlineNode = {
      title: match.groups.title ?? "",
      status: mark === undefined ? "none" : (STATUS_MARKERS[mark] ?? "none"),
      children: [],
    };
    while (stack.length > 0 && (stack.at(-1)?.indent ?? 0) >= indent) stack.pop();
    const parent = stack.at(-1);
    if (parent) parent.node.children.push(node);
    else roots.push(node);
    stack.push({ indent, node });
  }
  return roots;
}

/** Counts every node in a parsed outline, including nested ones. */
export function countOutlineNodes(nodes: readonly OutlineNode[]): number {
  return nodes.reduce((total, node) => total + 1 + countOutlineNodes(node.children), 0);
}
