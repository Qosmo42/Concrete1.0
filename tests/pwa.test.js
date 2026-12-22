import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const sw = readFileSync(new URL("sw.js", root), "utf8");
const shell = JSON.parse(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1].replace(/,\s*\]/, "]"));

test("every app file is saved for offline use, and every saved file exists", () => {
  for (const f of readdirSync(new URL("js/", root))) assert.ok(shell.includes(`/js/${f}`), `sw.js SHELL is missing /js/${f}`);
  for (const p of shell) if (p !== "/") assert.ok(existsSync(new URL(p.slice(1), root)), `${p} is listed but missing`);
});

test("the manifest has what browsers need to offer 'Install'", () => {
  const m = JSON.parse(readFileSync(new URL("manifest.webmanifest", root), "utf8"));
  assert.equal(m.display, "standalone");
  assert.ok(m.icons.some((i) => i.sizes === "192x192") && m.icons.some((i) => i.sizes === "512x512"));
  assert.ok(!shell.some((p) => p.startsWith("/api")), "the API must never be pre-cached");
});
