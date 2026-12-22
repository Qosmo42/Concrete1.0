import type { BoardEvent, Item, Project } from "@agent-board/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import type { BoardService } from "../board/service.js";
import { createTestService } from "../test/helpers.js";
import { createApp } from "./app.js";

const TOKEN = "test-token-0123456789";
let service: BoardService;

beforeEach(() => {
  service = createTestService();
});

const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

describe("REST API", () => {
  it("creates projects and items and attributes changes from headers", async () => {
    const app = createApp({ service });
    const human = { "x-actor-kind": "human", "x-actor-name": "Sam" };

    const projectRes = await app.request("/api/projects", json({ name: "Demo" }, human));
    expect(projectRes.status).toBe(201);
    const project = (await projectRes.json()) as Project;

    const itemRes = await app.request(
      "/api/items",
      json(
        { projectId: project.id, title: "Write docs", status: "todo" },
        { "user-agent": "curl/8.7.1" },
      ),
    );
    const item = (await itemRes.json()) as Item;
    expect(item.shortId).toBe("DEM-1");
    expect(item.createdBy).toEqual({ kind: "agent", name: "curl" });

    const events = (await (
      await app.request(`/api/events?project=${project.key}`)
    ).json()) as BoardEvent[];
    expect(events.map((event) => event.actor.name)).toEqual(["curl", "Sam"]);
  });

  it("maps errors to status codes with readable messages", async () => {
    const app = createApp({ service });
    expect((await app.request("/api/items/NOPE-1")).status).toBe(404);
    const bad = await app.request("/api/projects", json({ name: "" }));
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/name/);
    const notJson = await app.request("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    expect(notJson.status).toBe(400);
  });

  it("filters items by status", async () => {
    const app = createApp({ service });
    const project = service.createProject({ name: "Demo" }, { kind: "human", name: "Sam" });
    await app.request("/api/projects/DEM/outline", json({ outline: "- Group\n  - [ ] Task" }));
    const res = await app.request(`/api/items?project=${project.key}&status=todo,done`);
    expect(((await res.json()) as Item[]).map((item) => item.title)).toEqual(["Task"]);
    expect((await app.request("/api/items?status=nope")).status).toBe(400);
  });

  it("requires the token when one is configured, but not for health", async () => {
    const app = createApp({ service, token: TOKEN });
    expect((await app.request("/api/health")).status).toBe(200);
    expect((await app.request("/api/board")).status).toBe(401);
    expect(
      (
        await app.request("/api/board", {
          headers: { authorization: "Bearer wrong-token-000000000" },
        })
      ).status,
    ).toBe(401);
    expect(
      (await app.request("/api/board", { headers: { authorization: `Bearer ${TOKEN}` } })).status,
    ).toBe(200);
    expect((await app.request(`/api/board?token=${TOKEN}`)).status).toBe(200);
  });
});
