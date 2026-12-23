import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { CodeAtlas } from "@internet-kid/codeatlas";

export async function serve(open: () => CodeAtlas) {
  const server = new McpServer(
    { name: "codeatlas", version: "0.5.1" },
    {
      instructions:
        "Local JS/TS index for the current workspace. Use brief for tasks, context for focused code, search for alternatives, impact for callers and dependencies for imports. Verify surrounding code before editing partial snippets.",
    },
  );
  const reply = (value: unknown) => ({
    content: [
      {
        type: "text" as const,
        text: typeof value === "string" ? value : JSON.stringify(value),
      },
    ],
  });
  const annotations = {
    readOnlyHint: true,
    openWorldHint: false,
    destructiveHint: false,
  };
  const mode = z
    .enum(["auto", "task", "symbol", "semantic", "hybrid"])
    .optional();
  const depth = z.number().int().nonnegative().optional();
  const query = z.string().min(1);
  server.registerTool(
    "brief",
    {
      annotations,
      description:
        "One task description returns ranked source, confidence and possible alternatives within a token budget.",
      inputSchema: {
        query,
        mode,
        depth,
        pick: z.number().int().positive().optional(),
        intent: z.enum(["lookup", "fix", "refactor"]).optional(),
        compact: z.boolean().optional(),
        maxTokens: z.number().int().positive().max(32000).optional(),
      },
    },
    async (args) => reply(await open().brief(args)),
  );
  server.registerTool(
    "search",
    {
      annotations,
      description: "Find symbols or describe a task in English or Russian",
      inputSchema: { query, mode },
    },
    async ({ query, mode }) => {
      const atlas = open();
      const results =
        mode === "semantic" || mode === "hybrid"
          ? await atlas.searchSemantic(query, mode)
          : atlas.search(query, mode);
      return reply(
        results
          .slice(0, 20)
          .map((row) => ({ ...row, hits: row.hits.slice(0, 5) })),
      );
    },
  );
  server.registerTool(
    "context",
    {
      annotations,
      description:
        "Retrieve code with file and line numbers. Use symbol for names or hybrid for natural language with local E5.",
      inputSchema: {
        query,
        mode,
        depth,
        adaptive: z.boolean().optional(),
        maxTokens: z.number().int().positive().max(32000).optional(),
      },
    },
    async ({ mode, ...args }) => {
      const atlas = open();
      return reply(
        mode === "semantic" || mode === "hybrid"
          ? await atlas.getSemanticContext({ ...args, mode })
          : atlas.getContext({ ...args, mode }),
      );
    },
  );
  server.registerTool(
    "dependencies",
    {
      annotations,
      description: "List imports by shortest transitive distance",
      inputSchema: { file: z.string(), depth },
    },
    ({ file, depth }) => {
      const atlas = open();
      return reply(atlas.dependencies(file, depth));
    },
  );
  server.registerTool(
    "impact",
    {
      annotations,
      description: "List transitive importers of a project file",
      inputSchema: { file: z.string() },
    },
    ({ file }) => {
      const atlas = open();
      return reply(atlas.impact(file));
    },
  );
  server.registerTool(
    "map",
    { annotations, description: "Show exports and local dependencies" },
    () => {
      const atlas = open();
      return reply(atlas.map());
    },
  );
  await server.connect(new StdioServerTransport());
}
