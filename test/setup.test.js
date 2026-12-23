import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { setup } from "../dist/setup.js";
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-setup-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = (name) => path.join(root, name);
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), text);
  };
  const read = (name) => fs.readFileSync(file(name), "utf8");
  const run = (...args) =>
    execFileSync(
      process.execPath,
      ["dist/cli.js", "--root", root, "setup", ...args],
      { encoding: "utf8" },
    );
  return { root, file, write, read, run };
}
const cursor = ".cursor/rules/codeatlas.mdc";
test("setup previews all integrations, updates only managed content and restores existing files", (t) => {
  const { root, write, read, run, file } = fixture(t);
  write("AGENTS.md", "Keep this");
  write("CLAUDE.md", "Project\r\nRules\r\n");
  write("node_modules/@internet-kid/codeatlas/dist/cli.js", "");
  const args = ["--agents", "all"];
  assert.match(run(...args, "--dry-run"), /Would create .cursor/);
  assert.equal(read("AGENTS.md"), "Keep this");
  assert.ok(!fs.existsSync(file(".cursor")));
  run(...args);
  const saved = read("AGENTS.md");
  assert.match(
    saved,
    /node node_modules\/@internet-kid\/codeatlas\/dist\/cli.js edit/,
  );
  for (const name of ["AGENTS.md", "CLAUDE.md", cursor])
    assert.match(read(name), /edit .*--auto-daemon/);
  assert.match(read("CLAUDE.md"), /Rules\r\n<!-- codeatlas:start/);
  assert.match(read(cursor), /^---\n.*\nalwaysApply: true\n---/);
  assert.equal(run(...args).match(/Unchanged/g).length, 3);
  assert.equal(read("AGENTS.md"), saved);
  fs.appendFileSync(file("CLAUDE.md"), "After\r\n");
  run("--remove");
  assert.equal(read("AGENTS.md"), "Keep this");
  assert.equal(read("CLAUDE.md"), "Project\r\nRules\r\nAfter\r\n");
  assert.ok(!fs.existsSync(file(cursor)));
  assert.ok(!fs.existsSync(file(".codeatlas")));
  assert.throws(() => setup(root, { agents: "unknown" }), /Choose/);
});
test("setup detects project markers, respects Codex overrides and preserves empty files", (t) => {
  const { root, write, read, file } = fixture(t);
  write("AGENTS.md", "unmodified");
  write("AGENTS.override.md", "override");
  write("CLAUDE.md", "");
  write(".cursor/settings.json", "{}");
  setup(root, {});
  assert.equal(read("AGENTS.md"), "unmodified");
  assert.match(read("AGENTS.override.md"), /edit/);
  assert.match(read(cursor), /edit/);
  setup(root, { remove: true, agents: "claude" });
  assert.equal(read("CLAUDE.md"), "");
  assert.ok(fs.existsSync(file(cursor)));
});
test("conflicts and symlinks are rejected before other files change", (t) => {
  const { root, write, read, file } = fixture(t);
  write(cursor, "User rule");
  assert.throws(() => setup(root, { agents: "all" }), /unmanaged/);
  assert.ok(!fs.existsSync(file("AGENTS.md")));
  assert.equal(read(cursor), "User rule");
  write("CLAUDE.md", "<!-- codeatlas:start -->");
  assert.throws(() => setup(root, { agents: "codex,claude" }), /markers/);
  fs.symlinkSync(file("CLAUDE.md"), file("AGENTS.md"));
  assert.throws(() => setup(root, { agents: "codex" }), /Unsafe/);
  const child = file("nested");
  fs.mkdirSync(child);
  fs.symlinkSync(root, path.join(child, ".cursor"));
  assert.throws(() => setup(child, { agents: "cursor" }), /Unsafe/);
});
