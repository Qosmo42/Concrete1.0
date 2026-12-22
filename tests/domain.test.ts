import test from "node:test";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { check, parseProject } from "../src/domain/checks";
import { resolveCount, schedule } from "../src/domain/calculations";
import { areaGeometry, sampleCoordinates } from "../src/domain/area";
import { candidate, documentView, markdown, strategy } from "../src/domain/export";
import { duplicateMechanic, indexProject, kinds, move } from "../src/domain/model";
import { renderClause } from "../src/domain/render";
import { newClause, transcribe } from "../src/domain/templates";
import { examples } from "../src/examples";
import { compareCase, groups, runCase } from "../src/domain/cases";
import { changeValue, bind } from "../src/domain/bindings";

function fixture() {
  const p = structuredClone(examples[2].project);
  const index = indexProject(p);
  const c = (id: string) => index.get(id)!.c;
  return { p, index, c, kick: index.get("hits")!.m };
}

for (const { project, start } of examples) {
  test(project.duty + " · 工作稿往返，正文与候选包一致", () => {
    const copy = parseProject(JSON.parse(JSON.stringify(project)));
    assert.deepEqual(copy, project);
    assert.ok(indexProject(copy).has(start));
    assert.deepEqual(check(copy).filter(i => i.level === "阻塞"), []);
    const files = unzipSync(candidate(copy));
    const output = JSON.parse(strFromU8(files["strategy.json"]));
    assert.deepEqual(output, strategy(copy));
    assert.deepEqual(Object.keys(files).sort(), ["assets/", "guide.css", "strategy.json"]);
    const md = markdown(copy);
    const proof = markdown(copy, true);
    for (const phase of documentView(copy)) {
      for (const m of phase.mechanics) {
        const content = output.nodes[m.id + "-desc01"].content;
        for (const row of m.clauses) {
          assert.ok(content.includes(row.body));
          assert.ok(md.includes(row.body) && proof.includes(row.body));
          const { c, m: source } = indexProject(copy).get(row.clause)!;
          assert.ok(source.lesson && source.answer && source.question);
          assert.ok(proof.includes(source.question) && !md.includes(source.question));
          if (c.gap) assert.ok(proof.includes(c.gap) && !content.includes(c.gap));
        }
      }
    }
  });
}

test("碎心踢 · 首次、轮次与小数间隔", () => {
  const rows = schedule("5，6、7", "2")!;
  assert.deepEqual(rows.map(r => [r.hits, r.end]), [[5, "8"], [6, "10"], [7, "12"]]);
  assert.equal(rows[2].time(0), "0");
  assert.equal(schedule("4", "0.1")![0].end, "0.3");
  assert.equal(schedule("1", "2.50")![0].end, "0");
  assert.equal(schedule("3", "5.0")![0].end, "10");
  assert.deepEqual(schedule(" 5， 6  7 ", "2")?.map(r => r.hits), [5, 6, 7]);
  for (const counts of ["-1", "0", "1.2", "2，", "", "1e8", "5,,7", "5， 、7"]) {
    assert.equal(schedule(counts, "2"), undefined);
  }
  for (const step of ["", "-1", "0", "Inf", "1e3"]) assert.equal(schedule("3", step), undefined);
});

