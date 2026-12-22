import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEntry, targets } from "../src/domain/concepts/apply";
import { renderClause } from "../src/domain/render";
import { compatibleSlots, inventory } from "../src/domain/concepts/inventory";
import { clausePlans, compareFields, operationPlans, scopePlans, timingPlan } from "../src/domain/concepts/plans";
import { basis } from "../src/domain/concepts/primitives";
import { clauseStructure, elements, projectStructure, wordElement } from "../src/domain/concepts/resolve";
import { sections, type Operand } from "../src/domain/concepts/steps";
import { concepts, dimensions } from "../src/domain/concepts/words";
import { setSingleEntity } from "../src/domain/entities";
import { indexProject, kinds, modes, type Clause } from "../src/domain/model";
import { inputsFor, operations, optionsFor, type Parameter } from "../src/domain/operations";
import { makeAtom, renderExpression, setExpression, wordAtom } from "../src/domain/parameters";
import { scopePatterns } from "../src/domain/scopes";
import { newClause, templates } from "../src/domain/templates";
import { vocab, vocabularyFor, type Vocabulary } from "../src/domain/vocabulary";
import { scopeInputs } from "../src/domain/scopeInputs";
import { isCombinedWord, wordChoices } from "../src/domain/wordCombinations";
import { formalExamples } from "../src/examples/formal";
import { instances } from "../src/instances";
import { byPlace } from "../src/instances/basic";
import { joined } from "./linkedSelection";

test("各栏、总句与嵌套参数保留所有适用的快捷项，引用后直接展开", () => {
  function check(words: Vocabulary, allowed: string[], source: string) {
    const offered = wordChoices(vocab[words], allowed);
    for (const item of vocab[words].filter(isCombinedWord)) {
      assert.ok(offered.includes(item), source + " / " + item);
      assert.ok(wordAtom(item, allowed), source + " / " + item);
    }
  }
  function checkField(f: Parameter, scope: boolean) {
    if (f.type === "term" && !f.baseOnly && !f.binding) check(f.words, scope ? scopeInputs(f) : inputsFor(f), f.label);
  }
  for (const kind of kinds) {
    const c = newClause(kind);
    for (const f of templates[kind].fields) {
      const words = vocabularyFor(c, f.key);
      if (words) check(words, optionsFor(c, f.key), f.key);
    }
  }
  for (const op of Object.values(operations)) for (const f of Object.values(op.fields)) checkField(f, false);
  for (const op of Object.values(scopePatterns)) for (const f of Object.values(op.fields)) checkField(f, true);
});

const all = inventory();
const terms = all.filter(row => row.kind === "词条");

test("索引可选择单项、嵌套参数或组合，不按名字替换其他绑定，不允许已失效的路径", () => {
  const p = structuredClone(byPlace.project), index = indexProject(p);
  const c = [...index.values()][0].c;
  const row = (id: string) => all.find(r => r.id === id)!;
  const pick = (id: string, control: string) => {
    const choice = row(id), target = targets(c, choice).find(t => t.control === control);
    assert.ok(target, id + "." + control);
    applyEntry(p, c, choice, target);
  };
  const ids = () => [...elements(clauseStructure(c, index, p.entities))].flatMap(item => item.entity ?? []).sort();
  const before = ids();
  assert.equal(before.length, 3);
  pick("外", "target-0-side");
  pick("随机选出", "method");
  pick("本轮未被选中的玩家", "pool");
  pick("上一轮", "pool-0-when");
  pick("咏唱结束时", "at");
  pick("subject", "target-0-group-input");
  assert.match(renderClause(c, index), /咏唱结束时，从上一轮未被选中的玩家中随机选出位于西侧塔外的玩家/);
  assert.deepEqual(ids(), before);
  const old = targets(c, row("本轮")).find(t => t.control === "pool-0-when")!;
  pick("全员", "pool");
  assert.equal(c.parameters!.pool, undefined);
  assert.equal(c.values.pool, "全员");
  assert.throws(() => applyEntry(p, c, row("本轮"), old), /当前不能/);
  assert.deepEqual(ids(), before);
  assert.deepEqual(targets(c, row("上一轮")).map(t => t.control), ["target-0-group-which"]);
  pick("东侧", "target-0-area-place");
  assert.ok(/东侧塔外/.test(renderClause(c, index)));
  assert.equal(ids().length, 2);
  assert.ok(ids().every(id => before.includes(id)));
});
test("检索可以借用其他栏同类的组合，保留常用菜单的次序与类型限制", () => {
  const p = structuredClone(byPlace.project);
  const c = p.phases[0].mechanics[0].clauses[0];
  const pick = (name: string, control: string) => {
    const row = terms.find(r => r.name === name)!;
    const slot = targets(c, row).find(t => t.control === control);
    assert.ok(slot, name + "." + control);
    applyEntry(p, c, row, slot);
  };
  assert.ok(!vocab.pools.includes("塔内玩家"));
  pick("塔内玩家", "pool");
  assert.equal(c.parameters!.pool.items[0].op, "inArea");
  pick("首领所在位置", "target-0-area-place-input");
  assert.equal(c.parameters!.target.items[0].inputs!.area.inputs!.place.op, "actorLocation");
  const effect = newClause("effect");
  setExpression(effect, "action", { items: [makeAtom("direct")] });
  const result = (name: string) => targets(effect, terms.find(r => r.name === name)!).map(t => t.control);
  assert.ok(result("本轮未被选中的玩家").includes("action-0-target-input"));
  assert.ok(result("每座塔内的玩家").includes("action-0-target-input"));
  for (const word of ["该塔", "对应技能", "场上所有对象", "区域中心", "当前 HP"]) {
    assert.ok(!result(word).some(k => k.startsWith("action-0-target")), word);
  }
});

