import assert from "node:assert/strict";
import { test } from "node:test";
import { examples } from "../src/examples";
import { formalExamples } from "../src/examples/formal";
import { instances } from "../src/instances";
import { exampleTerms } from "../src/examples/entityNames";
import { fileLimit, indexProject, focusOf, newMechanic, newProject, type Clause, type Project } from "../src/domain/model";
import { newClause, templates, timed } from "../src/domain/templates";
import { dependencies, check, parseProject } from "../src/domain/checks";
import { compareCase } from "../src/domain/cases";
import { adjustments } from "../src/domain/ruleParameters";
import { groupFields, ruleGroup } from "../src/domain/ruleGroups";
import { renderClause } from "../src/domain/render";
import { collectRules, parseRules, ruleProject, type RuleSet } from "../src/domain/rules";
import { availableTargets, fileSource, ruleHits, searchRules, selectedField } from "../src/domain/ruleSearch";
import { compatibleFields, distinctAliases, emptyBindings, matchEntities, prepareTransfer, referenceChoices } from "../src/domain/transfer";
import { addEntity, renameEntity } from "../src/domain/entities";
import { ruleJSON } from "../src/ruleLibrary";

const king = examples[2].project;
const row = (id: string) => indexProject(king).get(id)!;
const tower = row("hits").m;
const towerRules = () => collectRules({ project: king, mechanic: tower, ids: tower.clauses.map(c => c.id),
  label: "逐击塔", known: exampleTerms.m11s });
function blank() {
  const project = { ...newProject(), name: "合成测试", duty: "example_test", short: "测试" };
  return { project, focus: focusOf(project) };
}
function choose(rules: RuleSet, project: Project, target?: Clause) {
  const pick = emptyBindings();
  pick.entities = matchEntities(rules.entities, project, pick.entities);
  const index = indexProject(project);
  for (const input of rules.external) {
    const rows = referenceChoices(rules, input, index, target);
    assert.ok(rows.length, input.name);
    pick.references.set(input.id, rows[0].c.id);
  }
  return pick;
}
function fixtures() {
  return examples.flatMap(({ project }) => project.phases.flatMap(phase => phase.mechanics.map(mechanic => ({
    project, mechanic, known: exampleTerms[project.duty], label: mechanic.title,
    ids: mechanic.clauses.map(c => c.id),
  }))));
}
function emptyIn(to: Project) {
  const project = structuredClone(to);
  const target = newMechanic("跨副本测试");
  project.phases[0].mechanics.push(target);
  const focus = focusOf(project, { mechanic: target.id });
  return { project, focus, target };
}

test("五份练习按名称检索时同名机制优先，仍能找到在正文中提到该词的前置机制", () => {
  const hits = ruleHits(examples.map(({ project }) => ({
    project, id: project.duty, group: project.duty, label: project.duty.toUpperCase(),
  })));
  assert.deepEqual(searchRules(hits, "", " "), hits);
  for (const { project, start } of examples) {
    const expected = indexProject(project).get(start)!.m;
    const result = searchRules(hits, "", project.duty.toUpperCase() + " " + expected.title);
    assert.equal(result[0].mechanic, expected);
    if (project.duty === "m12s") assert.ok(result.slice(1).some(hit => hit.mechanic.title === "心象投影"));
  }
  assert.equal(searchRules(hits, "m12s", "时空")[0].mechanic.title, "时空重现");
});

