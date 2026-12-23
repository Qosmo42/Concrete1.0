import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getEncoding } from "js-tiktoken";
import { CodeAtlas } from "../dist/index.js";
const [id, root] = process.argv.slice(2);
const tasks = JSON.parse(
  fs.readFileSync(new URL("./tasks.json", import.meta.url), "utf8"),
)[id];
if (!Array.isArray(tasks) || !root)
  throw Error("Expected <infra|conduit|redux> <root>");
const enc = getEncoding("cl100k_base");
const count = (s) => enc.encode(s, [], []).length;
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-bench-"));
try {
  const atlas = CodeAtlas.open({ root, cacheDir });
  const files = new Set(atlas.map().map((e) => e.file));
  const rows = tasks.map(([query, target, ...markers]) => {
    if (!files.has(target)) throw Error("Missing file: " + target);
    const full = fs.readFileSync(path.join(root, target), "utf8");
    if (!markers.every((m) => full.includes(m)))
      throw Error("Outdated markers: " + target);
    const context = atlas.getContext({
      query,
      mode: "task",
      adaptive: false,
      depth: 2,
      maxTokens: 2000,
    });
    const relevant = context
      .split(/\n\n(?=\/\/ .+:\d+)/)
      .filter((section) => section.startsWith("// " + target + ":"))
      .join("\n");
    const ok = markers.every((m) => relevant.includes(m));
    const baseline = count(full),
      tokens = count(context);
    return {
      query,
      ok,
      baseline,
      tokens,
      saved: ok ? baseline - tokens : null,
    };
  });
  console.table(rows);
  const baseline = rows.reduce((n, r) => n + r.baseline, 0),
    tokens = rows.reduce((n, r) => n + r.tokens, 0);
  const hits = rows.filter((r) => r.ok).length;
  console.log({
    files: files.size,
    hits,
    total: rows.length,
    baseline,
    tokens,
    savedPercent:
      hits === rows.length ? +(100 * (1 - tokens / baseline)).toFixed(1) : null,
  });
  if (hits !== rows.length) process.exitCode = 1;
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