test("范围取样按米计算，大小改变不改变坐标，各边界明确", () => {
  const point = sampleCoordinates("3", "4")!;
  assert.equal(areaGeometry({ shape: "圆形", radius: "5" })?.contains(point), true);
  assert.equal(areaGeometry({ shape: "圆形", radius: "4" })?.contains(point), false);
  const ring = areaGeometry({ shape: "环形", inner: "5", outer: "7" })!;
  assert.ok(ring.contains(point) && ring.contains({ x: -7, y: 0 }));
  assert.equal(ring.contains({ x: 0, y: 0 }), false);
  const line = areaGeometry({ shape: "直线", width: "6", length: "4" })!;
  assert.ok(line.contains(point) && !line.contains({ x: 0, y: -1 }));
  const fan = areaGeometry({ shape: "扇形", angle: "90", radius: "5" })!;
  assert.ok(fan.contains({ x: 1, y: 1 }) && !fan.contains({ x: -2, y: 1 }));
  assert.ok(fan.contains({ x: 0, y: 0 }) && !fan.contains({ x: 0, y: -1 }));
  assert.ok(areaGeometry({ shape: "扇形", angle: "360", radius: "2" })?.contains({ x: 0, y: -1 }));
  assert.equal(areaGeometry({ shape: "环形", inner: "6", outer: "5" }), undefined);
  assert.deepEqual(sampleCoordinates(" -2.5 ", "+.5"), { x: -2.5, y: 0.5 });
  for (const s of ["", "0x20", "1e4", "-.", "无"]) assert.equal(sampleCoordinates(s, "1"), undefined);
});

test("条件 · 区分空名单、缺失与未执行，检查等号和两个独立分支", () => {
  assert.equal(resolveCount("至少", "1", "未知"), "未知");
  assert.equal(resolveCount("至少", "1", "未执行"), "未执行");
  assert.equal(resolveCount("至少", "1", 0), false);
  assert.equal(resolveCount("至少", "1", 1), true);
  assert.equal(resolveCount("至多", "2", 2), true);
  assert.equal(resolveCount("超过", "2", 2), false);
  assert.equal(resolveCount("不足", "2", 2), false);
  assert.equal(resolveCount("恰好", "2", 3), false);
  assert.equal(resolveCount("至少", "3", 3), true);
  assert.equal(resolveCount("恰好", "", 0), "未知");
});

test("重排、更名及跨阶段引用不依赖对象键序", () => {
  const { p, c, kick } = fixture();
  const body = (id: string) => renderClause(c(id), indexProject(p));
  assert.match(body("share"), /与③/);
  move(kick.clauses, 2, -2);
  assert.match(body("share"), /与①/);
  assert.match(body("tower"), /与②/);
  assert.match(body("throw-hit"), /P1·01①/);
  move(p.phases, 0, 1);
  assert.match(body("throw-hit"), /P2·01①/);
  c("hits").values.alias = "本击塔内名单";
  assert.match(body("share"), /本击塔内名单/);
  const clone = duplicateMechanic(kick);
  assert.notEqual(clone.id, kick.id);
  assert.equal(clone.clauses[3].values.ref, clone.clauses[0].id);
  assert.equal(clone.clauses[3].time.ref, clone.clauses[0].id);
});

test("跨机制绑定只在正文补齐来源，重排后指向原条款", () => {
  const { p, c } = fixture();
  const source = c("tower");
  const reader = newClause("effect");
  reader.time.at = "检查时";
  reader.values.action = "移除";
  bind(reader, "action", source);
  p.phases[0].mechanics[0].clauses.push(reader);
  assert.equal(renderClause(reader, indexProject(p)), "检查时，移除P2·05②的「本轮塔」。");
  move(p.phases[1].mechanics, 4, -1);
  move(p.phases, 0, 1);
  assert.equal(renderClause(reader, indexProject(p)), "检查时，移除P1·04②的「本轮塔」。");
  assert.equal(reader.values.action, "移除「本轮塔」");
  assert.ok(markdown(p).includes("P1·04②的「本轮塔」"));
  assert.match(strategy(p).nodes["m11s-p2-m01-desc01"].content, /P1·04②的「本轮塔」/);
});

test("缺失引用保留为错误，依赖环不被编号顺序掩盖", () => {
  const { p, c, kick } = fixture();
  c("buff").time = { mode: "同时", at: "", ref: "tower", seconds: "", qualifier: "" };
  assert.deepEqual(check(p).filter(i => i.message.includes("成环")).map(i => i.focus.clause), ["buff", "tower"]);
  kick.clauses.splice(2, 1);
  assert.ok(check(p).some(i => i.message.includes("失效") && i.focus.clause === "share"));
  assert.throws(() => candidate(p));
  assert.deepEqual(parseProject(p), p);
});