test("五份示例整组交叉复用，验证 152 组、452 条和 44 个人数判例", () => {
  const baseline = JSON.stringify(examples);
  let groups = 0, clauses = 0, cases = 0, external = 0;
  for (const item of fixtures()) {
    const source = indexProject(item.project);
    const rules = parseRules(JSON.parse(ruleJSON(collectRules(item))));
    const json = JSON.stringify(rules);
    for (const other of examples) {
      if (other.project === item.project) continue;
      const dest = emptyIn(other.project);
      const pick = choose(rules, dest.project);
      const result = prepareTransfer(rules, dest, pick);
      assert.deepEqual(parseProject(JSON.parse(JSON.stringify(result.project))), result.project);
      assert.equal(JSON.stringify(rules), json);
      assert.equal(dest.target.clauses.length, 0);
      assert.equal(result.clauses.length, item.mechanic.clauses.length);
      const index = indexProject(result.project);
      const target = index.get(result.focus.clause)!.m;
      const expected = new Map(item.ids.map((id, i) => [id, result.clauses[i].id]));
      for (const [i, c] of result.clauses.entries()) {
        const original = item.mechanic.clauses[i];
        assert.ok(!source.has(c.id) && !indexProject(dest.project).has(c.id));
        assert.equal(c.name, original.name);
        assert.equal(c.kind, original.kind);
        assert.equal(c.evidence, "");
        assert.equal(c.original, undefined);
        assert.equal(!!c.gap, !!(original.gap || original.impact));
        const before = dependencies(original), after = dependencies(c);
        for (const ref of before) {
          if (expected.has(ref)) {
            assert.ok(after.includes(expected.get(ref)!));
          } else {
            const input = rules.external.find(x => x.name === source.get(ref)!.c.name)!;
            assert.ok(after.includes(pick.references.get(input.id)!));
            external++;
          }
        }
        for (const id of after) assert.ok(index.get(id));
        if (before.every(id => expected.has(id))) {
          assert.equal(renderClause(c, index), renderClause(original, source), item.label + " " + c.name);
        }
      }
      assert.equal(result.cases, item.mechanic.cases.length);
      for (const scene of target.cases) assert.deepEqual(compareCase(target, scene, index), []);
      assert.deepEqual(check(result.project).filter(i => i.level === "阻塞"), []);
      groups++; clauses += result.clauses.length; cases += result.cases;
    }
  }
  assert.deepEqual({ groups, clauses, cases, external }, { groups: 152, clauses: 452, cases: 44, external: 8 });
  assert.equal(JSON.stringify(examples), baseline);
});

function fields(c: Clause) {
  const skip = ["ref", "alias", "text", "display"];
  const keys = templates[c.kind].fields.filter(f => !skip.includes(f.key) && (!f.visible || f.visible(c.values))).map(f => f.key);
  if (timed(c.kind)) keys.push(c.time.mode === "指定时点" ? "at" : "qualifier");
  return keys;
}

test("113 条逐条取用到另外四个副本，按需补齐当前机制的全部前置引用", () => {
  let single = 0, related = 0, external = 0;
  for (const item of fixtures()) for (const selected of item.mechanic.clauses) {
    const source = indexProject(item.project);
    const required = new Set([selected.id]);
    for (const id of required) for (const dep of dependencies(source.get(id)!.c)) {
      if (source.get(dep)?.m === item.mechanic) required.add(dep);
    }
    const rules = parseRules(collectRules({ ...item, ids: [selected.id], includeDependencies: true }));
    for (const other of examples) {
      if (other.project === item.project) continue;
      const dest = emptyIn(other.project);
      const result = prepareTransfer(rules, dest, choose(rules, dest.project));
      const desired = item.mechanic.clauses.filter(c => required.has(c.id)).map(c => c.name);
      assert.deepEqual(result.clauses.map(c => c.name), desired);
      const output = indexProject(result.project);
      for (const c of result.clauses) for (const ref of dependencies(c)) assert.ok(output.has(ref));
      if (required.size > 1) related++;
      if (rules.external.length) external++;
      single++;
    }
  }
  assert.deepEqual({ single, related, external }, { single: 452, related: 152, external: 8 });
});

test("五份示例逐栏交叉复用，1484 次逐字比较，含 480 个组合参数实例", () => {
  let copied = 0, expressions = 0;
  for (const item of fixtures()) {
    const index = indexProject(item.project);
    for (const original of item.mechanic.clauses) for (const field of fields(original)) {
      const before = selectedField(original, field, index);
      if (!before) continue;
      const rules = parseRules(JSON.parse(ruleJSON(collectRules({ ...item, ids: [original.id], field, includeDependencies: true }))));
      for (const other of examples) {
        if (other.project === item.project) continue;
        const dest = emptyIn(other.project);
        const c = newClause(original.kind);
        if (original.kind === "area") c.values.shape = original.values.shape;
        if (field === "qualifier") c.time.mode = original.time.mode;
        dest.target.clauses.push(c);
        dest.focus.clause = c.id;
        const result = prepareTransfer(rules, { ...dest, field }, choose(rules, dest.project, c), field);
        const output = indexProject(result.project);
        const target = output.get(c.id)!;
        assert.equal(result.focus.clause, c.id);
        assert.equal(result.clauses.at(-1)!.id, c.id);
        assert.equal(target.m.clauses.length, rules.clauses.length);
        assert.equal(selectedField(target.c, field, output), before, original.id + "." + field);
        assert.equal(result.cases, 0);
        for (const added of result.clauses.slice(0, -1)) {
          for (const ref of dependencies(added)) assert.ok(output.has(ref));
        }
        copied++;
        if (original.parameters?.[field]) expressions++;
      }
    }
  }
  assert.deepEqual({ copied, expressions }, { copied: 1484, expressions: 480 });
});

