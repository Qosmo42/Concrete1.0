import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import ts from "typescript";
import { execFileSync } from "node:child_process";
const [source, dir] = process.argv.slice(2);
const git = (...args) => execFileSync("git", ["-C", source, ...args]);
const revision = git("rev-parse", "HEAD").toString().trim();
assert.equal(
  git("status", "--porcelain").length,
  0,
  "Use clean Infra/ui checkout",
);
const files = git("ls-files", "-z").toString().split("\0").filter(Boolean);
const targets = {
  size: ["src/utils/human-file-size.ts", "src/utils/index.ts"],
  email: ["src/utils/is-valid-email.ts"],
  overflow: ["src/hooks/use-is-text-truncated.ts"],
};
const read = (cwd, name) => fs.readFileSync(path.join(cwd, name), "utf8");
function load(text, react = {}, globals = {}) {
  const { outputText, diagnostics } = ts.transpileModule(text, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    reportDiagnostics: true,
  });
  assert.equal(diagnostics.length, 0);
  const exports = {};
  vm.runInNewContext(
    outputText,
    {
      exports,
      require(name) {
        assert.equal(name, "react");
        return react;
      },
      window: globals,
      ...globals,
    },
    { timeout: 1000 },
  );
  return exports;
}
function verify(task, cwd) {
  const [main, index] = targets[task];
  const text = read(cwd, main);
  if (task === "size") {
    const { humanFileSize: f } = load(text);
    for (const n of [NaN, Infinity, -Infinity]) assert.equal(f(n), "—");
    for (const [args, out] of [
      [[999], "999 B"],
      [[1500], "1.5 KB"],
      [[-1536, false], "-1.5 KiB"],
      [[1000, true, -4], "1 KB"],
      [[1024, false, 22], "1.000000 KiB"],
      [[1000000], "1.0 MB"],
    ])
      assert.equal(f(...args), out);
    assert.match(
      read(cwd, index),
      /export\s*\{\s*humanFileSize\s*\}\s*from\s*["']\.\/human-file-size["']/,
    );
  } else if (task === "email") {
    const { isValidEmail: f } = load(text);
    for (const email of [
      " a.b+1@sub.example.com ",
      "t@x-y.org",
      "Alice@company.io",
    ])
      assert.equal(f(email), true, email);
    for (const email of [
      "a.@x.io",
      ".a@x.io",
      "a..b@x.io",
      "a@x..com",
      "a@-x.co",
      "a@y-.co",
      "a@foo.-bar.net",
      "a@foo.bar-.net",
      "a@x",
      "a b@x.io",
      "",
    ])
      assert.equal(f(email), false, email);
  } else {
    for (const mask of [0, 1, 2, 3]) {
      const el = {
        clientWidth: 8,
        clientHeight: 9,
        scrollWidth: 8,
        scrollHeight: 10,
      };
      let effect, state;
      const observers = [];
      class Observer {
        constructor(cb) {
          this.cb = cb;
          observers.push(this);
        }
        observe(target) {
          assert.equal(target, el);
        }
        disconnect() {
          this.closed = true;
        }
      }
      const globals = {};
      if (mask & 1) globals.ResizeObserver = Observer;
      if (mask & 2) globals.MutationObserver = Observer;
      const react = {
        useRef: () => ({ current: el }),
        useCallback: (f) => f,
        useState: (v) => {
          state = v;
          return [v, (next) => (state = next)];
        },
        useEffect: (f) => (effect = f),
      };
      const api = load(text, react, globals).useIsTextTruncated();
      assert.equal(api.textRef.current, el);
      assert.ok("isTruncated" in api);
      const cleanup = effect();
      assert.equal(state, true);
      assert.equal(observers.length, Object.keys(globals).length);
      for (const o of observers) {
        el.scrollHeight = 9;
        el.scrollWidth = 8;
        o.cb();
        assert.equal(state, false);
        el.scrollWidth = 10;
        o.cb();
        assert.equal(state, true);
      }
      cleanup?.();
      assert.ok(observers.every((o) => o.closed));
    }
  }
}
const rows = [];
for (const task of Object.keys(targets))
  for (const arm of ["plain", "mcp"]) {
    const folder = path.join(dir, task + "-" + arm),
      cwd = path.join(folder, "ui");
    const report = JSON.parse(read(folder, "usage.json"));
    assert.equal(report.revision, revision);
    assert.equal(report.status, 0);
    const changed = files.filter(
      (f) =>
        !fs
          .readFileSync(path.join(cwd, f))
          .equals(fs.readFileSync(path.join(source, f))),
    );
    assert.deepEqual(changed.sort(), [...targets[task]].sort());
    const extras = fs
      .readdirSync(cwd, { recursive: true, withFileTypes: true })
      .filter((e) => !e.isDirectory())
      .map((e) => path.relative(cwd, path.join(e.parentPath, e.name)))
      .filter((f) => !files.includes(f));
    assert.deepEqual(extras, []);
    verify(task, cwd);
    const u = report.usage;
    const valid =
      arm === "plain"
        ? report.tools.length === 0
        : report.tools.some(
            (t) =>
              t.server === "codeatlas" &&
              t.tool === "context" &&
              t.mode === "hybrid" &&
              t.status === "completed" &&
              !t.error,
          );
    rows.push({
      task,
      arm,
      valid,
      input: u.input_tokens,
      cached: u.cached_input_tokens,
      output: u.output_tokens,
      total: u.input_tokens + u.output_tokens,
      uncached: u.input_tokens - u.cached_input_tokens + u.output_tokens,
    });
  }
console.table(rows);
const paired = rows.filter((r) =>
  rows.filter((s) => s.task === r.task).every((s) => s.valid),
);
for (const arm of ["plain", "mcp"]) {
  const sum = (k) =>
    paired.filter((r) => r.arm === arm).reduce((a, r) => a + r[k], 0);
  console.log(
    arm,
    Object.fromEntries(
      ["input", "cached", "output", "total", "uncached"].map((k) => [
        k,
        sum(k),
      ]),
    ),
  );
}
