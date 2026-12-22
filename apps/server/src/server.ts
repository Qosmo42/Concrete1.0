import { type Server, createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import type { BoardService } from "./board/service.js";
import { createApp } from "./http/app.js";
import { isAuthorized } from "./http/request-context.js";
import { handleMcpRequest } from "./mcp/http.js";

export interface ServerOptions {
  service: BoardService;
  token?: string | undefined;
  webDist?: string | undefined;
  version?: string;
}

/** One Node HTTP server for the web app, REST API, live stream and MCP endpoint. */
export function createBoardServer({ service, token, webDist, version }: ServerOptions): Server {
  const app = createApp({ service, token, webDist, version });
  const honoListener = getRequestListener(app.fetch);

  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/mcp") {
      void honoListener(req, res);
      return;
    }
    const authorization = req.headers.authorization;
    if (!isAuthorized(token, authorization, url.searchParams.get("token"))) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Missing or wrong access token" }));
      return;
    }
    handleMcpRequest(req, res, service).catch((error: unknown) => {
      console.error("MCP request failed", error);
      if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Internal error" }));
    });
  });
}