test("通用实例的每个有效栏、完整时序和属性组可分别写入五份工程，保留目标锚点和附带依赖", () => {
  let total = 0, parameters = 0, timing = 0, groups = 0;
  for (const { project } of instances) {
    const mechanic = project.phases[0].mechanics[0];
    const index = indexProject(project);
    for (const c of mechanic.clauses) {
      const keys = fields(c);
      const group = ruleGroup(c.kind);
      if (group) keys.push(group.key);
      if (timed(c.kind)) keys.push("timing");
      for (const field of keys) {
        const before = selectedField(c, field, index);
        if (!before) continue;
        const pack = collectRules({ project, mechanic, ids: [c.id], label: c.name, known: [], field, includeDependencies: true });
        const rules = parseRules(JSON.parse(ruleJSON(pack)));
        assert.deepEqual(rules.external, []);
        for (const other of formalExamples) {
          const dest = emptyIn(other.project);
          const target = newClause(c.kind, "保留目标标题");
          if (c.kind === "area") target.values.shape = c.values.shape;
          if (field === "qualifier") {
            const anchor = newClause("status", "目标工程的时间来源");
            const original = index.get(c.time.ref)!.c;
            if (original.kind === "status") {
              anchor.values.op = original.values.op;
              anchor.values.status = original.values.status;
            }
            dest.target.clauses.push(anchor);
            target.time.mode = c.time.mode;
            target.time.ref = anchor.id;
          }
          dest.target.clauses.push(target);
          dest.focus.clause = target.id;
          const result = prepareTransfer(rules, { ...dest, field }, choose(rules, dest.project, target), field);
          const output = indexProject(result.project);
          const copy = output.get(target.id)!.c;
          const expected = field === "timing" && c.time.mode !== "指定时点" ?
            before.replace(index.get(c.time.ref)!.number, output.get(copy.time.ref)!.number) : before;
          assert.equal(selectedField(copy, field, output), expected, mechanic.title + " · " + c.name + " · " + field);
          assert.equal(copy.name, target.name);
          if (field === "qualifier") assert.equal(copy.time.ref, target.time.ref);
          for (const added of result.clauses.slice(0, -1)) {
            for (const ref of dependencies(added)) assert.ok(output.has(ref));
          }
          if (field === "timing") timing++;
          else if (field === group?.key) groups++;
          else {
            total++;
            if (c.parameters?.[field]) parameters++;
          }
        }
      }
    }
  }
  assert.deepEqual({ total, parameters, timing, groups }, { total: 1875, parameters: 1425, timing: 570, groups: 75 });
});

test("完整时序在 448 次跨副本应用后保留模式、延迟、事件限定及替换后的引用", () => {
  let total = 0;
  for (const item of fixtures()) {
    const index = indexProject(item.project);
    for (const c of item.mechanic.clauses) {
      if (!timed(c.kind)) continue;
      const field = "timing";
      const before = selectedField(c, field, index);
      const data = collectRules({ ...item, ids: [c.id], field, includeDependencies: true });
      const rules = parseRules(JSON.parse(ruleJSON(data)));
      for (const other of examples) {
        if (other.project === item.project) continue;
        const dest = emptyIn(other.project);
        const current = newClause("effect", "保留我的效果");
        current.values.action = "自身恢复体力";
        dest.target.clauses.push(current);
        dest.focus.clause = current.id;
        const result = prepareTransfer(rules, { ...dest, field }, choose(rules, dest.project, current), field);
        const output = indexProject(result.project);
        const copy = output.get(current.id)!.c;
        assert.equal(copy.time.mode, c.time.mode);
        assert.equal(copy.values.action, current.values.action);
        if (c.time.mode === "延迟") assert.equal(copy.time.seconds, c.time.seconds);
        if (c.time.mode !== "指定时点") {
          const old = index.get(c.time.ref)!, mapped = output.get(copy.time.ref)!;
          assert.ok(mapped);
          assert.notEqual(old.c.id, mapped.c.id);
          assert.equal(selectedField(copy, field, output), before.replace(old.number, mapped.number));
        } else assert.equal(selectedField(copy, field, output), before);
        total++;
      }
    }
  }
  assert.equal(total, 448);
});

