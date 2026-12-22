import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEntry, targets } from "../src/domain/concepts/apply";
import { inventory } from "../src/domain/concepts/inventory";
import { clauseStructure, elements, resolveAtom, scopeStructure } from "../src/domain/concepts/resolve";
import { addEntity, setSingleEntity } from "../src/domain/entities";
import { collectRules, currentRules, parseRules } from "../src/domain/rules";
import { visibleSlots } from "../src/domain/ruleTerms";
import { indexProject, kinds, type Clause } from "../src/domain/model";
import { operations, optionsFor } from "../src/domain/operations";
import {
  assertExpressions, atomFor, composeInput, makeAtom, parameterIssues, renderExpression, setExpression,
} from "../src/domain/parameters";
import { newScopeRule, scopePatterns } from "../src/domain/scopes";
import { newClause, templates, timed } from "../src/domain/templates";
import { vocab } from "../src/domain/vocabulary";
import { byPlace } from "../src/instances/basic";

const rows = inventory().filter(r => r.kind === "词条" || r.kind === "条款操作");

test("内置默认词来自本栏词表，全部条款操作和总句操作都能解析到组成项", () => {
  const c = newClause("effect"), index = new Map();
  for (const group of [operations, scopePatterns]) {
    for (const [id, spec] of Object.entries(group)) {
      for (const [key, f] of Object.entries(spec.fields)) {
        if (f.type === "term" && f.initial) assert.ok(vocab[f.words].includes(f.initial), id + "." + key + " " + f.initial);
      }
      const tree = group === operations ? resolveAtom(atomFor(c, id, index), c, index, [], "root") :
        scopeStructure(newScopeRule(id));
      for (const node of elements([tree])) assert.notEqual(node.kind, "原文", id + " / " + node.role + " " + node.value);
    }
  }
});

test("逐项应用检索结果。遍历所有句型、两种时序入口和每种操作的默认内层参数", () => {
  const p = structuredClone(byPlace.project), m = p.phases[0].mechanics[0];
  const visited = new Set<string>(), applied = new Set<string>(), presets = new Set<string>();
  let total = 0, inner = 0;
  function exercise(source: Clause, nested: boolean) {
    for (const row of rows) {
      const choices = targets(source, row).filter(t => !!t.inner === nested);
      const controls = new Set(choices.map(t => t.control));
      assert.equal(controls.size, choices.length, source.kind + " / " + row.name);
      for (const slot of choices) {
        const c = structuredClone(source);
        m.clauses = [c];
        const index = indexProject(p);
        const label = [source.kind, row.name, slot.control].join(" / ");
        applyEntry(p, c, row, slot);
        assertExpressions(c);
        const node = [...elements(clauseStructure(c, index, p.entities))].find(e => e.field === slot.control);
        if (row.name !== "未指定") {
          assert.ok(node, label);
          assert.notEqual(node.kind, "原文", label);
        }
        const expr = c.parameters?.[slot.key];
        if (expr) assert.doesNotMatch(renderExpression(expr, c, index), /undefined|NaN/, label);
        if (row.kind === "条款操作") applied.add(row.id);
        if (row.preset) presets.add(row.name);
        if (nested) inner++;
        total++;
      }
    }
  }
  for (const kind of kinds) {
    for (const linked of timed(kind) ? [false, true] : [false]) {
      const source = newClause(kind);
      source.time.mode = linked ? "结算后" : "指定时点";
      if (kind === "area") source.values.shape = "扇形";
      exercise(source, false);
      const fields = templates[kind].fields.map(f => f.key);
      if (timed(kind)) fields.push(linked ? "qualifier" : "at");
      for (const key of fields) for (const id of optionsFor(source, key)) {
        if (visited.has(id)) continue;
        visited.add(id);
        const c = structuredClone(source);
        setExpression(c, key, { items: [atomFor(c, id, new Map())] });
        exercise(c, true);
      }
    }
  }
  assert.deepEqual(visited, new Set(Object.keys(operations)));
  assert.deepEqual(applied, visited);
  assert.deepEqual(presets, new Set(rows.filter(r => r.preset).map(r => r.name)));
  assert.deepEqual({ total, inner }, { total: 25334, inner: 20037 });
});

