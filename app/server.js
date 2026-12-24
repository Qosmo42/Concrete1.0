// Tiny local web server, used by both the desktop app (app/main.js) and the browser mode (app/serve.js).
// It serves the app, lists the effect files and tells the page when an effect file changes (live reload).
// It only listens on 127.0.0.1 and only serves files from the folders listed in PUBLIC.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EFFECTS_DIR = path.join(ROOT, "effects");
const PUBLIC = ["src", "effects", "config"];
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

/** All effect files in /effects. Files starting with "_" (like the template) are skipped. */
export function listEffects() {
  return fs
    .readdirSync(EFFECTS_DIR)
    .filter((f) => f.endsWith(".js") && !f.startsWith("_"))
    .sort()
    .map((f) => ({ id: f.slice(0, -3), url: `/effects/${f}`, version: Math.round(fs.statSync(path.join(EFFECTS_DIR, f)).mtimeMs) }));
}

export function startServer({ port = 0, settingsFile = path.join(ROOT, "settings.json") } = {}) {
  const listeners = new Set();
  const send = (event, data) => {
    for (const res of listeners) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  // Live reload: when an effect file is added, saved or deleted, the page reloads the effect list.
  let timer = null;
  // If watching is not possible (read-only or unusual folder), the server still works, just without live reload.
  let watcher = null;
  try {
    watcher = fs.watch(EFFECTS_DIR, () => {
      clearTimeout(timer);
      timer = setTimeout(() => send("effects", listEffects()), 120);
    });
    watcher.on("error", () => {});
  } catch {
    watcher = null;
  }

  const json = (res, code, body) => {
    res.writeHead(code, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    let p;
    try {
      p = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    } catch {
      res.writeHead(400);
      return res.end("bad request");
    }

    if (p === "/api/effects") return json(res, 200, listEffects());

    if (p === "/api/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
      res.write(": connected\n\n");
      listeners.add(res);
      req.on("close", () => listeners.delete(res));
      return;
    }

    if (p === "/api/settings") {
      if (req.method === "GET") {
        try {
          return json(res, 200, JSON.parse(fs.readFileSync(settingsFile, "utf8")));
        } catch {
          return json(res, 200, {});
        }
      }
      if (req.method === "PUT") {
        let body = "";
        req.on("data", (c) => {
          body += c;
          if (body.length > 200_000) req.destroy();
        });
        req.on("end", () => {
          try {
            const data = JSON.parse(body);
            fs.writeFileSync(settingsFile, JSON.stringify(data, null, 2) + "\n");
            json(res, 200, { ok: true });
          } catch {
            json(res, 400, { error: "settings must be valid JSON" });
          }
        });
        return;
      }
    }

    // static files
    const rel = p === "/" ? "src/index.html" : p.replace(/^\/+/, "");
    const file = path.resolve(ROOT, rel);
    const inside = PUBLIC.some((dir) => file.startsWith(path.join(ROOT, dir) + path.sep));
    if (!inside || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      return res.end("not found");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(file).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        close() {
          watcher?.close();
          for (const res of listeners) res.end();
          server.close();
        },
      });
    });
  });
}
