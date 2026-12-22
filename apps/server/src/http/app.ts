import {
  BoardSnapshot,
  CreateItemInput,
  CreateProjectInput,
  ImportOutlineInput,
  ItemStatus,
  ListEventsQuery,
  MoveItemInput,
  UpdateItemInput,
  UpdateProjectInput,
} from "@agent-board/contracts";
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { BoardError } from "../board/errors.js";
import type { BoardService } from "../board/service.js";
import { parseInput } from "../board/validation.js";
import { actorFromHeaders, isAuthorized } from "./request-context.js";
import { serveSpa } from "./static.js";

export interface AppOptions {
  service: BoardService;
  token?: string | undefined;
  webDist?: string | undefined;
  version?: string;
}

const STATUS_BY_CODE = { not_found: 404, invalid: 400, conflict: 409 } as const;
const HEARTBEAT_MS = 25_000;

const OutlineBody = ImportOutlineInput.omit({ projectId: true });

const StatusList = z
  .string()
  .transform((value) => value.split(",").filter(Boolean))
  .pipe(z.array(ItemStatus));

const actor = (c: Context) => actorFromHeaders((name) => c.req.header(name));

async function body(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON");
  }
}

/** The REST API, live update stream and (optionally) the web app, as a Hono app. */
export function createApp({ service, token, webDist, version = "0.1.0" }: AppOptions): Hono {
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof BoardError)
      return c.json({ error: error.message }, STATUS_BY_CODE[error.code]);
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: "Internal error" }, 500);
  });

  app.get("/api/health", (c) => c.json({ ok: true, version, authRequired: Boolean(token) }));

  app.use("/api/*", async (c, next) => {
    if (!isAuthorized(token, c.req.header("authorization"), c.req.query("token") ?? null)) {
      return c.json({ error: "Missing or wrong access token" }, 401);
    }
    await next();
  });

  app.get("/api/board", (c) => c.json(BoardSnapshot.parse(service.snapshot())));

  app.get("/api/projects", (c) =>
    c.json(service.listProjects({ includeArchived: c.req.query("archived") === "true" })),
  );
  app.post("/api/projects", async (c) =>
    c.json(service.createProject(parseInput(CreateProjectInput, await body(c)), actor(c)), 201),
  );
  app.get("/api/projects/:ref", (c) => c.json(service.getProject(c.req.param("ref"))));
  app.patch("/api/projects/:ref", async (c) =>
    c.json(
      service.updateProject(
        c.req.param("ref"),
        parseInput(UpdateProjectInput, await body(c)),
        actor(c),
      ),
    ),
  );
  app.post("/api/projects/:ref/outline", async (c) => {
    const project = service.getProject(c.req.param("ref"));
    const input = parseInput(OutlineBody, await body(c));
    return c.json(service.importOutline({ ...input, projectId: project.id }, actor(c)), 201);
  });

  app.get("/api/items", (c) => {
    const status = c.req.query("status");
    const statuses = status ? StatusList.safeParse(status) : undefined;
    if (statuses && !statuses.success) throw new HttpError(400, "Unknown status in `status`");
    return c.json(
      service.listItems({ projectId: c.req.query("project"), statuses: statuses?.data }),
    );
  });
  app.post("/api/items", async (c) =>
    c.json(service.createItem(parseInput(CreateItemInput, await body(c)), actor(c)), 201),
  );
  app.get("/api/items/:ref", (c) => c.json(service.getItem(c.req.param("ref"))));
  app.patch("/api/items/:ref", async (c) =>
    c.json(
      service.updateItem(c.req.param("ref"), parseInput(UpdateItemInput, await body(c)), actor(c)),
    ),
  );
  app.post("/api/items/:ref/move", async (c) =>
    c.json(
      service.moveItem(c.req.param("ref"), parseInput(MoveItemInput, await body(c)), actor(c)),
    ),
  );
  app.delete("/api/items/:ref", (c) => c.json(service.deleteItem(c.req.param("ref"), actor(c))));

  app.get("/api/events", (c) =>
    c.json(
      service.listEvents(
        parseInput(ListEventsQuery, {
          projectId: c.req.query("project"),
          itemId: c.req.query("item"),
          limit: c.req.query("limit"),
          beforeId: c.req.query("before"),
        }),
      ),
    ),
  );
  app.post("/api/events/:id/undo", (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) throw new HttpError(400, "Event id must be a number");
    return c.json(service.undo(id, actor(c)));
  });

  app.get("/api/stream", (c) =>
    streamSSE(c, async (stream) => {
      const unsubscribe = service.onChange((event) => {
        void stream.writeSSE({ event: "change", data: JSON.stringify(event) });
      });
      stream.onAbort(unsubscribe);
      await stream.writeSSE({ event: "ready", data: "{}" });
      while (!stream.aborted) {
        await stream.sleep(HEARTBEAT_MS);
        if (!stream.aborted) await stream.writeSSE({ event: "ping", data: "" });
      }
      unsubscribe();
    }),
  );

  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  if (webDist) {
    const root = webDist;
    app.get("*", (c) => serveSpa(root, new URL(c.req.url).pathname));
  }

  return app;
}

class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 404,
    message: string,
  ) {
    super(message);
  }
}
