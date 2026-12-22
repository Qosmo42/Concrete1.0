import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseManuscript } from "../src/domain/manuscript";
import { parseProject } from "../src/domain/checks";
import { markdown, strategy } from "../src/domain/export";
import { examples } from "../src/examples";

const sample = readFileSync("docs/M11S-效果文本试写.md", "utf8");

test("整稿导入 · 与 M11S 全部 71 条原稿逐项对读，保留 00、原编号、阶段和机制总句", () => {
  const { phases, clauses, mechanisms, ignored } = parseManuscript(sample);
  assert.deepEqual([phases.length, mechanisms, clauses], [5, 19, 71]);
  assert.equal(phases[0].mechanics[0].originalLabel, "00");
  assert.equal(phases[4].originalLabel, "P2");
  assert.ok(ignored.includes("判读练习") && ignored.includes("核对范围"));
  const source = sample.split(/\r?\n/u).filter(s => /^[①-⑳]/u.test(s));
  const rows = phases.flatMap(p => p.mechanics.flatMap(m => m.clauses));
  rows.forEach((c, i) => {
    assert.equal(c.kind, "text");
    assert.equal(source[i].slice(2), "**" + c.name + "**　" + c.values.text);
  });
  assert.ok(phases[4].scope?.startsWith("复原后再次处理"));
  assert.ok(phases[2].mechanics[2].scope.startsWith("共 4 轮"));
  const project = parseProject({ ...examples[2].project, phases, manuscript: sample });
  assert.equal(project.manuscript, sample);
  const doc = markdown(project);
  assert.ok(doc.includes(phases[4].scope!) && !doc.includes("判读练习"));
  assert.match(doc, /碎心踢（原稿 17）/);
  const out = strategy(project).nodes;
  assert.equal(out["m11s-p5-desc01"].content, "<p>" + phases[4].scope + "</p>");
  assert.ok(out["m11s-p3-m03-desc01"].content.startsWith("<p>共 4 轮"));
  assert.ok(!JSON.stringify(out).includes("判读练习"));
});

test("整稿导入 · 仅提取排版，不猜参数，保留行内空格与多行内容", () => {
  const data = "\uFEFF## A\r\n### 01 · 目标\r\n范围\r\n① **条款**　  行首\t\r\n\r\n下段  \r\n";
  const m = parseManuscript(data).phases[0].mechanics[0];
  assert.equal(m.scope, "范围");
  assert.equal(m.clauses[0].values.text, "  行首\t\n\n下段  ");
  for (const { project } of examples) {
    const again = parseManuscript(markdown(project));
    const original = project.phases.flatMap(p => p.mechanics.flatMap(m => m.clauses));
    const rows = again.phases.flatMap(p => p.mechanics.flatMap(m => m.clauses));
    assert.deepEqual(rows.map(c => c.name), original.map(c => c.name));
  }
});

test("整稿导入 · 断号、缺项和不支持的版式返回具体行号", () => {
  const header = "## P1 · 阶段\n### 03 · 机制\n";
  assert.throws(() => parseManuscript("试写"), /未识别/);
  assert.throws(() => parseManuscript("### 01 · 开始\n① **标题**　正文"), /第 1 行/);
  assert.throws(() => parseManuscript(header + "② **标题**　正文"), /第 3 行/);
  assert.throws(() => parseManuscript(header + "① **标题**　"), /缺少正文/);
  assert.throws(() => parseManuscript(header + "① **标题**　正文\n~~~\n/p"), /代码块/);
  assert.throws(() => parseManuscript(header + "① A"), /第 3 行/);
  assert.throws(() => parseManuscript(header + "无条款"), /第 2 行/);
  assert.throws(() => parseManuscript("## 首章\n① **标题**　正文"), /第 2 行/);
});