test("超过工程容量时保留目标原稿和来源，不写入部分实体或条款", () => {
  const dest = blank();
  dest.project.manuscript = "";
  dest.project.manuscript = "a".repeat(fileLimit - Buffer.byteLength(JSON.stringify(dest.project)) - 16);
  const before = JSON.stringify(dest.project);
  const rules = towerRules();
  const snapshot = JSON.stringify(rules);
  assert.throws(() => prepareTransfer(rules, dest, choose(rules, dest.project)), /4 MiB/);
  assert.equal(JSON.stringify(dest.project), before);
  assert.equal(JSON.stringify(rules), snapshot);
});

test("单栏取用合并待核提醒，验证目标环形半径和没有间隔时的轮次", () => {
  const run = (c: Clause, target: Clause, field: string) => {
    const src = blank(), dest = blank();
    const mechanic = src.project.phases[0].mechanics[0];
    mechanic.clauses.push(c);
    dest.project.phases[0].mechanics[0].clauses.push(target);
    dest.focus.clause = target.id;
    const rules = collectRules({ project: src.project, mechanic, ids: [c.id], label: "试验", field });
    return prepareTransfer(rules, { ...dest, field }, choose(rules, dest.project, target), field).clauses[0];
  };
  const a = newClause("area"), b = newClause("area");
  a.values.shape = b.values.shape = "环形";
  a.values.inner = "7";
  a.values.outer = "10";
  b.values.outer = "6";
  a.gap = "不复制的细节";
  b.gap = "目标的待核内容";
  assert.throws(() => run(a, b, "inner"), /外半径须大于内半径/);
  a.values.inner = "5";
  const named = run(a, b, "inner");
  assert.equal(named.gap, "目标的待核内容\n原规则有待核项，请按本副本资料核对。");
  assert.equal(run(a, named, "inner").gap, named.gap);
  const c = newClause("repeat");
  c.values.counts = "4、0、6";
  assert.throws(() => run(c, newClause("repeat"), "counts"), /判定次数应为正整数/);
});

test("五份示例的 15 组关联属性分别取用到其他四个副本，只覆盖指定参数", () => {
  const totals = new Map<string, number>();
  for (const item of fixtures()) for (const c of item.mechanic.clauses) {
    const group = ruleGroup(c.kind);
    if (!group) continue;
    const field = group.key;
    const rules = parseRules(JSON.parse(ruleJSON(collectRules({ ...item, field, ids: [c.id], includeDependencies: true }))));
    assert.equal(rules.external.length + rules.entities.length + rules.cases.length, 0);
    assert.equal(rules.clauses.length, 1);
    for (const other of examples) {
      if (other.project === item.project) continue;
      const dest = emptyIn(other.project);
      const target = newClause(c.kind);
      target.time.at = "原有时点";
      dest.target.clauses.push(target);
      dest.focus.clause = target.id;
      const expected = structuredClone(target);
      for (const f of groupFields(c, field)!) expected.values[f.key] = c.values[f.key];
      if (c.gap.trim() || c.impact.trim()) expected.gap = "原规则有待核项，请按本副本资料核对。";
      const result = prepareTransfer(rules, { ...dest, field }, emptyBindings(), field);
      assert.deepEqual(result.clauses, [expected]);
      totals.set(field, 1 + (totals.get(field) ?? 0));
    }
  }
  assert.deepEqual(Object.fromEntries(totals), { geometry: 20, cadence: 8, headcount: 32 });
});

