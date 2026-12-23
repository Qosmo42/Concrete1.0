import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { once } from "node:events";
import { getEncoding } from "js-tiktoken";
import { CodeAtlas } from "../dist/index.js";

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "edit-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const write = (file, src) => fs.writeFileSync(path.join(root, file), src);
  write("use-cart.ts", "export function useCart(){return {total:1}}");
  write("index.ts", "export {other} from './other'");
  write("other.ts", "export const other=true");
  write("types.ts", "export type Currency='USD'");
  write("routes.ts", "export const routes=[]");
  write("use-cart.test.ts", "export const example=42");
  write(
    "checkout.ts",
    "import {useCart as cart} from './use-cart'\nexport function Checkout(){\n const {total}=cart();\n" +
      "\n".repeat(12) +
      " const duplicate={\n amount:total,\n };\n return duplicate;\n}",
  );
  return { root, write };
}
test("edit follows aliases, returned values, and predicts nearby files within budget", async (t) => {
  const { root, write } = fixture(t);
  const a = CodeAtlas.open({ root });
  const opts = { query: "useCart", session: "experiment" };
  const first = await a.edit(opts);
  assert.match(first, /amount:total/);
  assert.match(first, /useCart as cart/);
  for (const name of ["index.ts", "types.ts", "use-cart.test.ts", "routes.ts"])
    assert.ok(first.includes(name), first);
  assert.equal(await a.edit(opts), "No new lines.");
  const enc = getEncoding("cl100k_base");
  for (const maxTokens of [1, 18, 57, 100, 250])
    assert.ok(
      enc.encode(await a.edit({ query: "useCart", maxTokens })).length <=
        maxTokens,
    );
  write(
    "checkout.ts",
    "import {useCart} from './use-cart'\nexport const updated=useCart()",
  );
  a.update();
  assert.match(await a.edit(opts), /updated/);
  assert.equal(
    a.references("use-cart.ts", "useCart").filter((r) => r.kind === "use")[0]
      .line,
    2,
  );
});
test("resolution cache invalidates inherited configuration and avoids loading TS on warm maps", (t) => {
  const { root, write } = fixture(t);
  write("tsconfig.json", '{"extends":"./base.json"}');
  write("base.json", '{"compilerOptions":{"paths":{"@item":["./other"]}}}');
  write("alias.ts", "import '@item'");
  const a = CodeAtlas.open({ root });
  assert.equal(a.dependencies("alias.ts")[0].file, "other.ts");
  const code =
    'const {CodeAtlas}=require("./dist/index.js");CodeAtlas.open({root:process.argv[1]}).map();console.log(Boolean(require.cache[require.resolve("typescript")]))';
  assert.equal(
    execFileSync(process.execPath, ["-e", code, root], {
      encoding: "utf8",
    }).trim(),
    "false",
  );
  write("base.json", '{"compilerOptions":{"paths":{"@item":["./use-cart"]}}}');
  a.update();
  assert.equal(a.dependencies("alias.ts")[0].file, "use-cart.ts");
});
test(
  "daemon reuses the project and refreshes changed sources",
  { timeout: 20000 },
  async (t) => {
    const { root, write } = fixture(t);
    const args = ["dist/cli.js", "--root", root];
    const child = spawn(process.execPath, [...args, "daemon"]);
    let stderr = "";
    child.stderr.on("data", (s) => (stderr += s));
    t.after(() => child.kill());
    const ready = await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit"),
    ]);
    if (stderr.includes("listen EPERM"))
      return t.skip("Sandbox prohibits Unix sockets");
    assert.match(String(ready[0]), /ready/, stderr);
    const read = () =>
      execFileSync(process.execPath, [...args, "edit", "useCart", "--daemon"], {
        encoding: "utf8",
        timeout: 8000,
      });
    assert.match(read(), /total:1/);
    write("use-cart.ts", "export function useCart(){return {total:2}}");
    assert.match(read(), /total:2/);
    child.kill();
    await once(child, "exit");
  },
);
test(
  "agent mode falls back when disabled and reuses a single local socket",
  { timeout: 30000 },
  async (t) => {
    const { root, write } = fixture(t);
    const run = (enabled) => {
      const result = spawnSync(
        process.execPath,
        ["dist/cli.js", "--root", root, "edit", "useCart", "--auto-daemon"],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            CODEX_THREAD_ID: "", // Compare full output across transports.
            CODEATLAS_DAEMON: enabled,
            CODEATLAS_TRACE: "1",
          },
          timeout: 15000,
        },
      );
      assert.equal(result.status, 0, result.stderr);
      return result;
    };
    const local = run("0");
    assert.match(local.stderr, /transport=local/);
    const first = run("1");
    assert.equal(first.stdout, local.stdout);
    if (
      first.stderr.includes("transport=local") &&
      process.env.REQUIRE_SOCKET !== "1"
    )
      return t.skip("No socket available");
    assert.match(first.stderr, /transport=daemon/);
    const socket = path.join(root, ".codeatlas/edit.sock");
    const files = first.stderr.includes("channel=files");
    if (process.env.REQUIRE_SOCKET === "1") assert.equal(files, false);
    const inode = () =>
      process.platform === "win32" || files ? null : fs.statSync(socket).ino;
    const before = inode();
    write("use-cart.ts", "export function useCart(){return {total:9}}");
    const worker = Number(first.stderr.match(/worker=([0-9]+)/)?.[1]);
    assert.ok(worker > 1);
    try {
      const next = run("1");
      assert.match(next.stdout, /total:9/);
      assert.match(next.stderr, /transport=daemon/);
      assert.equal(inode(), before);
      assert.match(first.stderr, /sequence=1/);
      assert.match(next.stderr, /sequence=2/);
      assert.equal(worker, Number(next.stderr.match(/worker=([0-9]+)/)?.[1]));
    } finally {
      // The fixture's detached worker locks its working directory on Windows.
      process.kill(worker, "SIGTERM");
    }
  },
);
test(
  "automatic requests preserve non-socket files and fall back safely",
  { skip: process.platform === "win32" },
  (t) => {
    const { root } = fixture(t);
    const dir = path.join(root, ".codeatlas");
    fs.mkdirSync(dir);
    const file = path.join(dir, "edit.sock");
    fs.writeFileSync(file, "untouched");
    const result = spawnSync(
      process.execPath,
      ["dist/cli.js", "--root", root, "edit", "useCart", "--auto-daemon"],
      {
        encoding: "utf8",
        env: { ...process.env, CODEATLAS_TRACE: "1", CODEATLAS_DAEMON: "1" },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /transport=local/);
    assert.match(result.stdout, /total:1/);
    assert.equal(fs.readFileSync(file, "utf8"), "untouched");
  },
);
test(
  "daemon exits on idle and removes the socket",
  { timeout: 10000 },
  async (t) => {
    const { root } = fixture(t);
    const child = spawn(process.execPath, [
      "dist/cli.js",
      "--root",
      root,
      "daemon",
      "--idle",
      "1",
    ]);
    t.after(() => child.kill());
    let errors = "";
    child.stderr.on("data", (s) => (errors += s));
    const [status] = await once(child, "exit");
    if (errors.includes("listen EPERM") && process.env.REQUIRE_SOCKET !== "1")
      return t.skip("Sandbox prohibits sockets");
    assert.equal(status, 0, errors);
    assert.ok(!fs.existsSync(path.join(root, ".codeatlas/edit.sock")));
    assert.equal(
      fs
        .readdirSync(path.join(root, ".codeatlas"))
        .filter((n) => n.startsWith("ipc-")).length,
      0,
    );
  },
);

test(
  "private mailbox isolates simultaneous requests and expires on idle",
  { skip: process.platform === "win32", timeout: 6000 },
  async (t) => {
    const { root } = fixture(t);
    const { exchange, findWorker, listenFiles } =
      await import("../dist/mailbox.js");
    const dir = path.join(root, ".codeatlas");
    fs.mkdirSync(dir);
    const fake = path.join(dir, "ipc-" + "a".repeat(36));
    fs.symlinkSync(root, fake);
    assert.equal(findWorker(root), undefined);
    listenFiles(root, 1, async (text) => "reply " + text);
    const inbox = findWorker(root);
    assert.equal(fs.statSync(inbox).mode & 0o777, 0o700);
    const jobs = ["one", "two", "three"];
    assert.deepEqual(
      await Promise.all(jobs.map((q) => exchange(inbox, q))),
      jobs.map((q) => "reply " + q),
    );
    assert.deepEqual(fs.readdirSync(inbox), ["ready"]);
    await assert.rejects(exchange(inbox, "a".repeat(33000)), /unavailable/);
    await new Promise((resolve) => setTimeout(resolve, 1300));
    assert.equal(findWorker(root), undefined);
    assert.ok(!fs.existsSync(inbox));
    assert.ok(fs.lstatSync(fake).isSymbolicLink());
  },
);

test("edit sessions retain shifted lines and expose insertions, reversions and deletions", async (t) => {
  const { root, write } = fixture(t);
  const source =
    "export function subtotal(){\n const base = 1;\n const tax = 2;\n const due = base + tax;\n return due;\n}";
  write("total.ts", source);
  const a = CodeAtlas.open({ root });
  const opts = { query: "subtotal", session: "calculation" };
  assert.match(await a.edit(opts), /return due/);
  for (const [text, expected] of [
    [source.replace(" const tax", " const tip = 4;\n const tax"), /tip = 4/],
    [source, /base = 1;\n const tax = 2/],
    [source.replace("tax = 2", "tax = 5"), /tax = 5/],
    [source, /tax = 2/],
  ]) {
    write("total.ts", text);
    a.update();
    const delta = await a.edit(opts);
    assert.match(delta, expected);
    assert.doesNotMatch(delta, /return due/);
    assert.equal(await a.edit(opts), "No new lines.");
  }
  assert.match(await a.edit({ ...opts, session: "other" }), /return due/);
});

test("automatic edit sessions follow Codex thread boundaries and explicit overrides", (t) => {
  const { root } = fixture(t);
  const run = (thread, ...flags) =>
    execFileSync(
      process.execPath,
      [
        "dist/cli.js",
        "--root",
        root,
        "edit",
        "useCart",
        "--auto-daemon",
        ...flags,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, CODEATLAS_DAEMON: "0", CODEX_THREAD_ID: thread },
      },
    );
  assert.match(run("a"), /useCart/);
  assert.equal(run("a"), "No new lines.");
  assert.match(run("b"), /useCart/);
  assert.match(run("b", "--session", "explicit"), /useCart/);
  assert.equal(run("a", "--session", "explicit"), "No new lines.");
  assert.match(run(""), /useCart/);
  assert.match(run(""), /useCart/);
});

