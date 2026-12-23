import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { getEncoding } from "js-tiktoken";
import { CodeAtlas } from "../dist/index.js";
import { viewFiles, planViews } from "../dist/views.js";

const enc = getEncoding("cl100k_base");
const count = (s) => enc.encode(s, [], []).length;
const files = ["CartPanel.tsx", "InvoicePanel.tsx", "OrderPanel.tsx"];
const query = "Cart panel, invoice panel and order panel actions";
const fixture = (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "views-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(file, label = "Save", large = false) {
    const name = path.basename(file, ".tsx");
    const padding = large
      ? Array.from(
          { length: 60 },
          (_, i) => "const example" + i + " = " + i + ";",
        ).join("\n")
      : "";
    fs.writeFileSync(
      path.join(root, file),
      padding +
        "\nexport function " +
        name +
        '(){\n  const save = () => true;\n  return <button\n    type="button"\n    onClick={save}\n  >' +
        label +
        " " +
        name +
        "</button>;\n}\n",
    );
  }
  for (const file of files) write(file);
  return { root, write };
};

test("coordinated views get complete functions, preserve exact paths and use isolated deltas", async (t) => {
  const { root, write } = fixture(t);
  const a = CodeAtlas.open({ root });
  const opts = { query, session: "test" };
  const result = await a.edit(opts);
  for (const file of files) {
    assert.ok(result.includes(file), result);
    assert.ok(
      result.includes(fs.readFileSync(path.join(root, file), "utf8").trim()),
      result,
    );
  }
  assert.equal(await a.edit(opts), "No new lines.");
  write(files[1], "Submit");
  a.update();
  const delta = await a.edit(opts);
  assert.match(
    delta,
    /<button\n[^]*onClick=\{save\}[^]*Submit InvoicePanel<\/button>/,
  );
  assert.doesNotMatch(delta, /CartPanel|OrderPanel/);
  assert.equal(await a.edit(opts), "No new lines.");
  assert.doesNotMatch(
    await a.edit({ query: files[0] }),
    /InvoicePanel|OrderPanel/,
  );
  assert.match(
    await a.edit({ query: "CartPanel and OrderPanel actions" }),
    /OrderPanel.tsx/,
  );
});

test("a large first view cannot exhaust later reservations, including with manual limits", async (t) => {
  const { root, write } = fixture(t);
  write(files[0], "Confirm", true);
  const a = CodeAtlas.open({ root });
  for (const maxTokens of [1, 10, 75, 260, 650]) {
    const out = await a.edit({ query, maxTokens });
    assert.ok(count(out) <= maxTokens);
    if (maxTokens >= 260)
      for (const file of files)
        assert.ok(out.includes(path.basename(file, ".tsx") + "</button>"), out);
  }
});

test("read risk reflects missing blocks, ordinary modules keep the reference path", () => {
  const rows = files.map((file) => ({ file, hits: [] }));
  assert.deepEqual(viewFiles(query, rows, new Set()), files);
  assert.deepEqual(viewFiles("cart panel", rows, new Set()), []);
  assert.equal(
    planViews(files, query, () => ["export const foo = 1;"], 900, count),
    undefined,
  );
  const get = () => [
    "export function Panel(){",
    "return <button>Save</button>;",
    "}",
  ];
  assert.equal(planViews(files, query, get, 900, count).risk, "low");
  const large = () => [
    "export function Panel(){",
    "const long = '" + "word ".repeat(300) + "';",
    "return <button>Save</button>;",
    "}",
  ];
  assert.equal(planViews(files, query, large, 240, count).risk, "high");
});
