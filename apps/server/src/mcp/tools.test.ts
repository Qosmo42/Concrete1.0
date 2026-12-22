import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BoardService } from "../board/service.js";
import { agent, createTestService } from "../test/helpers.js";
import { createMcpServer } from "./tools.js";

let service: BoardService;
let client: Client;

beforeEach(async () => {
  service = createTestService();
  const server = createMcpServer(service, () => agent);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test-client", version: "1.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterEach(async () => {
  await client.close();
});

async function call(
  name: string,
  args: Record<string, unknown>,
): Promise<{ text: string; isError: boolean }> {
  const result = await client.callTool({ name, arguments: args });
  const content = Array.isArray(result.content) ? result.content : [];
  const first: unknown = content[0];
  const text =
    typeof first === "object" && first !== null && "text" in first && typeof first.text === "string"
      ? first.text
      : "";
  return { text, isError: result.isError === true };
}

describe("MCP tools", () => {
  it("lists the expected tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).toSorted()).toEqual(
      [
        "add_item",
        "add_outline",
        "create_project",
        "delete_item",
        "get_project",
        "list_items",
        "list_projects",
        "move_item",
        "recent_activity",
        "undo",
        "update_item",
      ].toSorted(),
    );
  });

  it("lets an agent plan, update and read back a project", async () => {
    expect((await call("create_project", { name: "Demo App", goal: "Launch" })).text).toBe(
      'DA "Demo App" — goal: Launch',
    );
    await call("add_outline", {
      project: "DA",
      outline: "- [x] Research\n- Build\n  - [ ] API\n  - Docs",
    });
    await call("update_item", { item: "DA-3", status: "in_progress" });
    await call("add_item", { project: "da", title: "Tests", parent: "DA-2", status: "todo" });

    const outline = (await call("get_project", { project: "DA" })).text;
    expect(outline).toContain(
      "- [x] DA-1 Research\n- DA-2 Build\n  - [~] DA-3 API\n  - DA-4 Docs\n  - [ ] DA-5 Tests",
    );

    const board = (await call("list_items", { project: "DA", status: ["todo", "in_progress"] }))
      .text;
    expect(board).toBe("- [~] DA-3 API (under DA-2 Build)\n- [ ] DA-5 Tests (under DA-2 Build)");

    const events = service.listEvents({ limit: 1 });
    expect(events[0]?.actor).toEqual(agent);
  });

  it("returns readable tool errors instead of throwing", async () => {
    const result = await call("update_item", { item: "NOPE-9", status: "done" });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/No item "NOPE-9"/);
  });

  it("can undo its own change from recent activity", async () => {
    await call("create_project", { name: "Demo" });
    await call("add_item", { project: "DEM", title: "Oops" });
    const activity = (await call("recent_activity", { project: "DEM", limit: 1 })).text;
    const eventId = Number(/^#(\d+)/.exec(activity)?.[1]);
    expect((await call("undo", { event_id: eventId })).text).toMatch(/Undid: Added DEM-1 "Oops"/);
    expect((await call("get_project", { project: "DEM" })).text).toContain("(no items yet)");
  });
});
