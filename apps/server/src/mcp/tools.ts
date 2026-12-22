import { type Actor, type Item, ItemStatus } from "@agent-board/contracts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { BoardError } from "../board/errors.js";
import type { BoardService } from "../board/service.js";
import {
  OUTLINE_LEGEND,
  formatEvent,
  formatItem,
  formatOutline,
  formatProjectLine,
} from "./format.js";

const INSTRUCTIONS = `agent-board is a shared project board for a person and their AI agents.
- Projects hold a tree of items. Each item has a status: none, todo, in_progress or done.
- Items with status "none" are outline-only (groups, notes, sub-items not yet planned).
  Items with any other status also appear as cards on the Kanban board.
- Refer to items by short id (e.g. WEB-12) or full id. Refer to projects by key (e.g. WEB) or id.
- Start with list_projects, then get_project to read the outline.
- Every change is logged with your name and can be undone by the user, so act, don't ask.
- Prefer updating an existing item over creating a duplicate.
${OUTLINE_LEGEND}`;

const ref = (what: string) => z.string().min(1).describe(what);
const projectRef = ref("Project key (e.g. WEB) or id");
const itemRef = ref("Item short id (e.g. WEB-12) or id");

type Text = CallToolResult;
const text = (value: string): Text => ({ content: [{ type: "text", text: value }] });

/** Runs a tool body and turns board errors into MCP tool errors the agent can read. */
function safely(run: () => string): Text {
  try {
    return text(run());
  } catch (error) {
    if (error instanceof BoardError) return { ...text(`Error: ${error.message}`), isError: true };
    throw error;
  }
}

/**
 * Builds an MCP server whose tools call the board service. `getActor` says who the calling
 * agent is, so every change is attributed in the history log.
 */
export function createMcpServer(
  service: BoardService,
  getActor: () => Actor,
  version = "0.1.0",
): McpServer {
  const server = new McpServer({ name: "agent-board", version }, { instructions: INSTRUCTIONS });
  const parentOf = (item: Item) => (item.parentId ? service.getItem(item.parentId) : undefined);

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description: "List projects with their key and goal.",
      inputSchema: { include_archived: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    ({ include_archived }) =>
      safely(() => {
        const projects = service.listProjects({ includeArchived: include_archived ?? false });
        return projects.length > 0
          ? projects.map(formatProjectLine).join("\n")
          : "No projects yet. Create one with create_project.";
      }),
  );

  server.registerTool(
    "get_project",
    {
      title: "Read a project outline",
      description:
        "Return a project's full item tree as an indented list with short ids and statuses.",
      inputSchema: { project: projectRef },
      annotations: { readOnlyHint: true },
    },
    ({ project }) =>
      safely(() => {
        const found = service.getProject(project);
        return formatOutline(found, service.listItems({ projectId: found.id }));
      }),
  );

  server.registerTool(
    "list_items",
    {
      title: "List items",
      description:
        "List items, optionally filtered by project and status. Use status to see the board, e.g. ['todo','in_progress'].",
      inputSchema: {
        project: projectRef.optional(),
        status: z.array(ItemStatus).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    ({ project, status }) =>
      safely(() => {
        const items = service.listItems({ projectId: project, statuses: status });
        if (items.length === 0) return "No matching items.";
        return items.map((item) => formatItem(item, parentOf(item))).join("\n");
      }),
  );

  server.registerTool(
    "create_project",
    {
      title: "Create a project",
      description: "Create a project. The key is derived from the name when omitted.",
      inputSchema: {
        name: z.string().min(1),
        key: z.string().optional().describe("2-6 uppercase letters/digits, e.g. WEB"),
        goal: z.string().optional(),
        description: z.string().optional(),
      },
    },
    (args) => safely(() => formatProjectLine(service.createProject(args, getActor()))),
  );

  server.registerTool(
    "add_item",
    {
      title: "Add an item",
      description: "Add one item to a project, optionally under a parent and after a sibling.",
      inputSchema: {
        project: projectRef,
        title: z.string().min(1),
        parent: itemRef.optional().describe("Parent item; omit for top level"),
        status: ItemStatus.optional().describe("Defaults to none (outline only)"),
        notes: z.string().optional(),
        after: itemRef.optional().describe("Sibling to insert after; omit to append"),
      },
    },
    ({ project, title, parent, status, notes, after }) =>
      safely(() => {
        const item = service.createItem(
          {
            projectId: service.getProject(project).id,
            title,
            parentId: parent ?? null,
            status,
            notes,
            afterId: after,
          },
          getActor(),
        );
        return `Added ${formatItem(item, parentOf(item))}`;
      }),
  );

  server.registerTool(
    "add_outline",
    {
      title: "Add many items from an outline",
      description: `Add a nested Markdown list in one call (2 spaces per level). ${OUTLINE_LEGEND}`,
      inputSchema: {
        project: projectRef,
        outline: z.string().min(1),
        parent: itemRef.optional().describe("Add the outline under this item"),
      },
    },
    ({ project, outline, parent }) =>
      safely(() => {
        const items = service.importOutline(
          { projectId: service.getProject(project).id, outline, parentId: parent ?? null },
          getActor(),
        );
        return `Added ${items.length} item(s):\n${items.map((item) => formatItem(item)).join("\n")}`;
      }),
  );

  server.registerTool(
    "update_item",
    {
      title: "Update an item",
      description: "Change an item's title, status or notes.",
      inputSchema: {
        item: itemRef,
        title: z.string().min(1).optional(),
        status: ItemStatus.optional(),
        notes: z.string().optional(),
      },
      annotations: { idempotentHint: true },
    },
    ({ item, ...changes }) =>
      safely(() => `Updated ${formatItem(service.updateItem(item, changes, getActor()))}`),
  );

  server.registerTool(
    "move_item",
    {
      title: "Move an item",
      description: "Move an item under a new parent (or to the top level) and/or reorder it.",
      inputSchema: {
        item: itemRef,
        parent: itemRef.nullable().describe("New parent, or null for the top level"),
        after: itemRef
          .nullable()
          .optional()
          .describe("Sibling to place after; null = first; omit = last"),
      },
    },
    ({ item, parent, after }) =>
      safely(() => {
        const moved = service.moveItem(item, { parentId: parent, afterId: after }, getActor());
        return `Moved ${formatItem(moved, parentOf(moved))}`;
      }),
  );

  server.registerTool(
    "delete_item",
    {
      title: "Delete an item",
      description: "Delete an item and everything under it. The user can undo this.",
      inputSchema: { item: itemRef },
      annotations: { destructiveHint: true },
    },
    ({ item }) =>
      safely(() => {
        const { deletedIds } = service.deleteItem(item, getActor());
        return `Deleted ${deletedIds.length} item(s).`;
      }),
  );

  server.registerTool(
    "recent_activity",
    {
      title: "Recent activity",
      description: "Show recent changes (newest first) with who made them and event ids for undo.",
      inputSchema: {
        project: projectRef.optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    ({ project, limit }) =>
      safely(() => {
        const events = service.listEvents({ projectId: project, limit: limit ?? 20 });
        return events.length > 0 ? events.map(formatEvent).join("\n") : "No activity yet.";
      }),
  );

  server.registerTool(
    "undo",
    {
      title: "Undo a change",
      description:
        "Undo one change by event id (from recent_activity). Fails if the item changed since.",
      inputSchema: { event_id: z.number().int().positive() },
    },
    ({ event_id }) => safely(() => formatEvent(service.undo(event_id, getActor()))),
  );

  return server;
}
