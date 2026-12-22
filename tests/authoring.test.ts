import test from "node:test";
import assert from "node:assert/strict";
import { availableMaterials, checkMaterial, excerptAt, attribution, searchOffsets, mechanismLine } from "../src/domain/materials";
import { duplicateMechanic, fileLimit, indexProject, kinds, newProject } from "../src/domain/model";
import { check, dependencies, parseProject } from "../src/domain/checks";
import { newClause, templates, timed } from "../src/domain/templates";
import { changeValue, resolved } from "../src/domain/bindings";
import { renderClause } from "../src/domain/render";
import { candidate, markdown, strategy } from "../src/domain/export";
import { argumentProblem, assertExpressions, atomFor, makeAtom, renderExpression, setExpression } from "../src/domain/parameters";
import { operations, optionsFor } from "../src/domain/operations";
import { propose, numbersIn } from "../src/domain/phrases";
import { notes } from "../src/examples/reading";
import { applyMatching, matchingParameters } from "../src/examples/upgrade";
import { examples } from "../src/examples";
import { groups, runCase } from "../src/domain/cases";
import { canStoreProject, fitsFile, projectJSON } from "../src/domain/projectFile";
import { patternsFor, matchPatterns } from "../src/domain/catalog";

const note = { id: "source", title: "观察笔记", text: "\uFEFF标题\r\n  甲\t乙  \r\n\r\n丙\r尾行\n" };
const demo = () => structuredClone(examples[2].project);

test("资料 · 显示换行与原位置对齐，选文带行号且保留 BOM 后的缩进、制表、CRLF 和孤立 CR", () => {
  const display = "标题\n  甲\t乙  \n\n丙\n尾行\n";
  const cut = excerptAt(note, display, 3, display.indexOf("尾"))!;
  assert.equal(cut.text, "  甲\t乙  \r\n\r\n丙\r");
  assert.equal(attribution(cut), "观察笔记 · 第 2–4 行");
  assert.equal(excerptAt(note, display, 0, display.length)?.text, note.text.slice(1));
  assert.equal(excerptAt(note, display, 0, 0), undefined);
  assert.equal(excerptAt(note, display, 3, 5), undefined);
  assert.equal(excerptAt(note, display, -1, 8), undefined);
  assert.deepEqual(searchOffsets("Aa+Aa+[a+]", "a+"), [1, 4, 7]);
  assert.deepEqual(searchOffsets("x([]a+.([]", "([]"), [1, 7]);
  assert.equal(mechanismLine("先见碎心踢。\n【碎心踢】", "碎心踢"), 8);
  assert.equal(mechanismLine("a\n### 17 · 碎心踢", "碎心踢"), 11);
  assert.equal(mechanismLine("无此标题", "碎心踢"), undefined);
});

test("资料 · 未取用的正文不进入审校稿、站点包或预览，资料标识、重名和字节上限受检", () => {
  const p = demo();
  const md = markdown(p, true);
  const site = strategy(p);
  checkMaterial(p, note);
  p.materials = [note];
  assert.deepEqual(parseProject(p), p);
  assert.equal(markdown(p, true), md);
  assert.deepEqual(strategy(p), site);
  assert.deepEqual(availableMaterials({ ...p, manuscript: "整稿" }, "演示").map(m => m.id), ["source", "#original", "#demo"]);
  assert.throws(() => checkMaterial(p, { ...note, id: "copy" }), /同名/);
  assert.throws(() => checkMaterial(p, { ...note, text: " \r\n " }), /非空/);
  assert.throws(() => checkMaterial(p, { ...note, text: "甲".repeat(Math.ceil(fileLimit / 12)) }), /1 MiB/);
  assert.throws(() => parseProject({ ...p, materials: [note, { ...note, title: "另名" }] }), /标识重复/);
  assert.throws(() => parseProject({ ...p, materials: [{ ...note, text: "\0" }] }), /纯文本/);
  assert.throws(() => parseProject({ ...p, materials: [{ ...note, id: "#original" }] }), /结构/);
  assert.throws(() => checkMaterial({ ...p, source: "1".repeat(fileLimit) }, note), /4 MiB/);
});

