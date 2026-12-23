import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-pack-"));
const run = (bin, args, cwd = dir) =>
  execFileSync(bin, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
const install = (...files) =>
  run("npm", [
    "install",
    "--prefer-offline",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    ...files,
  ]);
const cli = (...args) =>
  run(path.join(dir, "node_modules/.bin/codeatlas"), args);
try {
  const [core, mcp, embeddings] = [
    ".",
    "packages/mcp",
    "packages/embeddings",
  ].map((folder) => {
    const [pack] = JSON.parse(
      run(
        "npm",
        ["pack", "--json", "--ignore-scripts", "--pack-destination", dir],
        folder,
      ),
    );
    console.log(pack.name, pack.version, pack.size, "bytes");
    return "./" + pack.filename;
  });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    '{"private":true,"type":"module"}',
  );
  fs.writeFileSync(
    path.join(dir, "sample.ts"),
    "export const sampleCode = true",
  );
  install(core);
  const has = (name) => fs.existsSync(path.join(dir, "node_modules", name));
  for (const dep of [
    "@modelcontextprotocol/sdk",
    "@huggingface/transformers",
    "onnxruntime-node",
    "onnxruntime-web",
  ])
    assert.equal(has(dep), false, dep);
  console.log(run("du", ["-sh", "node_modules"]).trim(), "CLI only");
  const installed = path.join(dir, "node_modules/@internet-kid/codeatlas");
  const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(cli("--version").trim(), manifest.version);
  for (const file of ["README.md", "LICENSE"])
    assert.deepEqual(
      fs.readFileSync(path.join(installed, file)),
      fs.readFileSync(file),
    );
  cli("setup", "--agents", "all");
  assert.match(
    fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"),
    /node_modules\/@internet-kid\/codeatlas\/dist\/cli.js edit/,
  );
  assert.match(cli("setup", "--agents", "all"), /Unchanged/);
  cli("setup", "--remove");
  assert.ok(!fs.existsSync(path.join(dir, "AGENTS.md")));
  assert.match(cli("sampleCode"), /sampleCode = true/);
  assert.match(cli("context", "sampleCode"), /sampleCode = true/);
  assert.throws(() => cli("mcp"), /Optional package missing.*codeatlas-mcp/);
  assert.throws(
    () => cli("search", "test", "--mode", "hybrid"),
    /Optional package missing.*codeatlas-embeddings/,
  );
  install(mcp);
  assert.ok(has("@modelcontextprotocol/sdk") && !has("onnxruntime-node"));
  run("node", [
    "--input-type=module",
    "-e",
    "await import('@internet-kid/codeatlas-mcp')",
  ]);
  install(embeddings);
  assert.ok(has("@huggingface/transformers"));
  run("node", [
    "--input-type=module",
    "-e",
    "await import('@internet-kid/codeatlas-embeddings')",
  ]);
  console.log("CLI, MCP and embeddings packages verified");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