test("沿用形状和尺寸不改变原点、朝向、效果和其他形状的备用尺寸", () => {
  const dimensions = {
    圆形: { radius: "4.5" }, 环形: { inner: "2", outer: "9" },
    扇形: { radius: "6", angle: "90" }, 直线: { width: "3", length: "14" },
  };
  for (const [shape, sizes] of Object.entries(dimensions)) {
    const src = blank(), dest = blank();
    const mechanic = src.project.phases[0].mechanics[0];
    const c = newClause("area");
    Object.assign(c.values, { shape, origin: "来源原点", direction: "来源朝向", action: "来源动作" }, sizes);
    mechanic.clauses.push(c);
    const field = "geometry";
    const input = collectRules({ project: src.project, mechanic, ids: [c.id], label: "测试范围", field });
    const json = ruleJSON(input);
    assert.doesNotMatch(json, /来源原点|来源朝向|来源动作/);
    const rules = parseRules(JSON.parse(json));
    const result = rules.clauses[0];
    const target = newClause("area");
    Object.assign(target.values, { origin: "场心", shape: "直线", direction: "正北", width: "13", length: "28", action: "击退" });
    dest.project.phases[0].mechanics[0].clauses.push(target);
    dest.focus.clause = target.id;
    assert.equal(adjustments(rules)[0].items.length, Object.keys(sizes).length);
    assert.deepEqual(availableTargets(target, result, field).map(f => f.key), [field]);
    assert.deepEqual(availableTargets(newClause("effect"), result, field), []);
    const selected = ruleHits([fileSource(rules, "范围")], target, field)[0].choices[0];
    assert.ok(selected.text.includes(shape));
    for (const value of Object.values(sizes)) assert.ok(selected.text.includes(value));
    const apply = () => prepareTransfer(rules, { ...dest, field }, emptyBindings(), field);
    const copy = apply().clauses[0];
    assert.deepEqual(copy.values, { ...target.values, shape, ...sizes });
    if (shape === "扇形") {
      result.values.angle = "370";
      assert.throws(apply, /开角不能超过/);
    } else if (shape === "环形") {
      result.values.inner = result.values.outer;
      assert.throws(apply, /外半径须大于/);
    }
    assert.equal(target.values.width, "13");
  }
});

test("重复判定和人数条件可以成组提取，保留目标名单、效果与原判例预期", () => {
  for (const [id, field, changes] of [
    ["hits", "cadence", { counts: "4、5", interval: "1.5" }],
    ["share", "headcount", { compare: "恰好", threshold: "2" }],
  ] as const) {
    const options = { project: king, mechanic: tower, ids: [id], field, label: "测试" };
    const rules = parseRules(collectRules({ ...options, includeDependencies: true }));
    assert.equal(rules.external.length + rules.entities.length + rules.cases.length, 0);
    assert.equal(rules.clauses.length, 1);
    assert.doesNotMatch(ruleJSON(rules), /本击参与者|大冲击|霸王|本轮塔/);
    const source = row(id);
    Object.assign(rules.clauses[0].values, changes);
    const result = prepareTransfer(rules, { project: king, focus: source.focus, field }, emptyBindings(), field);
    const updated = result.clauses[0];
    assert.deepEqual(updated, { ...source.c, values: { ...source.c.values, ...changes } });
    assert.deepEqual(indexProject(result.project).get(id)!.m.cases, tower.cases);
    assert.equal(result.caseIssues.length > 0, field === "headcount");
  }
});

test("单栏快照只向兼容字段提供选项，排除整组插入与无关正文", () => {
  const field = "yes";
  const rules = collectRules({ project: king, mechanic: tower, ids: ["share"], field, label: "分摊" });
  const json = ruleJSON(rules);
  assert.doesNotMatch(json, /大冲击|霸王|每轮获得增伤|分摊与空塔/);
  const source = fileSource(JSON.parse(json), "share.mmw.rules.json");
  const effect = newClause("effect");
  assert.deepEqual(availableTargets(effect, rules.clauses[0], field).map(f => f.key), ["action"]);
  assert.equal(ruleHits([source], effect, "action").length, 1);
  assert.equal(ruleHits([source], effect, "condition").length, 0);
  assert.throws(() => prepareTransfer(rules, blank(), emptyBindings()), /规则类型/);
  assert.throws(() => parseRules({ ...rules, field: "alias" }), /不能单独复用/);
  const extra = newClause("effect", "不应出现");
  assert.throws(() => parseRules({ ...rules, clauses: [...rules.clauses, extra] }), /本栏依赖/);
});

