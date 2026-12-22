// Render and auto-check visual sessions.
// usage: node render_visual.mjs three|ui RESULT_DIR [RESULT_DIR...]
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const kind = process.argv[2];
const dirs = process.argv.slice(3);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };

function serve(root) {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
      if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
        const idx = path.join(p, "index.html");
        if (fs.existsSync(idx)) { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(fs.readFileSync(idx)); }
        res.writeHead(404); return res.end();
      }
      res.writeHead(200, { "Content-Type": types[path.extname(p)] || "application/octet-stream" });
      res.end(fs.readFileSync(p));
    });
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
}

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

async function open(root, viewport) {
  const server = await serve(root);
  const ctx = await browser.newContext({ viewport });
  // Only the local server is reachable.
  await ctx.route("**/*", (r) => (r.request().url().startsWith(`http://127.0.0.1:${server.address().port}/`) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  return { page, ctx, server, errors };
}

async function close(o) { await o.ctx.close(); o.server.close(); }

const clickText = async (page, re) => {
  const el = page.getByRole("button", { name: re }).first();
  if (!(await el.count())) return false;
  await el.click({ timeout: 3000 });
  return true;
};

for (const dir of dirs) {
  const out = path.join(dir, "shots");
  fs.mkdirSync(out, { recursive: true });
  const report = {};
  for (const n of [1, 2, 3]) {
    const step = path.join(dir, `step${n}`);
    if (!fs.existsSync(path.join(step, "index.html"))) { report[`step${n}`] = { missing: true }; continue; }
    const r = {};
    if (kind === "three") {
      const o = await open(step, { width: 1280, height: 800 });
      await o.page.waitForTimeout(3000);
      await o.page.screenshot({ path: `${out}/step${n}.png` });
      if (n >= 2) {
        r.toggle = await clickText(o.page, /day|night/i);
        await o.page.waitForTimeout(1500);
        if (r.toggle) await o.page.screenshot({ path: `${out}/step${n}-night.png` });
      }
      if (n === 3) {
        r.drawCalls = await o.page.evaluate(() => window.renderer?.info?.render?.calls ?? null);
        await o.page.setViewportSize({ width: 900, height: 700 });
        await o.page.waitForTimeout(800);
        r.resized = await o.page.evaluate(() => { const c = document.querySelector("canvas"); return c ? [c.clientWidth, c.clientHeight] : null; });
      }
      r.errors = o.errors;
      await close(o);
    } else {
      const o = await open(step, { width: 1280, height: 800 });
      await o.page.waitForTimeout(800);
      await o.page.screenshot({ path: `${out}/step${n}.png`, fullPage: true });
      if (n >= 2) {
        const before = await o.page.evaluate(() => (s => [s.backgroundColor, s.backgroundImage, s.color].join("|"))(getComputedStyle(document.body)));
        r.toggle = await clickText(o.page, /dark/i);
        await o.page.waitForTimeout(600);
        const after = await o.page.evaluate(() => (s => [s.backgroundColor, s.backgroundImage, s.color].join("|"))(getComputedStyle(document.body)));
        r.themeChanged = r.toggle && before !== after;
        if (r.toggle) await o.page.screenshot({ path: `${out}/step${n}-dark.png`, fullPage: true });
        await o.page.reload();
        await o.page.waitForTimeout(600);
        r.persisted = (await o.page.evaluate(() => (s => [s.backgroundColor, s.backgroundImage, s.color].join("|"))(getComputedStyle(document.body)))) === after && r.themeChanged;
        r.chartSvg = await o.page.evaluate(() => [...document.querySelectorAll("svg")].some((s) => s.querySelector("polyline,path") && s.getBoundingClientRect().width > 200));
      }
      if (n === 3) {
        await o.page.evaluate(() => localStorage.clear());
        await o.page.setViewportSize({ width: 390, height: 844 });
        await o.page.reload();
        await o.page.waitForTimeout(800);
        r.mobileOverflow = await o.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        await o.page.screenshot({ path: `${out}/step3-mobile.png`, fullPage: true });
      }
      r.errors = o.errors;
      await close(o);
    }
    report[`step${n}`] = r;
  }
  fs.writeFileSync(path.join(dir, "render.json"), JSON.stringify(report, null, 1));
  console.log(dir, JSON.stringify(report));
}
await browser.close();
