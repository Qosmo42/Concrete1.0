import {
  BoardEvent,
  BoardSnapshot,
  type CreateItemInput,
  type CreateProjectInput,
  Item,
  type MoveItemInput,
  Project,
  type UpdateItemInput,
  type UpdateProjectInput,
} from "@agent-board/contracts";
import { z } from "zod";
import { getSetting } from "./settings";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const ErrorBody = z.object({ error: z.string() });
const Health = z.object({ ok: z.boolean(), version: z.string(), authRequired: z.boolean() });
const Deleted = z.object({ deletedIds: z.array(z.string()) });

function headers(json: boolean): Headers {
  const result = new Headers({
    "x-actor-kind": "human",
    "x-actor-name": getSetting("name") || "me",
  });
  const token = getSetting("token");
  if (token) result.set("authorization", `Bearer ${token}`);
  if (json) result.set("content-type", "application/json");
  return result;
}

/** Fetches JSON and validates it against the shared contract, so bad data fails loudly. */
async function request<S extends z.ZodType>(
  schema: S,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<z.output<S>> {
  const hasBody = init.body !== undefined;
  const response = await fetch(path, {
    method: init.method ?? "GET",
    headers: headers(hasBody),
    body: hasBody ? JSON.stringify(init.body) : undefined,
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ErrorBody.safeParse(data);
    throw new ApiError(response.status, parsed.success ? parsed.data.error : response.statusText);
  }
  return schema.parse(data);
}

const enc = encodeURIComponent;

export const api = {
  health: () => request(Health, "/api/health"),
  board: () => request(BoardSnapshot, "/api/board"),
  events: (projectId?: string, limit = 50) =>
    request(
      z.array(BoardEvent),
      `/api/events?limit=${limit}${projectId ? `&project=${enc(projectId)}` : ""}`,
    ),
  createProject: (input: CreateProjectInput) =>
    request(Project, "/api/projects", { method: "POST", body: input }),
  updateProject: (ref: string, input: UpdateProjectInput) =>
    request(Project, `/api/projects/${enc(ref)}`, { method: "PATCH", body: input }),
  createItem: (input: CreateItemInput) =>
    request(Item, "/api/items", { method: "POST", body: input }),
  updateItem: (ref: string, input: UpdateItemInput) =>
    request(Item, `/api/items/${enc(ref)}`, { method: "PATCH", body: input }),
  moveItem: (ref: string, input: MoveItemInput) =>
    request(Item, `/api/items/${enc(ref)}/move`, { method: "POST", body: input }),
  deleteItem: (ref: string) => request(Deleted, `/api/items/${enc(ref)}`, { method: "DELETE" }),
  undo: (eventId: number) =>
    request(BoardEvent, `/api/events/${eventId}/undo`, { method: "POST", body: {} }),
};

/** EventSource cannot send headers, so the token goes in the query string. */
export function streamUrl(token: string = getSetting("token")): string {
  return token ? `/api/stream?token=${enc(token)}` : "/api/stream";
}