test("显式选择本副本实体，改名与结果名同步，来源快照独立，人数判例可不带入", () => {
  const rules = towerRules();
  const dest = blank();
  const actor = addEntity(dest.project, "角色", "甲方首领");
  assert.throws(() => prepareTransfer(rules, dest, emptyBindings()), /请绑定/);
  const pick = emptyBindings();
  const original = rules.entities.find(e => e.name === "霸王")!;
  pick.entities.set(original.id, { ...actor, kind: "对象" });
  assert.throws(() => prepareTransfer(rules, dest, chooseWrong()), /同类实体/);
  function chooseWrong() {
    return { ...pick, entities: matchEntities(rules.entities, dest.project, pick.entities) };
  }
  pick.entities.set(original.id, actor);
  pick.entities = matchEntities(rules.entities, dest.project, pick.entities);
  pick.aliases.set("r2", "训练塔");
  pick.aliases.set("r3", "本击名单");
  const first = prepareTransfer(rules, dest, pick);
  assert.equal(first.added, 2);
  assert.equal(first.cases, 2);
  assert.equal(first.clauses[0].values.actor, actor.name);
  assert.match(renderClause(first.clauses[2], indexProject(first.project)), /「训练塔」/);
  assert.match(renderClause(first.clauses[3], indexProject(first.project)), /「本击名单」.*甲方首领/);
  renameEntity(first.project, actor.id, "训练首领");
  assert.match(renderClause(first.clauses[3], indexProject(first.project)), /训练首领/);
  assert.ok(!JSON.stringify(rules).includes("训练首领"));
  assert.equal(actor.name, "甲方首领");
  const second = choose(rules, first.project);
  second.entities.set(original.id, first.project.entities!.find(e => e.id === actor.id)!);
  second.aliases = new Map(pick.aliases);
  assert.throws(() => prepareTransfer(rules, first, second), /重名/);
  second.aliases = distinctAliases(rules.clauses, first.clauses, pick.aliases);
  second.withCases = false;
  const again = prepareTransfer(rules, first, second);
  assert.equal(again.added, 0);
  assert.equal(again.cases, 0);
  assert.match(renderClause(again.clauses[3], indexProject(again.project)), /「本击名单（2）」/);
  assert.deepEqual(check(again.project).filter(i => i.level === "阻塞" || i.field === "cases"), []);
});

test("跨副本适用范围单独确认，可追加或新建机制。参数调整不会覆盖来源判例预期", () => {
  const dest = { project: structuredClone(king), focus: row("hits").focus };
  const p = dest.project.phases.find(p => p.id === dest.focus.phase)!;
  const previous = p.mechanics.find(m => m.id === dest.focus.mechanic)!;
  previous.scope = "本机制总句";
  const input = fixtures().find(item => item.label === "笼中地狱")!;
  const rules = parseRules(JSON.parse(ruleJSON(collectRules(input))));
  const choices = choose(rules, dest.project);
  assert.ok(rules.context!.mechanic.includes("每塔恰有 1 人"));
  const plain = prepareTransfer(rules, dest, choices);
  const current = indexProject(plain.project).get(plain.focus.clause)!.m;
  assert.equal(current.scope, previous.scope);
  const append = prepareTransfer(rules, { ...dest, appendScope: "另加条件" }, choices);
  assert.equal(indexProject(append.project).get(append.focus.clause)!.m.scope, "本机制总句\n另加条件");
  const fresh = prepareTransfer(rules, { ...dest, create: "新塔", appendScope: rules.context!.mechanic }, choices);
  const added = indexProject(fresh.project).get(fresh.focus.clause)!;
  assert.equal(added.m.title, "新塔");
  assert.equal(added.m.scope, rules.context!.mechanic);
  assert.equal(added.p.mechanics.indexOf(added.m), p.mechanics.indexOf(previous) + 1);
  assert.equal(previous.scope, "本机制总句");
  assert.throws(() => prepareTransfer(rules, { ...dest, create: " " }, choices), /新建的机制名/);

  const source = towerRules();
  const adjusted = structuredClone(source);
  const values = adjustments(adjusted);
  assert.equal(values.flatMap(r => r.items).length, 26);
  const move = (i: number, key: string, value: string) => {
    const item = values.find(row => row.i === i)!.items.find(x => x.label === key)!;
    item.write(adjusted.clauses[i], value);
  };
  move(3, "人数", "2");
  move(1, "数量与对象 · 半径", "5.5");
  move(2, "每轮次数", "6，7，8");
  const target = blank();
  const prepared = prepareTransfer(adjusted, target, choose(adjusted, target.project));
  assert.equal(prepared.clauses[2].values.counts, "6，7，8");
  assert.match(renderClause(prepared.clauses[1], indexProject(prepared.project)), /半径 5.5 米/);
  assert.ok(prepared.caseIssues.some(s => s.includes("预期成立，当前不成立")));
  assert.equal(prepared.cases, 2);
  assert.equal(source.clauses[3].values.threshold, "1");
  assert.deepEqual(adjusted.cases, source.cases);
  move(1, "数量与对象 · 半径", "-1");
  assert.throws(() => prepareTransfer(adjusted, target, choose(adjusted, target.project)), /正数/);
});

