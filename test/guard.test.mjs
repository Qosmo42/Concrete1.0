import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { installGuard } from "../src/guard.mjs";
import { startDemoSite } from "./helpers.mjs";

async function withPage(project, fn) {
  const site = await startDemoSite();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const events = [];
    const p = { baseUrl: site.url, allowedOrigins: [site.url], ...project };
    await installGuard(context, p, process.cwd(), events);
    const page = await context.newPage();
    await page.goto(site.url + "/signup");
    await fn({ page, events, site });
  } finally { await browser.close(); await site.close(); }
}
const post = (page, url, body = {}) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, text: await r.text() }; }, [url, body]);

test("writes never reach the server by default and the answer is simulated", async () => {
  await withPage({}, async ({ page, events, site }) => {
    const r = await post(page, "/api/signup", { email: "a@example.com", password: "secret-123" });
    assert.equal(r.status, 200);
    assert.deepEqual(await site.stats().then((s) => s.writes), 0);
    const ev = events.find((e) => e.kind === "simulado");
    assert.equal(ev.source, "default");
    assert.equal(ev.payload.password, "***", "passwords are not kept in the report data");
  });
});

test("declarative rules answer with the configured response", async () => {
  await withPage({ simulate: [{ method: "POST", pathRegex: "^/api/signup$", status: 418, json: { teapot: true } }] }, async ({ page, events, site }) => {
    const r = await post(page, "/api/signup");
    assert.equal(r.status, 418);
    assert.equal(JSON.parse(r.text).teapot, true);
    assert.equal((await site.stats()).writes, 0);
    assert.equal(events.find((e) => e.kind === "simulado").source, "rule");
  });
});

test("allowWritePaths lets harmless writes through, writes: allow lets everything through", async () => {
  await withPage({ allowWritePaths: ["^/api/search"] }, async ({ page, site }) => {
    await post(page, "/api/search");
    await post(page, "/api/other");
    assert.equal((await site.stats()).writes, 1);
  });
  await withPage({ writes: "allow" }, async ({ page, site }) => {
    await post(page, "/api/other");
    assert.equal((await site.stats()).writes, 1);
  });
});

test("requests to other origins are blocked", async () => {
  await withPage({}, async ({ page, events }) => {
    const failed = await page.evaluate(() => fetch("https://example.org/").then(() => false, () => true));
    assert.ok(failed);
    assert.equal(events.find((e) => e.kind === "bloqueado-externo")?.url.startsWith("https://example.org"), true);
  });
});
