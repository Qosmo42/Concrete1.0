import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, out, width = "900", height = "1500"] = process.argv.slice(2);
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), "shoot-"));
spawn(EDGE, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, ...(process.env.SHOOT_GL ?? "--use-angle=swiftshader --enable-unsafe-swiftshader").split(" "), `--window-size=${width},${height}`, ...(process.env.SHOOT_FLAGS ?? "").split(" ").filter(Boolean), "about:blank"]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((entry) => entry.type === "page"); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) { pending.get(message.id)(message.result); pending.delete(message.id); }
  if (message.method === "Runtime.consoleAPICalled") console.log("console:", message.params.args.map((arg) => arg.value ?? arg.description).join(" "));
  if (message.method === "Runtime.exceptionThrown") console.log("error:", message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
await send("Runtime.enable");
await send("Page.enable");
await send("Page.navigate", { url });
let ready = false;
for (let i = 0; i < 120 && !ready; i++) {
  await sleep(500);
  const answer = await send("Runtime.evaluate", { expression: "document.body && document.body.dataset.ready" });
  ready = answer?.result?.value === "yes";
}
await sleep(Number(process.env.SHOOT_WAIT ?? 300));
const fps = await send("Runtime.evaluate", { expression: "document.body.dataset.fps || ''" });
if (fps?.result?.value) console.log("fps", fps.result.value);
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(out, Buffer.from(shot.data, "base64"));
console.log(ready ? "ready" : "timed out", out);
ws.close();
const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const root = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve) => root.addEventListener("open", resolve));
const closed = new Promise((resolve) => root.addEventListener("close", resolve));
root.send(JSON.stringify({ id: 1, method: "Browser.close" }));
await closed;
let removed = false;
for (let tries = 60; tries > 0 && !removed; tries--) {
  try {
    rmSync(profile, { recursive: true, force: true });
    removed = true;
  } catch {
    await sleep(500);
  }
}
if (!removed) console.log("left behind:", profile);