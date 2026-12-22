// Capture a fixed number of screenshot frames per step, so two sessions stay in sync.
// usage: node frames.mjs three|ui SESSION_DIR OUT_DIR
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const [kind, dir, outDir] = process.argv.slice(2);
const root = path.resolve(dir);
fs.mkdirSync(outDir, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": types[path.extname(p)] || "application/octet-stream" });
  res.end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let page, n = 0;
const open = async (step, vp = { width: 960, height: 600 }) => {
  if (page) await page.context().close();
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  page = await ctx.newPage();
  await page.goto(`${base}/step${step}/index.html`);
  await page.waitForTimeout(2500); // let the scene compile and draw before the first frame
};
const caption = (text) => page.evaluate((t) => {
  let el = document.getElementById("__cap");
  if (!el) {
    el = document.createElement("div");
    el.id = "__cap";
    el.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:2147483647;background:rgba(0,0,0,.72);color:#fff;font:600 18px/1.3 sans-serif;padding:6px 12px;border-radius:6px;pointer-events:none";
    document.body.appendChild(el);
  }
  el.textContent = t;
}, text);
const shoot = async (count, each) => {
  for (let i = 0; i < count; i++) {
    if (each) await each(i);
    await page.waitForTimeout(80);
    await page.screenshot({ path: path.join(outDir, `f${String(n++).padStart(4, "0")}.png`) });
  }
};
const toggle = async (re) => { const b = page.getByRole("button", { name: re }).first(); if (await b.count()) await b.click({ timeout: 2000 }).catch(() => {}); };

if (kind === "three") {
  await open(1); await caption("Turn 1: build the island"); await shoot(36);
  await open(2); await caption("Turn 2: animate + day/night"); await shoot(30);
  await toggle(/day|night/i); await page.waitForTimeout(500); await caption("Turn 2: night"); await shoot(36);
  await open(3); await caption("Turn 3: orbit controls"); await page.mouse.move(480, 300); await page.mouse.down();
  await shoot(48, async (i) => page.mouse.move(480 - i * 7, 300 + Math.sin(i / 7) * 40));
  await page.mouse.up(); await shoot(6);
} else {
  await open(1); await caption("Turn 1: dashboard"); await shoot(30);
  await open(2); await caption("Turn 2: dark mode + chart"); await shoot(24);
  await toggle(/dark/i); await page.waitForTimeout(400); await caption("Turn 2: dark mode"); await shoot(30);
  await open(3, { width: 390, height: 600 }); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(800);
  await caption("Turn 3: 390 px phone"); await shoot(48, async () => page.mouse.wheel(0, 70));
}
await browser.close();
server.close();
console.log(outDir, n, "frames");
