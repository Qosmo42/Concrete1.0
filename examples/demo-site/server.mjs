// A tiny demo website with a few deliberate usability and accessibility flaws, so you can try the farm without
// pointing it at a real site:   node examples/demo-site/server.mjs   (then: node bin/farm.mjs check demo)
//
// It also counts the write requests it receives (GET /__stats), which is how the test-suite proves
// that the farm's guard keeps agents from writing to a server.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4173);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml" };

export function createDemoServer() {
  const stats = { writes: 0, reads: 0, logins: 0 };
  return http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/__stats") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify(stats)); }
    // Demo login (account demo@example.com / demo-pass): sets a session cookie. It is the only write that is not counted as a "write".
    if (req.method === "POST" && url.pathname === "/api/login") {
      let raw = ""; req.on("data", (c) => (raw += c));
      return req.on("end", () => {
        let b = {}; try { b = JSON.parse(raw); } catch {}
        stats.logins++;
        res.setHeader("content-type", "application/json");
        if (b.email !== "demo@example.com" || b.password !== "demo-pass") { res.statusCode = 401; return res.end(JSON.stringify({ error: "Wrong email or password." })); }
        res.setHeader("set-cookie", "session=demo; Path=/; HttpOnly; SameSite=Lax");
        res.end(JSON.stringify({ ok: true, token: "demo-token" }));
      });
    }
    if (url.pathname === "/account") {
      if (!/(^|;\s*)session=demo/.test(req.headers.cookie ?? "")) { res.statusCode = 302; res.setHeader("location", "/login"); return res.end(); }
      res.setHeader("content-type", TYPES[".html"]);
      return res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>My recipes — Pocket Recipes (demo)</title><link rel="stylesheet" href="/style.css"></head><body><header><nav><a href="/">Home</a><a href="/account">My recipes</a></nav></header><main><h1>My recipes</h1><p id="who">Signed in as demo@example.com</p><ul><li>Lentil soup</li><li>Pancakes</li></ul></main></body></html>');
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      stats.writes++; // a real server would send an email or create an account here
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ ok: true }));
    }
    stats.reads++;
    let file = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!path.extname(file)) file += ".html";
    const full = path.join(dir, "site", path.normalize(file).replace(/^(\.\.[/\\])+/, ""));
    if (!full.startsWith(path.join(dir, "site")) || !fs.existsSync(full)) { res.statusCode = 404; res.setHeader("content-type", "text/html"); return res.end("<h1>Page not found</h1>"); }
    res.setHeader("content-type", TYPES[path.extname(full)] ?? "application/octet-stream");
    fs.createReadStream(full).pipe(res);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createDemoServer().listen(port, () => console.log(`Demo site on http://localhost:${port}  (Ctrl+C to stop)`));
}
