import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { BoardService } from "../board/service.js";
import { actorFromHeaders } from "../http/request-context.js";
import { createMcpServer } from "./tools.js";

const MAX_BODY_BYTES = 1_000_000;

function jsonRpcError(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new RangeError("Request body too large");
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/**
 * Handles one MCP request over Streamable HTTP in stateless mode: a fresh server per
 * request, so any number of agents on any machine can connect without session state.
 */
export async function handleMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  service: BoardService,
): Promise<void> {
  if (req.method !== "POST") {
    jsonRpcError(res, 405, "Method not allowed. This endpoint is stateless; use POST.");
    return;
  }
  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    jsonRpcError(res, error instanceof RangeError ? 413 : 400, "Invalid JSON body");
    return;
  }

  const header = (name: string) => {
    const value = req.headers[name];
    return Array.isArray(value) ? value[0] : value;
  };
  const actor = actorFromHeaders(header, "agent");
  const server = createMcpServer(service, () => actor);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
