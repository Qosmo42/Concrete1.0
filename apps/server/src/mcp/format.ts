import type { BoardEvent, Item, ItemStatus, Project } from "@agent-board/contracts";

/** Same markers the outline importer accepts, so agents read and write one format. */
const MARKERS: Readonly<Record<ItemStatus, string>> = {
  none: "",
  todo: "[ ] ",
  in_progress: "[~] ",
  done: "[x] ",
};

export const OUTLINE_LEGEND =
  "Markers: [ ] todo, [~] in progress, [x] done, no marker = no status (outline only).";

export function formatProjectLine(project: Project): string {
  const goal = project.goal ? ` — goal: ${project.goal}` : "";
  const archived = project.archivedAt ? " (archived)" : "";
  return `${project.key} "${project.name}"${goal}${archived}`;
}

/** Renders a project's items as an indented Markdown list with short ids. */
export function formatOutline(project: Project, items: readonly Item[]): string {
  const depth = new Map<string, number>();
  const lines = items.map((item) => {
    const level = item.parentId ? (depth.get(item.parentId) ?? 0) + 1 : 0;
    depth.set(item.id, level);
    return `${"  ".repeat(level)}- ${MARKERS[item.status]}${item.shortId} ${item.title}`;
  });
  const header = [formatProjectLine(project)];
  if (project.description) header.push(project.description);
  header.push(OUTLINE_LEGEND, "");
  return [...header, ...(lines.length > 0 ? lines : ["(no items yet)"])].join("\n");
}

export function formatItem(item: Item, parent?: Item): string {
  const under = parent ? ` (under ${parent.shortId} ${parent.title})` : "";
  const notes = item.notes ? `\n  notes: ${item.notes.replace(/\n/g, "\n  ")}` : "";
  return `- ${MARKERS[item.status]}${item.shortId} ${item.title}${under}${notes}`;
}

export function formatEvent(event: BoardEvent): string {
  const who = `${event.actor.kind === "agent" ? "agent" : "human"} ${event.actor.name}`;
  const flags = event.undoneByEventId ? " [undone]" : event.undoable ? "" : " [not undoable]";
  return `#${event.id} ${event.at} ${who}: ${event.summary}${flags}`;
}