test("公式独立组合时间窗口与事件。切换统计量时草稿保留旧值，跨副本规则仅提取生效字段和实体", () => {
  const p = structuredClone(byPlace.project), m = p.phases[0].mechanics[0];
  const c = newClause("effect", "计算测试"), item = makeAtom("product", { factor: "5" });
  c.time.at = "结算时";
  setExpression(c, "action", { items: [item] });
  m.clauses = [c];
  const collect = () => collectRules({ project: p, mechanic: m, ids: [c.id], field: "action", label: "公式" });
  const apply = (name: string, control: string) => {
    const row = rows.find(r => r.name === name)!;
    const slot = targets(c, row).find(t => t.control === control);
    assert.ok(slot, control);
    applyEntry(p, c, row, slot);
  };
  const render = () => renderExpression(c.parameters!.action, c, indexProject(p));
  apply("本轮命中次数", "action-0-x-input");
  assert.equal(render(), "伤害量为 5 ×本轮命中次数");
  apply("上一轮", "action-0-x-when");
  apply("接触", "action-0-x-event");
  assert.equal(render(), "伤害量为 5 ×上一轮接触次数");
  const event = addEntity(p, "技能", "测试触发");
  const stat = item.inputs!.x;
  stat.args.event = event.name;
  setSingleEntity(stat, "event", event.id);
  const pack = parseRules(collect());
  assert.deepEqual(pack.entities.map(e => e.name), [event.name]);
  const draft = pack.clauses[0].parameters!.action.items[0].inputs!.x;
  draft.args.quantity = "伤害量";
  assert.throws(() => parseRules(pack), /未生效/);
  const ready = parseRules(currentRules(pack));
  assert.deepEqual(ready.entities, []);
  assert.equal(JSON.stringify(ready).includes(event.name), false);
  assert.equal(draft.args.event, event.name);
  apply("伤害量", "action-0-x-quantity");
  assert.equal(render(), "伤害量为 5 ×上一轮伤害量");
  assert.ok(!visibleSlots(c).some(slot => slot.text === event.name));
  assert.deepEqual(parseRules(collect()).entities, []);
  assert.equal(stat.args.event, event.name);
  apply("次数", "action-0-x-quantity");
  assert.equal(render(), "伤害量为 5 ×上一轮测试触发次数");
  assert.equal(stat.mentions![0].entity, event.id);
  apply("本次累计量", "action-0-x-input");
  assert.equal(render(), "伤害量为 5 ×本次累计量");
  assert.equal(item.args.factor, "5");
});

test("两塔是数量和对象。普通集合可更改数量，夹角限定两个，已有单位的生成操作不叠加数量", () => {
  const p = structuredClone(byPlace.project), index = indexProject(p);
  const row = rows.find(r => r.name === "两塔")!;
  const c = newClause("object"), a = atomFor(c, "pairAngle", index);
  setExpression(c, "life", { items: [a] });
  setExpression(c, "object", { items: [makeAtom("spawn")] });
  const render = () => renderExpression(c.parameters!.life, c, index);
  assert.equal(render(), "两塔相对首领夹角为 90°");
  assert.deepEqual(targets(c, row).map(x => x.control), ["life-0-pair-input"]);
  const pair = a.inputs!.pair;
  assert.equal(pair.op, "counted");
  assert.equal(pair.args.n, "2");
  assert.equal(pair.args.object, "塔");
  assert.deepEqual(parameterIssues(c, index), []);
  Object.assign(pair.args, { n: "3", unit: "块", object: "板" });
  assert.equal(parameterIssues(c, index)[0].field, "life-0-pair-n");
  pair.args.n = "2";
  assert.equal(render(), "两块板相对首领夹角为 90°");
  assert.deepEqual(parameterIssues(c, index), []);
  composeInput(a, "pair", "", index);
  assert.equal(a.args.pair, "板");
  composeInput(a, "pair", "counted", index);
  assert.equal(render(), "两板相对首领夹角为 90°");
  const legacy = makeAtom("pairAngle");
  composeInput(legacy, "pair", "counted", index);
  assert.equal(legacy.inputs!.pair.args.object, "塔");
  const target = newClause("select");
  applyEntry(p, target, row, targets(target, row).find(t => t.key === "pool")!);
  const expr = target.parameters!.pool;
  Object.assign(expr.items[0].args, { n: "3", unit: "块", object: "板" });
  assert.equal(renderExpression(expr, target, index), "三块板");
  assert.deepEqual(parameterIssues(target, index), []);
});
