import { taskSearch } from "../dist/task.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { getEncoding } from "js-tiktoken";
import { CodeAtlas } from "../dist/index.js";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "behavior-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (file, source) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), source);
  };
  write(
    "Flag.tsx",
    `export function Flag({onToggle}) {
  return <input type="checkbox" checked={true} onChange={onToggle}/>
}`,
  );
  write(
    "Bridge.tsx",
    `import {Flag} from './Flag'
export const Bridge=({onSave})=><Flag onToggle={onSave}/>`,
  );
  write("index.ts", "export {Bridge as Box} from './Bridge'");
  const change = (value) =>
    write(
      "Page.tsx",
      `import {Box as Control} from './index'
export function Page() {
  const persist=()=>store(${value})
  return <Control onSave={persist}/>
}`,
    );
  change(1);
  return { a: CodeAtlas.open({ root }), change };
}
test("a control leads to forwarded props, a renamed export and its handler", async (t) => {
  const { a, change } = fixture(t);
  const opts = {
    query: "flag selection accessibility",
    session: "controls",
    maxTokens: 380,
  };
  const result = await a.edit(opts);
  for (const s of [
    "onChange={onToggle}",
    "onToggle={onSave}",
    "onSave={persist}",
    "store(1)",
  ])
    assert.ok(result.includes(s), result);
  assert.ok(getEncoding("cl100k_base").encode(result).length <= 380);
  assert.equal(await a.edit(opts), "No new lines.");
  change(2);
  a.update();
  const delta = await a.edit(opts);
  assert.match(delta, /store\(2\)/);
  assert.doesNotMatch(delta, /Bridge.tsx|Flag.tsx/);
  assert.equal(await a.edit(opts), "No new lines.");
  const follow = await a.edit({
    ...opts,
    query: "flag checkbox selection label",
  });
  assert.match(follow, /onChange=\{onToggle\}/);
  assert.match(follow, /store\(2\)/);
});

test("parent directories break ties between identical index modules", () => {
  const docs = ["cart", "orders"].map((folder) => ({
    file: "src/" + folder + "/index.ts",
    dependencies: [],
    symbols: [
      {
        name: "submit",
        kind: "function",
        line: 1,
        end: 3,
        keywords: ["submit"],
        counts: [1],
        comments: [],
      },
    ],
  }));
  for (const folder of ["cart", "orders"])
    assert.equal(
      taskSearch(docs, folder + " submit")[0].file,
      "src/" + folder + "/index.ts",
    );
});

test("a missing requested control marks the edit context as partial", async (t) => {
  const { a } = fixture(t);
  const result = await a.edit({
    query: "flag selection and menu accessibility",
  });
  assert.match(result, /onChange=\{onToggle\}/);
  assert.match(result, /Partial results/);
  assert.doesNotMatch(await a.edit({ query: "Flag.tsx" }), /Page.tsx/);
});