test("原文空白、特殊字符与行号不被宏展开或当作脚本", () => {
  const { p, kick } = fixture();
  const raw = newClause("text");
  raw.values.text = "  /p  甲\t乙   \n\n<script>alert(1)</script> & ②  ";
  kick.clauses.push(raw);
  assert.ok(markdown(p).includes(raw.values.text));
  assert.equal(parseProject(p).phases[1].mechanics[4].clauses.at(-1)!.values.text, raw.values.text);
  const body = strategy(p).nodes["m11s-p2-m05-desc01"].content;
  assert.ok(!body.includes("<script>"));
  assert.ok(body.includes("  /p  甲\t乙   <br><br>&lt;script&gt;alert(1)&lt;/script&gt; &amp; ②  "));
  assert.ok(check(p).some(i => i.message.includes("手写")));
});

test("对照原文转写与还原 · 传入引用、原句和注记保留，原句只进审校稿", () => {
  const { p, kick } = fixture();
  const raw = newClause("text", "判定", "original");
  raw.values.text = "  ① 某次临时资料\t\n~~~\n  ";
  raw.evidence = "来源文字";
  const reading = newClause("see");
  reading.values.ref = raw.id;
  reading.values.scope = "本次";
  kick.clauses.push(raw, reading);
  const next = transcribe(raw, "effect");
  kick.clauses[4] = next;
  assert.ok(check(p).some(i => i.focus.clause === raw.id && i.level === "阻塞"));
  next.time.at = "咏唱结束时";
  next.values.action = "选出玩家";
  assert.equal(next.evidence, raw.evidence);
  assert.equal(parseProject(p).phases[1].mechanics[4].clauses[4].original, raw.values.text);
  assert.equal(renderClause(reading, indexProject(p)), "与⑤本次为同一次判定。");
  assert.ok(markdown(p, true).includes("~~~~\n" + raw.values.text + "\n~~~~"));
  assert.ok(!markdown(p).includes("临时资料"));
  assert.ok(!JSON.stringify(strategy(p)).includes("临时资料"));
  assert.deepEqual(transcribe(next, "text"), raw);
  raw.values.display = "宏与代码";
  assert.throws(() => transcribe(raw, "effect"), /普通条文/);
});

test("隐藏的朝向不参与圆形判定，改回扇形会重新检查", () => {
  const { p, kick, c } = fixture();
  const area = c("weapon-axe");
  area.values.shape = "扇形";
  area.values.angle = "45";
  bind(area, "direction", c("tower"));
  area.values.shape = "圆形";
  kick.clauses.splice(1, 1);
  const broken = () => check(p).filter(i => i.focus.clause === area.id && i.level === "阻塞").length;
  assert.equal(broken(), 0);
  area.values.shape = "扇形";
  assert.equal(broken(), 1);
});

test("损坏或不兼容的工程必须在替换前被拒绝", () => {
  const { p, c } = fixture();
  assert.throws(() => parseProject(strategy(p)), /站点攻略包/);
  assert.throws(() => parseProject({ ...p, version: "0.3" }));
  assert.throws(() => parseProject({ ...p, extra: true }));
  assert.throws(() => parseProject({ ...p, phases: [] }));
  c("hits").id = "tower";
  assert.throws(() => parseProject(p), /重复/);
  c("hits").id = "hits";
  delete c("hits").values.counts;
  assert.throws(() => parseProject(p), /字段/);
});

test("检查所有模板的必填项、尺寸、单位与隐藏参数", () => {
  const { p, c, kick } = fixture();
  for (const kind of kinds) kick.clauses.push(newClause(kind));
  assert.ok(check(p).filter(i => i.level === "阻塞").length >= kinds.length);
  kick.clauses.splice(4);
  const area = c("weapon-axe");
  area.values.shape = "环形";
  area.values.inner = "5";
  area.values.outer = "2";
  assert.throws(() => candidate(p), /外半径/);
  area.values.shape = "圆形";
  assert.doesNotThrow(() => candidate(p));
  area.values.radius = "0";
  assert.throws(() => candidate(p), /正数/);
});