const plans = [operationPlans, scopePlans, clausePlans];

test("词条、操作、总句、模板全覆盖。组合递归终止，保留的基础项须给出处与理由", () => {
  assert.equal(terms.length, 1064);
  assert.equal(terms.filter(x => x.composed).length, 743);
  assert.equal(terms.filter(x => x.preset).length, 96);
  assert.equal(new Set(terms.map(row => row.name)).size, terms.length);
  const used = new Set<string>();
  const steps = new Set<string>();
  for (const entry of terms) {
    const tree = wordElement("用词", entry.name);
    assert.ok(entry.explanation && entry.sources.length);
    for (const node of elements([tree])) {
      used.add(node.value);
      if (node.parts?.length) {
        assert.equal(node.kind, "组合");
        assert.ok(!basis.has(node.value));
      } else {
        assert.ok(["基础词", "数值", "表述", "名称"].includes(node.kind));
        assert.ok(basis.get(node.value)?.section, node.value);
        assert.ok(basis.get(node.value)?.reason);
      }
    }
  }
  assert.deepEqual(compareFields(operationPlans, operations), []);
  assert.deepEqual(compareFields(scopePlans, scopePatterns), []);
  const fieldMap = Object.fromEntries(Object.entries(templates).map(([key, t]) =>
    [key, { fields: Object.fromEntries(t.fields.map(f => [f.key, f])) }]));
  assert.deepEqual(compareFields(clausePlans, fieldMap), []);
  const visit = (item: Operand) => {
    if (typeof item === "string") return;
    if ("basic" in item) {
      steps.add(item.basic);
      assert.ok(sections[item.basic]);
      item.args.forEach(visit);
    } else {
      assert.ok(concepts.has(item.value), item.value);
      for (const node of elements([wordElement(item.role, item.value)])) used.add(node.value);
    }
  };
  for (const group of plans) Object.values(group).forEach(visit);
  visit(timingPlan);
  assert.deepEqual(steps, new Set(Object.keys(sections)));
  assert.deepEqual(used, new Set(concepts.keys()));
});

test("每个条款操作都能从索引定位到可用栏位，所有参数至少有一种改动能改变正文", () => {
  const reachable = new Set<string>();
  const catalogue = all.filter(x => x.kind === "条款操作");
  for (const k of kinds) for (const mode of modes) {
    const c = newClause(k);
    c.time.mode = mode;
    if (k === "area") c.values.shape = "扇形";
    for (const row of catalogue) if (compatibleSlots(c, row).length) reachable.add(row.id);
  }
  assert.deepEqual(reachable, new Set(Object.keys(operations)));
  let checked = 0;
  const c = newClause("effect"), index = new Map();
  for (const [op, item] of Object.entries(operations)) for (const [key, f] of Object.entries(item.fields)) {
    const a = makeAtom(op);
    if (f.when) a.args[f.when.field] = f.when.value;
    const text = () => renderExpression({ items: [a] }, c, index);
    const before = text();
    const values = f.type === "choice" ? f.options : f.type === "number" ? ["2", "3"] : ["示例甲", "示例乙"];
    assert.ok(values.some(v => { a.args[key] = v; return before !== text(); }), op + "." + key);
    checked++;
  }
  assert.equal(checked, 824);
});