test("session windows distinguish repeated blocks and keep source out of the seen file", async (t) => {
  const { root, write } = fixture(t);
  const block = "  value += 1;\n".repeat(7);
  write(
    "repeat.ts",
    "export function computeRepeated(value: number){\n" +
      block +
      "  return value;\n}",
  );
  const a = CodeAtlas.open({ root });
  const options = { query: "computeRepeated", session: "private-session-name" };
  const text = await a.edit(options);
  assert.equal(text.match(/value \+= 1/g)?.length, 7);
  assert.equal(await a.edit(options), "No new lines.");
  const dir = path.join(root, ".codeatlas");
  const files = fs.readdirSync(dir).filter((name) => name.startsWith("seen-"));
  assert.equal(files.length, 1);
  assert.doesNotMatch(
    files[0] + fs.readFileSync(path.join(dir, files[0]), "utf8"),
    /private-session-name|computeRepeated|repeat\.ts/,
  );
});

test("session edits promote close matches and suppress weak alternatives on follow-ups", async (t) => {
  const { root, write } = fixture(t);
  for (const name of ["North", "South", "West"])
    write(name + ".ts", "export const " + name + "Basket = 42;");
  const a = CodeAtlas.open({ root });
  const search = a.search.bind(a);
  a.search = (query, mode) =>
    query === "basket checkout"
      ? ["North", "South", "West"].map((name, i) => ({
          ...search(name + "Basket").find((r) => r.file === name + ".ts"),
          score: [100, 90, 60][i],
        }))
      : search(query, mode);
  const options = { session: "order", query: "basket checkout" };
  await a.edit({ query: "SouthBasket", session: options.session });
  write("South.ts", "export const SouthBasket = 54;");
  a.update();
  const output = await a.edit(options);
  assert.match(output, /SouthBasket = 54/);
  assert.ok(output.indexOf("South.ts") < output.indexOf("North.ts"), output);
  assert.doesNotMatch(output, /West.ts/);
  assert.match(
    await a.edit({ ...options, session: "unrelated" }),
    /^\/\/ ambiguous[^\n]*\n\/\/ North.ts/,
  );
});

test("adaptive edit budget shrinks with overlap but a manual budget stays fixed", async (t) => {
  const { root, write } = fixture(t);
  const lines = Array.from(
    { length: 45 },
    (_, i) => "const total" + i + " = " + i + ";",
  );
  write(
    "bill.ts",
    ["export function bill(){", ...lines, "return total1;", "}"].join("\n"),
  );
  const a = CodeAtlas.open({ root });
  for (const session of ["auto", "fixed"])
    await a.edit({ query: "bill", session });
  write(
    "bill.ts",
    [
      "export function bill(){",
      ...lines.slice(0, 32),
      ...lines
        .slice(32)
        .map((s, i) => s + " // " + "many words ".repeat(24) + i),
      "return total1;",
      "}",
    ].join("\n"),
  );
  a.update();
  const enc = getEncoding("cl100k_base");
  const auto = await a.edit({ query: "bill", session: "auto" });
  const fixed = await a.edit({
    query: "bill",
    session: "fixed",
    maxTokens: 900,
  });
  assert.match(auto, /many words/);
  assert.ok(enc.encode(auto).length < 600);
  assert.ok(enc.encode(fixed).length > enc.encode(auto).length);
});
