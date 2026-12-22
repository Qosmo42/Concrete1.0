import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Volume } from "../shared/types.js";
import { loadConfig } from "./config.js";
import { NovaDatabase } from "./database.js";
import { Game } from "./game.js";

const config = loadConfig();
const db = new NovaDatabase(config.databasePath);
const clients = new Set<ServerResponse>();
const game = new Game(db, config, () => {
  const payload = `event: state\ndata: ${JSON.stringify(game.state())}\n\n`;
  for (const client of clients) client.write(payload);
});
const publicRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public");

const server = createServer((request, response) => {
  void handle(request, response).catch((error: unknown) => {
    console.error(error);
    if (!response.headersSent) response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    if (!response.writableEnded) response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
  });
});

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (request.method === "GET" && url.pathname === "/api/state") {
    json(response, game.state());
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/events") {
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    response.write(`event: state\ndata: ${JSON.stringify(game.state())}\n\n`);
    clients.add(response);
    request.on("close", () => clients.delete(response));
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/move") {
    const body = await bodyJson(request);
    if (typeof body.x === "number" && typeof body.y === "number" && body.target) {
      if (!game.movePlayerTo({ x: Math.round(body.x), y: Math.round(body.y) })) throw new Error("Сюда нельзя пройти");
    } else if (!game.movePlayer(Number(body.dx), Number(body.dy))) {
      throw new Error("Клетка занята или находится за границей мира");
    }
    json(response, { ok: true });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/chat") {
    const body = await bodyJson(request);
    let text = String(body.text ?? "");
    let volume = parseVolume(body.volume);
    if (/^\/(w|ш)\s+/i.test(text)) {
      volume = "whisper";
      text = text.replace(/^\/(w|ш)\s+/i, "");
    } else if (/^\/(s|к)\s+/i.test(text)) {
      volume = "shout";
      text = text.replace(/^\/(s|к)\s+/i, "");
    }
    if (!text.trim()) throw new Error("Введите реплику");
    void game.playerMessage(text, volume);
    json(response, { ok: true });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/typing") {
    const body = await bodyJson(request);
    game.setTyping(Boolean(body.typing));
    json(response, { ok: true });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/note") {
    const body = await bodyJson(request);
    game.setNote(String(body.npcId), String(body.note ?? ""));
    json(response, { ok: true });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/admin") {
    const body = await bodyJson(request);
    const result = await game.prepareAdminCommand(String(body.text ?? ""));
    if (!result.ok) throw new Error(result.message);
    json(response, result);
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/admin/confirm") {
    const body = await bodyJson(request);
    const result = game.confirmAdminCommand(String(body.confirmationId ?? ""), Boolean(body.accepted));
    if (!result.ok) throw new Error(result.message);
    json(response, result);
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/npc/update") {
    const body = await bodyJson(request);
    game.updateNpc(String(body.npcId), {
      personality: body.personality === undefined ? undefined : String(body.personality),
      speechStyle: body.speechStyle === undefined ? undefined : String(body.speechStyle),
      descriptor: body.descriptor === undefined ? undefined : String(body.descriptor),
      appearance: body.appearance === undefined ? undefined : String(body.appearance),
      activity: body.activity === undefined ? undefined : String(body.activity),
    });
    json(response, { ok: true });
    return;
  }
  if (request.method === "GET") {
    serveStatic(url.pathname, response);
    return;
  }
  response.writeHead(404).end();
}

function serveStatic(pathname: string, response: ServerResponse): void {
  const requested = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const filename = path.resolve(publicRoot, `.${requested}`);
  if (!filename.startsWith(`${publicRoot}${path.sep}`) || !existsSync(filename) || !statSync(filename).isFile()) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Не найдено");
    return;
  }
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
  };
  response.writeHead(200, { "Content-Type": types[path.extname(filename)] ?? "application/octet-stream" });
  createReadStream(filename).pipe(response);
}

async function bodyJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 100_000) throw new Error("Слишком большой запрос");
  }
  return JSON.parse(text || "{}") as Record<string, unknown>;
}

function json(response: ServerResponse, value: unknown): void {
  response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function parseVolume(value: unknown): Volume {
  return value === "whisper" || value === "shout" ? value : "normal";
}

game.start();
server.listen(config.port, () => {
  console.log(`Novai Engine: http://localhost:${config.port}`);
  console.log(config.apiKey ? `AI: ${config.model}` : "AI: локальный демонстрационный режим (OPENAI_API_KEY не задан)");
});

function shutdown(): void {
  game.stop();
  for (const client of clients) client.end();
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
