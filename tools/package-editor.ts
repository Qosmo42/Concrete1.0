import { strict as assert } from "node:assert";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { conceptReport } from "../src/domain/concepts/report";
import { parseProject } from "../src/domain/checks";
import { markdown } from "../src/domain/export";
import { examples } from "../src/examples";
import { formalExamples } from "../src/examples/formal";
import { instanceRules, instances } from "../src/instances";
import { fixedText } from "../src/domain/ruleTerms";
import { exampleTerms } from "../src/examples/entityNames";
import { indexProject } from "../src/domain/model";
import { collectRules, parseRules } from "../src/domain/rules";
import { ruleJSON } from "../src/ruleLibrary";

const files: Record<string, Uint8Array> = {};
const licenses: string[] = [];
for (const name of ["react", "react-dom", "scheduler", "lucide-react", "fflate", "zod"]) {
  licenses.push(name, await readFile(join("node_modules", name, "LICENSE"), "utf8"));
}

const notices = licenses.join("\n\n").replaceAll("--", "—");
const page = await readFile("dist/index.html", "utf8");
const html = page + "\n<!-- Third party notices\n" + notices + "\n-->\n";
await writeFile("dist/index.html", html);
files["机制工坊.html"] = strToU8(html);
files["第三方许可.txt"] = strToU8(licenses.join("\n\n"));
files["编写指南.md"] = await readFile("docs/机制工坊-编写指南.md");
files["通用实例与复核.md"] = await readFile("docs/机制工坊-通用实例与复核.md");
const report = conceptReport();
assert.ok((await readFile("docs/机制工坊-基础概念审查.md", "utf8")).replaceAll("\r\n", "\n") === report,
  "审查表与当前词表不一致，请运行 npm run audit:concepts 更新。");
files["基础概念审查.md"] = strToU8(report);
for (const name of ["examples", "rules", "formal", "instances"]) await mkdir(join("dist", name), { recursive: true });

async function include(filename: string, text: string) {
  files[filename] = strToU8(text);
  await writeFile(join("dist", filename), files[filename]);
}

for (const { project } of formalExamples) {
  await include(`formal/${project.duty}.mmw.json`, JSON.stringify(project, null, 2) + "\n");
}
for (const item of instances) {
  await include(`instances/${item.id}.mmw.rules.json`, ruleJSON(instanceRules(item)));
}
for (const { project, start } of examples) {
  await include(`examples/${project.duty}.mmw.json`, JSON.stringify(project, null, 2) + "\n");
  await include(`examples/${project.duty}.md`, markdown(project, true));

  const mechanic = indexProject(project).get(start)!.m;
  const rules = collectRules({
    project, mechanic, label: mechanic.title, ids: mechanic.clauses.map(c => c.id), known: exampleTerms[project.duty],
  });
  await include(`rules/${project.duty}.mmw.rules.json`, ruleJSON(rules));
}

const archive = zipSync(files);
const packed = unzipSync(archive);
for (const [name, body] of Object.entries(files)) {
  assert.equal(Buffer.compare(body, packed[name]), 0, name);
}
for (const { project } of examples) {
  const sample = strFromU8(packed[`examples/${project.duty}.mmw.json`]);
  assert.deepEqual(parseProject(JSON.parse(sample)), project);
  const rules = parseRules(JSON.parse(strFromU8(packed[`rules/${project.duty}.mmw.rules.json`])));
  assert.equal(rules.external.length, 0);
}
for (const { project } of formalExamples) {
  const parsed = parseProject(JSON.parse(strFromU8(packed[`formal/${project.duty}.mmw.json`])));
  assert.deepEqual(parsed, project);
  assert.equal(markdown(parsed, true), strFromU8(packed[`examples/${project.duty}.md`]));
}
for (const item of instances) {
  const rules = parseRules(JSON.parse(strFromU8(packed[`instances/${item.id}.mmw.rules.json`])));
  assert.deepEqual(rules, instanceRules(item));
  assert.equal(rules.external.length, 0);
  assert.deepEqual(fixedText(rules.clauses, rules.entities), []);
}
await writeFile("dist/MMW-机制工坊-v0.2.zip", archive);
console.log(`已打包并回读 ${Object.keys(files).length} 个文件，包括 ${instances.length} 个通用实例、${formalExamples.length} 份参数版工程与原版示例及规则。`);
