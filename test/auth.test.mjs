// Logged-in agents: account assignment, config validation and real sign-in against the demo site (free "mock" brain).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assignAccounts, validateAuth } from "../src/auth.mjs";
import { startDemoSite } from "./helpers.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const farm = (args, env) => new Promise((resolve) => execFile(process.execPath, [path.join(root, "bin/farm.mjs"), ...args], { encoding: "utf8", env: { ...process.env, FARM_BACKEND: "mock", ...env } }, (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr })));
const people = (n, archetype = "a") => Array.from({ length: n }, (_, i) => ({ id: `a${i + 1}`, archetype }));

test("accounts are shared out by weight, archetypes can pin one, and some people can stay logged out", () => {
  const project = { auth: { accounts: [{ id: "user", share: 2 }, { id: "admin" }] } };
  const ps = assignAccounts(people(6), project);
  assert.deepEqual(ps.map((p) => p.account), ["user", "user", "admin", "user", "user", "admin"]);
  const pinned = assignAccounts([...people(2, "boss"), ...people(2, "x")], project, [{ id: "boss", account: "admin" }, { id: "guest", account: "none" }]);
  assert.deepEqual(pinned.slice(0, 2).map((p) => p.account), ["admin", "admin"]);
  const anon = assignAccounts(people(10), { auth: { accounts: [{ id: "user" }], anonymousShare: 0.3 } });
  assert.equal(anon.filter((p) => p.account === null).length, 3);
  assert.throws(() => assignAccounts(people(1, "z"), project, [{ id: "z", account: "ghost" }]), /no such id/);
  assert.equal(assignAccounts(people(2), {}).every((p) => p.account === undefined), true, "no auth: nothing changes");
});

test("auth config errors are explained without echoing secrets", () => {
  assert.deepEqual(validateAuth(undefined), []);
  const errs = validateAuth({ accounts: [{ id: "a", username: "u" }, { id: "a", storageState: "s.json" }, { id: "none", storageState: "x" }], anonymousShare: 2 });
  assert.equal(errs.length, 4);
  assert.ok(errs.every((e) => !e.includes('"u"')));
});

function demoProject(site, auth, extra = {}) {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "farm-auth-"));
  fs.cpSync(path.join(root, "examples/demo"), proj, { recursive: true });
  const f = path.join(proj, "project.json");
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), ownershipConfirmed: true, entryPath: "/account", auth, ...extra }));
  return { proj, env: { FARM_BASE_URL: site.url, FARM_RUNS_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "farm-runs-")), DEMO_PASS: "demo-pass", BAD_PASS: "wrong-password-123" } };
}

test("agents start signed in: one real login, then everything they do stays simulated", async () => {
  const site = await startDemoSite();
  const { proj, env } = demoProject(site, { accounts: [{ id: "member", label: "Member", username: "demo@example.com", password: "${DEMO_PASS}" }], login: { path: "/login" }, anonymousShare: 0.5 });
  try {
    const check = await farm(["check", proj], env);
    assert.equal(check.status, 0, check.stdout + check.stderr);
    assert.match(check.stdout, /account "member" signs in/);
    const before = (await site.stats()).logins;
    const run = await farm(["run", proj, "--n", "4", "--concurrency", "2", "--run", "t1"], env);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const stats = await site.stats();
    assert.equal(stats.logins - before, 1, "exactly one login for the whole run");
    assert.equal(stats.writes, 0, "agents never write to the real server");
    const agentsDir = path.join(env.FARM_RUNS_DIR, path.basename(proj), "t1", "agents");
    const results = fs.readdirSync(agentsDir).map((id) => JSON.parse(fs.readFileSync(path.join(agentsDir, id, "result.json"), "utf8")));
    const first = (r) => r.steps[0].path;
    assert.equal(results.filter((r) => r.persona.account === "member").length, 2);
    for (const r of results) assert.equal(first(r), r.persona.account ? "/account" : "/login", `${r.id}: logged-in people reach /account, logged-out ones are sent to /login`);
    const all = fs.readdirSync(path.join(env.FARM_RUNS_DIR, path.basename(proj), "t1"), { recursive: true }).map((f) => path.join(env.FARM_RUNS_DIR, path.basename(proj), "t1", f)).filter((f) => fs.statSync(f).isFile() && /\.(json|log|md|csv)$/.test(f));
    for (const f of all) assert.ok(!fs.readFileSync(f, "utf8").includes("demo-pass"), `${path.basename(f)} must not contain the password`);
  } finally { await site.close(); }
});

test("an API login with a token works too, and a wrong password stops the run before any agent starts", async () => {
  const site = await startDemoSite();
  try {
    const api = demoProject(site, { accounts: [{ id: "api", username: "demo@example.com", password: "${DEMO_PASS}", login: { type: "request", url: "/api/login", json: { email: "{{username}}", password: "{{password}}" }, tokenJsonPath: "token" } }] });
    const ok = await farm(["run", api.proj, "--n", "1", "--run", "t2"], api.env);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    const bad = demoProject(site, { accounts: [{ id: "member", username: "demo@example.com", password: "${BAD_PASS}" }], login: { path: "/login" } });
    const r = await farm(["check", bad.proj], bad.env);
    assert.equal(r.status, 2);
    assert.match(r.stdout + r.stderr, /Login failed for account "member"/);
    assert.ok(!(r.stdout + r.stderr).includes("wrong-password-123"));
    const run = await farm(["run", bad.proj, "--n", "2", "--run", "t3"], bad.env);
    assert.equal(run.status, 2);
    assert.ok(!fs.existsSync(path.join(bad.env.FARM_RUNS_DIR, path.basename(bad.proj), "t3", "agents")) || fs.readdirSync(path.join(bad.env.FARM_RUNS_DIR, path.basename(bad.proj), "t3", "agents")).length === 0);
  } finally { await site.close(); }
});
