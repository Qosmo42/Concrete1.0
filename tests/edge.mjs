import { Server } from "node:http";
import { readFileSync, mkdtempSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
const root = mkdtempSync(join(tmpdir(), "briefready-qa-"));
const size = process.argv[2] || "1920";
const mode = process.argv[3] || "test";
process.env.BRIEFREADY_DATA = root;
process.env.PORT = String(16100 + Math.floor(Math.random() * 20000));
delete process.env.GROQ_API_KEY;
let server;
const listen = Server.prototype.listen;
Server.prototype.listen = function () {
  server = this;
  return this;
};
await import("../release/server.mjs");
Server.prototype.listen = listen;
const [handle] = server.listeners("request");
server.removeAllListeners("request");
const passwords = {};
let report;
const token = crypto.randomUUID();
server.on("request", async (req, res) => {
  if (req.url === "/" + token) {
    console.log("Test page loaded");
    const html = readFileSync(
      new URL("./browser.html", import.meta.url),
      "utf8",
    )
      .replace("width:100%;height:100vh", "width:" + size + "px;height:100vh")
      .replace(
        "/*FIXTURES*/",
        "const credentials=" +
          JSON.stringify(passwords) +
          ",mode=" +
          JSON.stringify(mode) +
          ";",
      );
    res.setHeader("content-type", "text/html;charset=utf-8");
    return res.end(html);
  }
  if (req.url === "/results") {
    let b = "";
    for await (const chunk of req) b += chunk;
    report = b;
    console.log(report);
    return res.end("ok");
  }
  // The test page frames the unmodified build on its own isolated server.
  const set = res.setHeader.bind(res);
  res.setHeader = (name, value) =>
    set(
      name,
      name === "Content-Security-Policy"
        ? value.replace("frame-ancestors 'none'", "frame-ancestors 'self'")
        : value,
    );
  await handle(req, res);
});
server.listen(+process.env.PORT, "127.0.0.1");
await once(server, "listening");
const output = resolve("qa-" + mode + "-" + size + ".png");
const start = Date.now();
const edge = spawn(
  process.env.EDGE_PATH ||
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  [
    "--headless",
    "--disable-gpu",
    "--no-first-run",
    "--disable-background-networking",
    "--user-data-dir=" + join(root, "edge"),
    "--window-size=" + size + "," + (Number(size) < 600 ? 920 : 1080),
    "--virtual-time-budget=48000",
    "--screenshot=" + output,
    "http://127.0.0.1:" + process.env.PORT + "/" + token,
  ],
  { windowsHide: true, stdio: "inherit" },
);
const [exit] = await once(edge, "exit");
while (
  Date.now() - start < 35000 &&
  (!existsSync(output) || statSync(output).mtimeMs < start)
)
  await new Promise((r) => setTimeout(r, 200));
server.close();
if (exit || !report?.startsWith("PASS")) process.exitCode = 1;
console.log({ exit, output });
