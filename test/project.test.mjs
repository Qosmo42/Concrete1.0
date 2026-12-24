import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProject, isLocalHost, groupLabel, validateProject, initProject } from "../src/project.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARCH = 'export const archetypes = [{ id:"a", group:"g", label:"A", fit:"primario", count:1, age:[20,30], langs:{en:1}, devices:{desktop:1}, tech:[1,2], patience:[1,2], a11yOk:false, arrival:["x"], goals:["x"], concerns:["x"], background:["x"], quirk:["x"] }];';

function tmpProject(cfg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "farm-proj-"));
  fs.writeFileSync(path.join(dir, "project.json"), JSON.stringify(cfg));
  fs.writeFileSync(path.join(dir, "archetypes.mjs"), ARCH);
  return dir;
}

test("a project can live anywhere and is found by path", async () => {
  const dir = tmpProject({ name: "T", baseUrl: "http://localhost:3000" });
  const { project } = await loadProject(root, dir);
  assert.equal(project.id, path.basename(dir));
  assert.equal(project.language, "en");
  assert.equal(project.writes, "simulate", "writes are simulated unless you opt out");
  assert.deepEqual(project.allowedOrigins, ["http://localhost:3000"]);
});

test("${ENV} substitution with defaults, and a clear error when missing", async () => {
  const dir = tmpProject({ name: "T", baseUrl: "${FARM_TEST_URL:-http://localhost:1234}", note: "${FARM_TEST_MISSING}" });
  await assert.rejects(loadProject(root, dir, {}), /FARM_TEST_MISSING is not set/);
  const ok = tmpProject({ name: "T", baseUrl: "${FARM_TEST_URL:-http://localhost:1234}" });
  assert.equal((await loadProject(root, ok, {})).project.baseUrl, "http://localhost:1234");
  assert.equal((await loadProject(root, ok, { FARM_TEST_URL: "http://localhost:9" })).project.baseUrl, "http://localhost:9");
});

test("a non-local site is refused unless ownership is confirmed", async () => {
  const dir = tmpProject({ name: "T", baseUrl: "https://example.org" });
  await assert.rejects(loadProject(root, dir), /only run it against sites you own/);
  const ok = tmpProject({ name: "T", baseUrl: "https://example.org", ownershipConfirmed: true });
  assert.equal((await loadProject(root, ok)).project.baseUrl, "https://example.org");
});

test("isLocalHost", () => {
  for (const h of ["localhost", "127.0.0.1", "[::1]", "app.localhost", "192.168.1.5", "10.0.0.2", "172.20.1.1", "shop.test"]) assert.ok(isLocalHost(h), h);
  for (const h of ["example.org", "8.8.8.8", "172.32.0.1"]) assert.ok(!isLocalHost(h), h);
});

test("validation reports every problem at once", () => {
  assert.throws(() => validateProject({ language: "english", writes: "yes" }), (e) => /"name" is required/.test(e.message) && /"baseUrl"/.test(e.message) && /"language"/.test(e.message) && /"writes"/.test(e.message));
});

test("group labels: string, per-language object, or readable fallback", () => {
  const p = { groups: { a: "Alpha", b: { en: "Bee", es: "Abeja" } } };
  assert.equal(groupLabel(p, "a"), "Alpha");
  assert.equal(groupLabel(p, "b", "es"), "Abeja");
  assert.equal(groupLabel(p, "some-group"), "Some group");
});

test("init scaffolds a runnable project from the example", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "farm-root-"));
  fs.cpSync(path.join(root, "examples"), path.join(tmpRoot, "examples"), { recursive: true });
  const dir = initProject(tmpRoot, "my-site");
  assert.ok(fs.existsSync(path.join(dir, "archetypes.mjs")));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8")).id, "my-site");
  assert.throws(() => initProject(tmpRoot, "my-site"), /already exists/);
  assert.throws(() => initProject(tmpRoot, "../evil"), /may only contain/);
  const elsewhere = initProject(tmpRoot, "other", { dir: path.join(tmpRoot, "my-repo", "farm") });
  assert.equal(elsewhere, path.join(tmpRoot, "my-repo", "farm", "other"));
  assert.ok(fs.existsSync(path.join(elsewhere, "project.json")));
});