test("容量 · 紧凑保存能重开，写入检查计入 UTF-8 转义和多字节，允许旧稿逐步缩减", () => {
  const p = newProject();
  p.materials = [note];
  assert.equal(projectJSON(p), JSON.stringify(p, null, 2) + "\n");
  p.source = "x".repeat(fileLimit - Buffer.byteLength(JSON.stringify(p)) - 3) + "甲";
  assert.equal(Buffer.byteLength(projectJSON(p)), fileLimit);
  assert.ok(canStoreProject(p));
  assert.deepEqual(parseProject(JSON.parse(projectJSON(p))), p);
  const over = { ...p, source: p.source + "\t" };
  assert.equal(Buffer.byteLength(projectJSON(over)), fileLimit + 2);
  assert.ok(!fitsFile(projectJSON(over)));
  assert.ok(!canStoreProject(over, p));
  assert.ok(!canStoreProject(over, over));
  assert.ok(canStoreProject(over, { ...over, source: over.source + "中" }));
  assert.ok(canStoreProject(p, over));
});

test("所有参数类型均有入口、符合其句型、有明确参数定义且可以保存为未完成工程", () => {
  const used = new Set<string>();
  for (const kind of kinds) {
    const c = newClause(kind);
    const doc = newProject();
    doc.phases[0].mechanics[0].clauses = [c];
    const index = indexProject(doc);
    const fields = templates[kind].fields.map(f => f.key).concat(timed(kind) ? ["at", "qualifier"] : []);
    for (const field of fields) for (const op of optionsFor(c, field)) {
      used.add(op);
      const atom = makeAtom(op);
      const expression = { items: [atom] };
      setExpression(c, field, expression);
      assertExpressions(c);
      const sentence = renderExpression(expression, c, index);
      assert.ok(sentence.length > 0 && !/undefined|NaN|null|\[object/.test(sentence), op + " " + sentence);
      const roundtrip = parseProject(JSON.parse(JSON.stringify(doc)));
      assert.deepEqual(roundtrip, doc);
      const issues = check(doc, index);
      for (const [key, spec] of Object.entries(operations[op].fields)) {
        if (spec.optional) {
          assert.equal(issues.some(i => i.field === field + "-0-" + key), false);
        } else if (spec.initial === "") {
          assert.ok(issues.some(i => i.field === field + "-0-" + key));
        } else assert.equal(argumentProblem(spec, spec.initial, index), undefined);
      }
      setExpression(c, field);
    }
  }
  assert.deepEqual([...used].sort(), Object.keys(operations).sort());
});

test("句式库 · 搜索、按用途筛选与独立复制，避开直接和间接自引用", () => {
  const p = demo();
  const index = indexProject(p);
  const { c: tower } = index.get("tower")!;
  const { c: source, m } = index.get("hits")!;
  const { c: share } = index.get("share")!;
  const fresh = newClause("effect");
  m.clauses.push(fresh);
  const items = patternsFor(fresh, "action", indexProject(p));
  assert.deepEqual(matchPatterns(items, "技能", "扇形 距离").map(i => i.key), ["coneAt"]);
  assert.deepEqual(matchPatterns(items, "状态", "按距离"), []);
  const matches = matchPatterns(items, "本工程", "碎心踢 参与者 分摊");
  assert.ok(matches.some(i => i.key === "share:yes"));
  const reused = matches.find(i => i.key === "share:yes")!.expression;
  reused.items[0].args.distribution = "均分";
  assert.equal(share.parameters!.yes.items[0].args.distribution, "分摊");
  assert.deepEqual(reused.items[0].args.members, { ref: source.id });
  assert.ok(!patternsFor(source, "action", index).some(i => i.key === "share:yes"));
  setExpression(source, "at", { items: [makeAtom("actorTime", { actor: { ref: tower.id } })] });
  assert.ok(!patternsFor(tower, "at", index).some(i => i.key === "hits:at"));
  fresh.values.alias = "新来源";
  tower.time.ref = fresh.id;
  assert.ok(!patternsFor(fresh, "action", indexProject(p)).some(i => i.key === "share:yes"));
});
test("参数 · 轮次范围、开角、传送距离和名称来源一致性", () => {
  const p = demo();
  const index = indexProject(p);
  const meteor = index.get("meteor-lock")!.c;
  meteor.parameters!.at.items[0].args.start = "4";
  assert.ok(check(p).some(i => i.field === "at-0-end"));
  assert.throws(() => candidate(p));
  const m10 = structuredClone(examples.find(e => e.project.duty === "m10s")!.project);
  const flat = indexProject(m10).get("flat")!.c;
  flat.parameters!.action.items[0].args.angle = "361";
  assert.ok(check(m10).some(i => i.field === "action-0-angle"));
  flat.parameters!.action.items[0].args.angle = "360";
  assert.deepEqual(check(m10).filter(i => i.level === "阻塞"), []);
  const dmu = structuredClone(examples.find(e => e.project.duty === "dmu")!.project);
  const jump = indexProject(dmu).get("jump")!.c;
  jump.parameters!.action.items[0].args.distance = "0";
  assert.ok(check(dmu).some(i => i.field === "action-0-distance"));
  const read = index.get("fire-replay")!.c;
  assert.deepEqual(atomFor(read, "readNamed", index).args.result, { ref: read.values.ref });
  read.values.ref = "breath";
  assert.ok(check(p).some(i => i.field === "value-0-result" && i.message.includes("所选引用条款")));
  const named = index.get("meteor-pick")!.c;
  named.parameters!.exclude.items[0].args.list = "本轮落石目标";
  assert.ok(check(p).some(i => i.field === "exclude-0-list"));
  assert.deepEqual(numbersIn("生成两座塔，场心有八名玩家", "座"), ["2"]);
});

test("参数 · 连续动作、并列条件、引用改名、复制重映射和人数试算使用同一来源", () => {
  const p = demo();
  const index = indexProject(p);
  const { m, c: source } = index.get("hits")!;
  const share = index.get("share")!.c;
  const old = share.values.yes;
  const formula = share.parameters!.yes;
  assert.ok(dependencies(source).includes("tower"));
  assert.deepEqual(formula.items[0].args.members, { ref: "hits" });
  changeValue(p, source, "alias", "该击名单");
  assert.match(renderClause(share, index), /由「该击名单」分摊/);
  formula.items[0].args.distribution = "均分";
  const group = groups(m, index)[0];
  assert.match(runCase(group, 1, index)[0].body, /由「该击名单」均分/);
  assert.match(runCase(group, 0, index)[0].body, /大冲击/);
  assert.match(markdown(p), /由「该击名单」均分/);
  assert.ok(!markdown(p).includes(old));
  const copy = duplicateMechanic(m);
  assert.deepEqual(copy.clauses[2].parameters!.action.items[0].args.area, { ref: copy.clauses[1].id });
  assert.deepEqual(copy.clauses[3].parameters!.yes.items[0].args.members, { ref: copy.clauses[2].id });
  const clause = newClause("branch");
  clause.time.at = "判定时";
  setExpression(clause, "condition", { items: [makeAtom("actorTest"), makeAtom("hasStatus", { status: "标记" })], join: "恰好满足一项" });
  setExpression(clause, "yes", { items: [makeAtom("setHP"), makeAtom("warp")], join: "结算后" });
  assertExpressions(clause);
  assert.equal(renderClause(clause, index), "判定时，若恰好满足一项（该玩家存活、该玩家持有「标记」），则将全员的当前 HP 设为 1。该动作结算后，将该玩家传送至场心。");
  setExpression(share, "yes");
  assert.match(resolved(share, index).yes, /由「该击名单」分摊/);
});

test("参数 · 手写回退绑定在参数生效时不参与依赖图，隐藏方向与停用的时点不制造循环", () => {
  const p = demo();
  const index = indexProject(p);
  const { c } = index.get("hits")!;
  c.bindings[0].source = "missing";
  assert.ok(!dependencies(c).includes("missing"));
  assert.ok(!check(p).some(i => i.level === "阻塞"));
  setExpression(c, "at", { items: [makeAtom("statusTime", { actor: { ref: c.id }, status: "标记" })] });
  assert.ok(check(p).some(i => i.message.includes("成环")));
  c.time.mode = "同时";
  c.time.ref = "tower";
  assert.ok(!check(p).some(i => i.level === "阻塞"));
  setExpression(c, "action");
  assert.ok(check(p).some(i => i.message.includes("失效")));
  const area = newClause("area");
  setExpression(area, "direction", { items: [makeAtom("toward", { point: { ref: "tower" } })] });
  assert.ok(!dependencies(area).includes("tower"));
  area.values.shape = "扇形";
  assert.ok(dependencies(area).includes("tower"));
});

test("参数 · 未填数值、非法枚举、跨字段注入、类型变化及循环引用无法绕过审校", () => {
  const p = demo();
  const index = indexProject(p);
  const { c } = index.get("hits")!;
  const tower = index.get("tower")!.c;
  const atom = tower.parameters!.object.items[0];
  for (const value of ["", "-1", "0", "1.1", "9e9", "9007199254740992"]) {
    atom.args.n = value;
    assert.ok(check(p).some(i => i.field === "object-0-n"));
    assert.throws(() => candidate(p));
  }
  atom.args.n = "1";
  atom.args.unit = "任意";
  assert.throws(() => parseProject(p), /单位/);
  atom.args.unit = "座";
  atom.args.radius = { ref: "hits" };
  assert.throws(() => parseProject(p), /半径/);
  atom.args.radius = "4";
  tower.output = "数值";
  assert.ok(check(p).some(i => i.field === "action-0-area" && i.message.includes("需要引用")));
  tower.output = "对象";
  c.parameters!.action.items[0].args.area = { ref: "none" };
  assert.ok(check(p).some(i => i.field === "action-0-area" && i.message.includes("失效")));
  setExpression(c, "action", { items: [makeAtom("layers")] });
  assert.throws(() => parseProject(p), /参数类型/);
  setExpression(c, "action", { items: [makeAtom("damage"), makeAtom("death")] });
  assert.throws(() => parseProject(p), /参数组合/);
  setExpression(c, "action", { items: [makeAtom("damage", { forged: "abc" })] });
  assert.throws(() => parseProject(p), /参数数量/);
  setExpression(c, "action", { items: [{ op: "toString", args: {} }] });
  assert.throws(() => parseProject(p), /参数类型/);
});

test("五份示例的参数与旧字段逐字等价，移去参数后旧工程仍能读写和交付", () => {
  for (const { project } of examples) {
    const legacy = structuredClone(project);
    const index = indexProject(legacy);
    let count = 0;
    for (const { c } of index.values()) {
      for (const [field, expression] of Object.entries(c.parameters ?? {})) {
        const text = field === "at" ? c.time.at : c.values[field];
        assert.equal(renderExpression(expression, c, index), text);
        count++;
      }
      delete c.parameters;
    }
    assert.ok(count > 0);
    assert.deepEqual(parseProject(legacy), legacy);
    assert.equal(markdown(project, true), markdown(legacy, true));
    assert.deepEqual(strategy(project), strategy(legacy));
  }
});

test("选文提取 · 原始选段留作对照，只有明确的时点、动作和数值进入可修改参数", () => {
  const proposeText = (text: string) => propose({ title: "测试", source: "q", first: 3, last: 4, text });
  const result = proposeText(notes.m11s);
  const pair = "每隔 2 秒在场心生成 1 座半径 4 米的塔。";
  assert.deepEqual(proposeText(pair).map(p => p.clause.kind), ["repeat", "object"]);
  const many = proposeText("锁定距霸王最近的 2 人。" + pair.repeat(8));
  assert.equal(many.length, 12);
  assert.equal(many.at(-1)!.clause.kind, "repeat");
  assert.deepEqual(result.map(s => s.clause.kind), ["status", "object", "repeat", "select"]);
  assert.equal(result[0].clause.parameters!.at.items[0].args.period, "每轮");
  assert.equal(result[1].clause.time.at, "");
  assert.equal(result[1].clause.parameters!.object.items[0].args.radius, "4");
  assert.equal(result[2].clause.values.counts, "5，6，7");
  assert.equal(result[2].clause.values.action, "");
  assert.equal(result[3].clause.parameters!.target.items[0].args.count, "2");
  assert.equal(result[3].clause.values.pool, "");
  for (const { clause } of result) {
    assertExpressions(clause);
    assert.equal(clause.original, notes.m11s);
    assert.equal(clause.evidence, "测试 · 第 3–4 行");
    assert.equal(clause.bindings.length, 0);
  }
  const hit = proposeText("咏唱结束时，对全员各造成 2 次无属性魔法伤害。")[0].clause;
  assert.equal(renderClause(hit, new Map()), "咏唱结束时，对全员各造成 2 次无属性魔法伤害。");
  const select = proposeText("每次点名时，从全员中锁定距首领最远的两人。")[0].clause;
  assert.equal(select.values.pool, "全员");
  assert.equal(select.parameters!.target.items[0].args.order, "最远");
  assert.equal(select.parameters!.target.items[0].args.count, "2");
  assert.equal(select.parameters!.at.items[0].args.trigger, "点名时");
});

test("选文提取 · 不把否定、假设、近似、跨句无关数字或任意长选文解释成确定判定", () => {
  const scan = (text: string) => propose({ title: "测试", source: "q", first: 2, last: 2, text });
  for (const s of ["未在场心生成 1 座半径 4 米的塔", "若锁定距霸王最近的两人，则失败", "不锁定距霸王最近的两人",
    "大概每隔 2 秒", "间隔约 2 秒", "每隔 0 秒", "每隔 2 秒？", "甲".repeat(4097) + "。每隔 2 秒"]) {
    assert.deepEqual(scan(s), [], s);
  }
  for (const s of ["每隔 2 秒。其他机制判定 5、6、7 次", "每隔 2 秒。三轮分别是约 5、6、7 次",
    "每隔 2 秒。三轮分别是 5、6、7 次。每隔 3 秒"]) {
    assert.equal(scan(s)[0].clause.values.counts, "");
  }
  assert.deepEqual(numbersIn("1.5 秒后砸三次，持续十五秒，间隔 1.5 秒。", "秒"), ["1.5", "15"]);
  assert.deepEqual(numbersIn("每轮两人，首轮十人，另有二十八人和 0 人", "人"), ["2", "10", "28", "0"]);
  assert.deepEqual(numbersIn("要排除 -2 米与 10000000000 米", "米"), []);
  assert.deepEqual(numbersIn("开角 90°、一百八十度、60 度", "度"), ["90", "60"]);
});

test("旧示例 · 只建议逐字相同而且绑定一致的字段，应用后正文与引用语义不变", () => {
  for (const { project } of examples) {
    const p = structuredClone(project);
    const index = indexProject(p);
    for (const { c } of index.values()) delete c.parameters;
    const matches = matchingParameters(p, index);
    assert.ok(matches.length > 0);
    applyMatching(p, matches);
    assert.deepEqual(p, project);
    assert.equal(markdown(p, true), markdown(project, true));
  }
  const custom = demo();
  const index = indexProject(custom);
  for (const { c } of index.values()) delete c.parameters;
  index.get("hits")!.c.bindings = [];
  index.get("share")!.c.values.no += " ";
  index.get("tower")!.c.time.at = "其他时点";
  const before = markdown(custom, true);
  applyMatching(custom, matchingParameters(custom, index));
  assert.equal(index.get("hits")!.c.parameters?.action, undefined);
  assert.equal(index.get("share")!.c.parameters?.no, undefined);
  assert.equal(markdown(custom, true), before);
});