test("外部依赖即便同名同 ID 也得选。列表类型与可能形成环路的来源受限", () => {
  const options = { project: king, mechanic: tower, ids: ["share"], label: "分摊" };
  const group = collectRules(options);
  assert.equal(group.cases.length, 0);
  const target = { project: king, focus: row("hits").focus };
  const pick = emptyBindings();
  pick.entities = matchEntities(group.entities, king, pick.entities);
  assert.throws(() => prepareTransfer(group, target, pick), /逐击选取/);
  pick.references.set(group.external[0].id, "tower");
  assert.throws(() => prepareTransfer(group, target, pick), /逐击选取/);
  const complete = collectRules({ ...options, includeDependencies: true });
  assert.equal(complete.clauses.length, 4);
  assert.equal(complete.cases.length, 2);
  assert.equal(complete.external.length, 0);
  const field = collectRules({ ...options, field: "yes" });
  const choices = referenceChoices(field, field.external[0], indexProject(king), row("tower").c);
  assert.ok(!choices.some(r => r.c.id === "hits"));
  const b = choose(field, king);
  b.references.set(field.external[0].id, "hits");
  assert.throws(() => prepareTransfer(field, { ...target, field: "action" }, b, "yes"), /逐击选取/);
  assert.equal(compatibleFields(row("share").c, row("hits").c, "interval").length, 0);
  assert.throws(() => prepareTransfer(field, { ...target, field: "interval" }, b, "yes"), /不兼容/);
});

test("只沿用当前字段的生效部分，补齐来源与读取取值时的一致性", () => {
  const project = examples[0].project;
  const reader = [...indexProject(project).values()].find(r => r.c.kind === "read")!;
  const origin = row("fire-replay");
  const base = { project: king, mechanic: origin.m, ids: [origin.c.id], label: "读范围", field: "value" };
  const simple = collectRules(base);
  assert.equal(simple.external.length, 1);
  assert.equal(referenceChoices(simple, simple.external[0], indexProject(project), reader.c).length, 0);
  const full = collectRules({ ...base, includeDependencies: true });
  const result = prepareTransfer(full, { project, focus: reader.focus, field: "value" }, choose(full, project), "value");
  const copy = result.clauses.at(-1)!;
  assert.equal(copy.id, reader.c.id);
  assert.equal(copy.values.action, reader.c.values.action);
  assert.notEqual(copy.values.ref, reader.c.values.ref);
  assert.deepEqual(copy.parameters!.value.items[0].args.result, { ref: copy.values.ref });
  assert.deepEqual(check(result.project).filter(i => i.level === "阻塞"), []);
  const hits = ruleHits([{ id: "source", label: "M11S", group: "M11S", project: king }], reader.c, "value");
  assert.ok(searchRules(hits, "M11S", "火痕 读取").length);
  assert.ok(!hits.flatMap(h => h.choices).some(o => o.clause.kind === "record"));
  assert.equal(ruleProject(towerRules()).phases[0].mechanics[0].clauses.length, 4);
});