test("拆开调整只提供原栏允许的选项，并保留其他维度和当前取值", () => {
  const menus = [...Object.values(vocab), ...Object.values({ ...operations, ...scopePatterns }).flatMap(o =>
    Object.values(o.fields).flatMap(f => f.type === "choice" ? [f.options] : [])),
    ...Object.values(templates).flatMap(t => t.fields.flatMap(f => f.options ? [f.options] : []))];
  for (const list of menus) for (const word of list) {
    const slots = dimensions(word, list);
    assert.equal(new Set(slots.map(s => s.label)).size, slots.length, word);
    for (const axis of slots) {
      assert.ok(axis.alternatives.some(option => option.value === word), word + "／" + axis.label);
      assert.ok(axis.alternatives.every(option => list.includes(option.value)));
      assert.equal(new Set(axis.alternatives.map(o => o.label)).size, axis.alternatives.length);
    }
  }
  const swap = (word: string, list: readonly string[], slot: string, value: string) =>
    dimensions(word, list).find(d => d.label === slot)?.alternatives.find(a => a.label === value)?.value;
  assert.equal(swap("咏唱开始时", vocab.times, "阶段", "结束"), "咏唱结束时");
  assert.equal(swap("持续至战斗结束", vocab.terminations, "事件", "死亡"), "持续至死亡");
  const roles = ["防护", "治疗", "进攻", "非防护", "非治疗"];
  assert.equal(swap("非防护", roles, "职能", "治疗"), "非治疗");
  assert.equal(swap("非防护", roles, "职能", "进攻"), undefined);
  assert.equal(swap("非防护", roles, "范围", "包含"), "防护");
  assert.equal(swap("随机锁定", ["随机锁定", "选出", "随机选出", "锁定"], "取法", "未指定"), "锁定");
  assert.equal(swap("物理斩击", ["物理打击", "物理斩击", "物理", "特殊"], "方式", "打击"), "物理打击");
  assert.equal(swap("全员", vocab.pools, "职能", "治疗"), "治疗玩家");
  assert.equal(swap("非防护玩家", vocab.people, "职能", "进攻"), "非进攻玩家");
  assert.equal(swap("上一轮", vocab.scope, "取样", "当前"), "本轮");
  assert.equal(swap("当前 HP", vocab.values, "属性", "层数"), "当前层数");
  assert.equal(swap("记录的范围", vocab.regions, "取样或基准", "当前"), "当前范围");
  assert.equal(swap("未处于滑行中", vocab.states, "是否正在进行", "是"), "正在滑行");
  assert.equal(swap("范围预兆", vocab.signals, "对象或属性", "落点"), "落点预兆");
  assert.deepEqual(dimensions("未登记术语", ["未登记术语"]), []);
});

test("实例与五份参数工程的有效字段都能追到基础词、数值、实体、命名结果或条款", () => {
  let clauses = 0, shorts = 0;
  for (const { project } of [...instances, ...formalExamples]) {
    const initial = structuredClone(project), index = indexProject(project);
    const structure = projectStructure(project);
    for (const phase of structure.phases) for (const m of phase.mechanics) {
      clauses += m.clauses.length;
      for (const part of elements([...(phase.scope ?? []), ...(m.scope ?? []), ...m.clauses.flatMap(c => c.steps)])) {
        assert.ok(!["原文", "待填"].includes(part.kind), JSON.stringify(part));
        if (part.kind === "操作") assert.ok(Object.hasOwn(sections, part.value), part.value);
        assert.notEqual(part.value, "未指定", part.field);
        if (part.kind === "基础词") assert.ok(basis.has(part.value));
        if (part.entity) assert.equal(project.entities!.find(e => e.id === part.entity)?.name, part.value);
        if (part.ref) assert.ok(index.has(part.ref));
        if (part.short) { assert.ok(part.value.includes(part.short)); shorts++; }
      }
    }
    assert.deepEqual(project, initial);
  }
  assert.equal(clauses, 228);
  assert.ok(shorts >= 35);
});

test("实体、三份命名结果与原文按原 ID 和当前可见性解析。同名不会改成组合或带出隐藏材料", () => {
  const p = structuredClone(byPlace.project), index = indexProject(p);
  const c = [...index.values()][0].c;
  const tree = (c: Clause) => [...elements(clauseStructure(c, index, p.entities))];
  assert.deepEqual(new Set(tree(c).flatMap(x => x.entity ?? [])), new Set(p.entities!.map(e => e.id)));
  const alias = p.entities!.find(e => e.kind === "角色")!;
  alias.name = "本轮未被选中的玩家";
  c.parameters!.target.items[0].args.group = alias.name;
  const group = tree(c).find(e => e.field === "target-0-group")!;
  assert.equal(group.entity, alias.id);
  assert.equal(group.parts, undefined);
  const p2 = joined.project, idx = indexProject(p2);
  const [first, second, third, selected] = [...idx.values()].map(r => r.c);
  const refs = [...elements(clauseStructure(selected, idx, p2.entities))].flatMap(x => x.ref ?? []);
  assert.deepEqual(new Set(refs), new Set([first.id, second.id, third.id]));
  const area = newClause("area");
  Object.assign(area.values, { shape: "圆形", width: "917", origin: "西塔队员", action: "原始  文本" });
  assert.ok(!tree(area).some(n => n.field === "width" || n.value === "917"));
  assert.deepEqual(tree(area).filter(n => n.kind === "原文").map(n => n.value), ["西塔队员", "原始  文本"]);
  const field = wordAtom("本轮未被选中的玩家", ["membership"])!;
  setSingleEntity(field, "pool", alias.id);
  field.args.pool = alias.name;
  setExpression(c, "pool", { items: [field] });
  assert.equal(tree(c).find(x => x.field === "pool-0-pool")!.entity, alias.id);
  p.materials = [{ title: "测试材料", id: "local", text: "不能出现在结构快照中" }];
  assert.doesNotMatch(JSON.stringify(projectStructure(p)), /不能出现在结构快照中/);
});