test("人数判例 · 11 个手工预期，改动阈值、作用域、复制和撤销引用", () => {
  let cases = 0;
  for (const { project } of examples) {
    const index = indexProject(project);
    for (const m of project.phases.flatMap(p => p.mechanics)) {
      for (const test of m.cases) {
        cases++;
        assert.deepEqual(compareCase(m, test, index), []);
      }
    }
  }
  assert.equal(cases, 11);
  const { p, kick, index, c } = fixture();
  const copy = duplicateMechanic(kick);
  p.phases[1].mechanics.push(copy);
  assert.deepEqual(compareCase(copy, copy.cases[0], indexProject(p)), []);
  c("share").values.threshold = "2";
  assert.deepEqual(compareCase(kick, kick.cases[0], index), ["④预期成立，当前不成立"]);
  assert.equal(check(p).filter(i => i.field === "cases").length, 1);
  c("share").values.scope = "上一轮";
  assert.equal(check(p).filter(i => i.field === "cases").length, 2);
  const byId = indexProject(examples[4].project);
  const light = byId.get("light-list")!.m;
  const group = groups(light, byId)[0];
  assert.deepEqual(runCase(group, 3, byId).map(row => row.result), ["不成立", "成立"]);
  assert.deepEqual(runCase(group, "未知", byId).map(row => row.result), ["未知", "未知"]);
});

test("水牢用同一次名单区分缺额、足额与超员，绝妖星的数值两支保持同步", () => {
  const water = structuredClone(examples[1].project);
  const index = indexProject(water);
  const group = groups(index.get("jailers")!.m, index)[0];
  assert.deepEqual([1, 2, 3].map(n => runCase(group, n, index).filter(row => row.result === "成立").map(row => row.clause)),
    [["jail-count"], ["jail-pair"], ["jail-over"]]);
  changeValue(water, index.get("jailers")!.c, "alias", "当次进塔者");
  assert.match(runCase(group, 3, index)[2].body, /从「当次进塔者」中随机选出 2 人/);
  const dmu = structuredClone(examples[4].project);
  const other = indexProject(dmu);
  changeValue(dmu, other.get("acc")!.c, "alias", "累计值");
  assert.equal(renderClause(other.get("wave-damage")!.c, other).split("「累计值」").length, 3);
  for (const { project } of examples) {
    assert.ok([...indexProject(project).values()].some(({ c }) => c.bindings.length > 0));
  }
});

test("显式绑定只随命名来源变化，普通同名文字和证据保持不动", () => {
  const { p, c, index, kick } = fixture();
  const raw = newClause("text");
  raw.values.text = "只提及「本轮塔」。";
  kick.clauses.push(raw);
  c("hits").evidence = raw.values.text;
  changeValue(p, c("tower"), "alias", "中央塔");
  assert.match(renderClause(c("hits"), index), /在「中央塔」内/);
  assert.equal(c("hits").evidence, raw.values.text);
  assert.equal(raw.values.text, "只提及「本轮塔」。");
  assert.throws(() => bind(raw, "text", c("hits")));
  changeValue(p, c("hits"), "action", "重新按距离取人");
  assert.equal(c("hits").bindings.length, 0);
  c("hits").output = "位置";
  assert.throws(() => candidate(p), /名单/);
});

test("多种语法与结构异常不会静默转成可交付结果", () => {
  const { p, c } = fixture();
  c("hits").bindings[0].field = "invalid";
  assert.throws(() => parseProject(p), /字段引用/);
  c("hits").bindings[0].field = "action";
  Object.defineProperty(c("hits").values, "__proto__", { value: "shadow", enumerable: true });
  assert.throws(() => parseProject(p));
  p.name = "\u200b";
  assert.throws(() => candidate(p), /全名/);
});
