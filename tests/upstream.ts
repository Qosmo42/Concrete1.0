import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import { candidate, strategy } from "../src/domain/export";
import { examples } from "../src/examples";
import { formalExamples } from "../src/examples/formal";
import { instanceRules, instances } from "../src/instances";
import { exampleTerms } from "../src/examples/entityNames";
import { focusOf, indexProject, newProject, type Project } from "../src/domain/model";
import { collectRules, parseRules } from "../src/domain/rules";
import { emptyBindings, matchEntities, prepareTransfer } from "../src/domain/transfer";
import { check, parseProject } from "../src/domain/checks";
import { newClause } from "../src/domain/templates";
import { parseManuscript } from "../src/domain/manuscript";

const root = resolve(process.argv[2] || execFileSync("git", ["config", "--local", "--get", "mmw.refs"], { encoding: "utf8" }).trim());
for (const repo of ["mmw-review-system", "xivstrat-site"]) {
  console.log(repo, execFileSync("git", ["-C", join(root, repo), "rev-parse", "HEAD"], { encoding: "utf8" }).trim());
}
const review = createRequire(join(root, "mmw-review-system/package.json"));
const { strategySchema } = review("./src/content/strategy-schema.ts");
const { validateHtml } = review("./src/word-to-json/validate.ts");
const { loadContentPackage } = review(join(root, "xivstrat-site/src/modules/guide/content.ts"));
// 用五组同一套写入流程生成第八份候选包，单独核对实体、判例和来源数据的隔离。
function transferSample() {
  let project: Project = { ...newProject(), duty: "test_reuse", name: "跨副本复用演习", short: "演习",
    materials: [{ id: "local", title: "对照", text: "供本机核对的演习材料" }] };
  let focus = focusOf(project);
  for (const { project: origin, start } of examples) {
    const m = indexProject(origin).get(start)!.m;
    const rules = parseRules(collectRules({
      project: origin, mechanic: m, ids: m.clauses.map(c => c.id), label: m.title, known: exampleTerms[origin.duty],
    }));
    const pick = emptyBindings();
    pick.entities = matchEntities(rules.entities, project, pick.entities);
    for (const [id, e] of pick.entities) if (e.name === "霸王") pick.entities.set(id, { ...e, name: "演练首领" });
    const first = !focus.clause;
    if (first) project.phases[0].mechanics[0].title = m.title;
    const result = prepareTransfer(rules, {
      project, focus, create: first ? undefined : m.title, appendScope: rules.context?.mechanic,
    }, pick);
    project = result.project;
    focus = result.focus;
  }
  assert.equal(indexProject(project).size, 20);
  return project;
}

function instanceSample() {
  let project: Project = { ...newProject(), duty: "test_patterns", short: "组合", name: "通用实例连续写入" };
  let focus = focusOf(project);
  for (const item of instances) {
    const pack = parseRules(instanceRules(item));
    const pick = emptyBindings();
    pick.entities = matchEntities(pack.entities, project, pick.entities);
    for (const [id, e] of pick.entities) if (e.name === "前置技能") {
      pick.entities.set(id, project.entities?.find(item => item.name === "已改绑前置") ?? { ...e, name: "已改绑前置" });
    }
    for (const c of pack.clauses) if (c.values.alias) pick.aliases.set(c.id, "引用" + c.values.alias);
    const out = prepareTransfer(pack, {
      project, focus, create: focus.clause ? item.title : undefined, nameEmpty: focus.clause ? undefined : item.title,
      scopeRules: pack.context?.mechanicRules,
    }, pick);
    project = out.project;
    focus = out.focus;
  }
  assert.equal(indexProject(project).size, 115);
  assert.deepEqual(check(project).filter(i => i.level === "阻塞" || i.field === "cases"), []);
  return project;
}

const dir = mkdtempSync(join(tmpdir(), "mmw-check-"));
try {
  const macro = newClause("text", "保留宏格式", "macro-1");
  macro.values.display = "宏与代码";
  macro.values.text = "  /p   甲\t乙  \n\n/p <wait.1> & <se.1>  ";
  const synthetic = structuredClone(examples[0].project);
  synthetic.duty = "test_macro";
  synthetic.phases[0].mechanics[0].clauses.push(macro);
  const manuscript = readFileSync("docs/M11S-效果文本试写.md", "utf8");
  const imported = { ...examples[2].project, duty: "test_71", manuscript, phases: parseManuscript(manuscript).phases };
  const reused = transferSample();
  const combined = instanceSample();
  const all = [...examples, ...formalExamples, { project: synthetic }, { project: imported }, { project: reused }, { project: combined }];
  for (const [i, { project }] of all.entries()) {
    const parsed = parseProject(JSON.parse(JSON.stringify(project)));
    const files = unzipSync(candidate(parsed));
    const dst = join(dir, "case-" + i, parsed.duty);
    mkdirSync(join(dst, "assets"), { recursive: true });
    assert.deepEqual(Object.keys(files).sort(), ["assets/", "guide.css", "strategy.json"]);
    for (const file of ["guide.css", "strategy.json"]) writeFileSync(join(dst, file), files[file]);
    const pkg = loadContentPackage(dst, { dutyId: parsed.duty });
    assert.deepEqual(pkg.strategy, strategy(parsed));
    validateHtml(strategySchema.parse(pkg.strategy), pkg.classes);
    for (const node of Object.values(pkg.strategy.nodes) as Record<string, string>[]) {
      if (node.content) assert.equal(pkg.renderHtml(node.content, "/assets/"), node.content);
    }
    if (project === imported) {
      assert.equal(pkg.phases.length, 5);
      assert.ok(pkg.strategy.nodes["test_71-p5-desc01"].content.includes(imported.phases[4].scope));
    }
    if (project === reused) {
      const html = JSON.stringify(pkg.strategy);
      assert.match(html, /演练首领/);
      assert.match(html, /每塔恰有 1 人/);
      assert.match(html, /本击参与者/);
      assert.doesNotMatch(html, /供本机核对的演习材料|mmw\.rules|entities|mentions|原规则有待核项/);
    }
    if (project === combined) {
      const html = JSON.stringify(pkg.strategy);
      assert.match(html, /第三次已改绑前置/);
      assert.match(html, /引用本击参与者/);
      assert.match(html, /本例按全员 8 人、含 2 名治疗判读/);
      assert.doesNotMatch(html, /M11S|碎心踢|霸王|mmw\.rules|scopeRules|entities|mentions|原规则有待核项|linkedStatus/);
    }
    if (project === synthetic) {
      const html = pkg.strategy.nodes["test_macro-p1-m01-desc01"].content;
      assert.ok(html.includes("<pre><code>  /p   甲\t乙  \n\n/p &lt;wait.1&gt; &amp; &lt;se.1&gt;  </code></pre>"));
    }
    console.log(parsed.duty, pkg.phases.length, "阶段", Object.keys(pkg.strategy.nodes).length, "节点通过审核结构、HTML 与站点读取");
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
