import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { check, dependencies, parseProject } from "../src/domain/checks";
import { holders, removeEntity, renameEntity } from "../src/domain/entities";
import { markdown, strategy } from "../src/domain/export";
import { atomPaths, focusOf, indexProject, key, newProject, type Clause, type Mechanic, type Project } from "../src/domain/model";
import { activeExpressions, makeAtom, parameterIssues, removePart, renderExpression, setLink } from "../src/domain/parameters";
import { renderClause } from "../src/domain/render";
import { adjustments } from "../src/domain/ruleParameters";
import { collectRules, currentRules, parseRules, ruleContext, type RuleSet } from "../src/domain/rules";
import { fixedText } from "../src/domain/ruleTerms";
import { relations } from "../src/domain/relations";
import { newScopeRule, scopeEntityIds, scopePatterns, scopeProblems, scopeText, scopeUses } from "../src/domain/scopes";
import { templates, timed } from "../src/domain/templates";
import { vocab } from "../src/domain/vocabulary";
import { emptyBindings, matchEntities, prepareTransfer, retargetMechanic } from "../src/domain/transfer";
import { examples } from "../src/examples";
import { convertInstances, formalExamples, matchingInstances } from "../src/examples/formal";
import { profiles } from "../src/examples/profiles";
import { indexReadings, matchingReadings } from "../src/examples/review";
import { families, instanceRules, instances } from "../src/instances";
import { ruleJSON } from "../src/ruleLibrary";
import { nameSlots, neutralSelection, neutralVariant } from "../src/instances/variant";
import { exampleTerms } from "../src/examples/entityNames";
import { tips } from "../src/instances/tips";

const all = (p: Project) => p.phases.flatMap(phase => phase.mechanics);
const instance = (id: string) => structuredClone(instances.find(item => item.id === id)!.project);
const rows = (id: string) => all(instance(id))[0].clauses;
const blank = () => ({ ...newProject(), duty: "test_instance", short: "试算", name: "实例演练" });
const issues = (p: Project) => check(p).filter(i => i.level === "阻塞" || i.field === "cases");
const group = (project: Project, m: Mechanic) => collectRules({
  project, mechanic: m, ids: m.clauses.map(c => c.id), label: m.title, known: [],
});

test("以 38 个中性实例重建示例的参数，五份攻略正文、注记、引用及判例逐项不变", () => {
  const covered = new Set<string>();
  let pending = 0, cases = 0, clauses = 0, scopes = 0, parts = 0;
  for (const [i, item] of formalExamples.entries()) {
    const original = examples[i].project;
    const p = item.project;
    assert.notEqual(original, p);
    assert.deepEqual(strategy(p), strategy(original));
    assert.equal(markdown(p, true), markdown(original, true));
    assert.deepEqual(issues(p), []);
    assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p))), p);
    const source = indexProject(original), index = indexProject(p);
    for (const [j, m] of all(p).entries()) {
      const base = all(original)[j];
      const id = profiles[base.id][0];
      covered.add(id);
      assert.equal(m.id, base.id);
      assert.equal(m.title, base.title);
      assert.equal(m.scope, "");
      assert.equal(scopeText(m, p.entities), base.scope);
      if (m.scopeRules) scopes++;
      parts += m.scopeRules?.length ?? 0;
      assert.deepEqual(m.cases, base.cases);
      cases += m.cases.length;
      const pack = parseRules(group(p, m));
      assert.deepEqual(fixedText(pack.clauses, pack.entities), [], m.title);
      assert.equal(ruleContext(pack), base.scope);
      const generic = instanceRules(instances.find(i => i.id === id)!);
      assert.equal(generic.clauses.length, m.clauses.length + pack.external.length);
      assert.deepEqual(generic.pending, pack.pending);
      pending += pack.pending.length;
      for (const c of m.clauses) {
        const before = source.get(c.id)!.c;
        assert.equal(renderClause(c, index), renderClause(before, source));
        assert.deepEqual(dependencies(c).sort(), dependencies(before).sort());
        for (const k of ["name", "gap", "evidence", "original", "impact", "kind", "output"] as const) assert.equal(c[k], before[k]);
        clauses++;
      }
    }
  }
  assert.deepEqual({ clauses, pending, cases, scopes, parts }, { clauses: 113, pending: 16, cases: 11, scopes: 9, parts: 11 });
  assert.deepEqual(covered, new Set(instances.map(item => item.id)));
});

test("旧示例转换须选择匹配组，只处理未改写内容，保留新增判例、批注、非匹配组和资料", () => {
  for (const [i, sample] of examples.entries()) {
    const p = parseProject(JSON.parse(JSON.stringify(sample.project)));
    const allowed = new Set(matchingInstances(p).map(m => m.id));
    const applied = convertInstances(p, allowed);
    assert.deepEqual(applied, formalExamples[i].project);
    assert.deepEqual(matchingInstances(applied), []);
  }
  const p = structuredClone(examples[2].project);
  p.materials = [{ id: "new", title: "试验", text: "作者资料" }];
  p.entities = [{ id: "m11s-term-2", kind: "角色", name: "作者自建" }];
  const index = indexProject(p);
  const { m, c } = index.get("hits")!;
  c.evidence = "自行核对";
  m.cases[0].input = 8;
  m.lesson = "新补充的说明";
  const other = all(p)[0];
  other.clauses[0].name = "修改过的条款";
  assert.throws(() => convertInstances(p, new Set([other.id])), /不再一致/);
  const before = structuredClone(p);
  const result = convertInstances(p, new Set([m.id]));
  assert.deepEqual(p, before);
  assert.deepEqual(all(result).filter(row => row.id !== m.id), all(p).filter(row => row.id !== m.id));
  assert.equal(markdown(result, true), markdown(p, true));
  assert.deepEqual(result.materials, p.materials);
  assert.deepEqual(result.entities![0], p.entities[0]);
  assert.deepEqual(indexProject(result).get("hits")!.m.cases, m.cases);
  assert.equal(indexProject(result).get("hits")!.c.evidence, "自行核对");
});

test("中性规则的每个生效参数都能追溯到选项、数值控件、实体或结果，不靠附加副本词表消除固定文字", () => {
  assert.equal(families.length, 6);
  assert.equal(instances.length, 38);
  assert.deepEqual(new Set(Object.keys(tips)), new Set(instances.map(item => item.id)));
  let total = 0;
  for (const item of instances) {
    const pack = instanceRules(item);
    assert.deepEqual(issues(item.project), []);
    assert.deepEqual(pack.external, []);
    assert.equal(parseRules(pack).instance, true);
    assert.deepEqual(parseRules(JSON.parse(ruleJSON(pack))), pack);
    assert.deepEqual(fixedText(pack.clauses, pack.entities), [], item.title);
    assert.deepEqual(relations(pack.clauses, pack.context?.mechanicRules), [], item.title);
    assert.doesNotMatch(ruleJSON(pack), /M(?:9|1[012])S|绝妖星|碎心踢|霸王|深蓝|大冲击|诅咒|蝙蝠|时空重现|死亡波涛|Curse of|极限浪波/i);
    const fields = new Set(adjustments(pack, true).flatMap(row => row.items.map(item => item.id)));
    for (const [i, c] of pack.clauses.entries()) {
      total++;
      assert.notEqual(c.kind, "text");
      const prefix = "tune-" + i + "-";
      const values = { ...c.values };
      if (timed(c.kind)) {
        const clock = c.time.mode === "指定时点" ? "at" : "qualifier";
        values[clock] = c.time[clock];
      }
      for (const [name, value] of Object.entries(values)) {
        if (!value || c.parameters?.[name] || ["alias", "ref"].includes(name)) continue;
        const shape = name === "shape" && templates[c.kind].fields.some(f => f.key === name && f.options?.includes(value));
        const entity = c.mentions?.some(m => m.field === name);
        assert.ok(shape || entity || fields.has(prefix + name), [item.id, c.name, name, value].join(" "));
      }
      for (const [field, expression] of activeExpressions(c)) for (const [j, root] of expression.items.entries()) {
        for (const { atom, path } of atomPaths(root)) {
          for (const [key, value] of Object.entries(atom.args)) {
            if (typeof value !== "string" || atom.mentions?.some(m => m.field === key)) continue;
            assert.ok(fields.has(prefix + [field, j, ...path, key].join("-")), [item.id, c.name, atom.op, key].join(" "));
          }
        }
      }
    }
  }
  assert.equal(total, 115);
});

function transplant(rules: RuleSet, project: Project) {
  const pick = emptyBindings();
  for (const [i, e] of rules.entities.entries()) pick.entities.set(e.id, { ...e, id: key(), name: "演练" + e.kind + (i + 1) });
  for (const [i, c] of rules.clauses.entries()) if (c.values.alias) pick.aliases.set(c.id, "演练结果" + (i + 1));
  return prepareTransfer(rules, {
    project, focus: focusOf(project), create: indexProject(project).size ? "新的" + rules.label : undefined,
    scopeRules: rules.context?.mechanicRules,
  }, pick);
}

test("38 × 5 次跨副本编入，逐一改绑全部实体及结果名，来源、目标原稿和外部条款互不污染", () => {
  const before = JSON.stringify(formalExamples);
  let count = 0;
  for (const item of instances) {
    const rules = instanceRules(item);
    const source = ruleJSON(rules);
    for (const { project } of formalExamples) {
      const result = transplant(rules, project);
      assert.equal(result.added, rules.entities.length);
      assert.equal(result.cases, rules.cases.length);
      assert.deepEqual(result.caseIssues, []);
      assert.deepEqual(issues(result.project), []);
      const index = indexProject(result.project);
      const m = index.get(result.focus.clause)!.m;
      const inside = new Set(result.clauses.map(c => c.id));
      const directory = new Map(result.project.entities!.map(e => [e.id, e.name]));
      assert.equal(m.clauses.length, inside.size);
      for (const id of scopeEntityIds(m.scopeRules)) assert.match(directory.get(id)!, /^演练/);
      for (const c of result.clauses) {
        for (const id of dependencies(c)) assert.ok(inside.has(id));
        for (const h of holders(c)) for (const mark of h.mentions ?? []) assert.match(directory.get(mark.entity)!, /^演练/);
        assert.doesNotMatch(renderClause(c, index), /〔|undefined|NaN/);
      }
      const copy = parseRules(group(result.project, m));
      assert.deepEqual(fixedText(copy.clauses, copy.entities), []);
      assert.equal(copy.external.length, 0);
      assert.deepEqual(copy.pending, rules.pending);
      assert.equal(ruleJSON(rules), source);
      count++;
    }
  }
  assert.equal(count, 190);
  assert.equal(JSON.stringify(formalExamples), before);
});

test("逐条抽取并补齐依赖，全部 115 条都可脱离原工程单独取用", () => {
  let total = 0;
  for (const { project } of instances) {
    const mechanic = all(project)[0];
    for (const c of mechanic.clauses) {
      const pack = parseRules(collectRules({ project, mechanic, ids: [c.id], label: c.name, known: [], includeDependencies: true }));
      assert.equal(pack.external.length, 0);
      assert.deepEqual(fixedText(pack.clauses, pack.entities), []);
      const result = transplant(pack, blank());
      assert.deepEqual(issues(result.project), []);
      total++;
    }
  }
  assert.equal(total, 115);
});

test("同一实例插入两次后只改第二组，状态、数值与目标重新绑定，保持另一组和结果 ID 不变", () => {
  const source = instance("round_share");
  const m = all(source)[0];
  const rules = group(source, m);
  const pick = emptyBindings();
  pick.entities = matchEntities(rules.entities, source, pick.entities);
  const second = prepareTransfer(rules, { project: source, focus: focusOf(source), create: "第二轮演练" }, pick);
  assert.equal(second.added, 0);
  const p = second.project;
  const original = structuredClone(p);
  const draft = structuredClone(all(p)[1]);
  const [buff, area, pulses, branch] = draft.clauses;
  buff.parameters!.at.items[0].args.rounds = "2";
  area.parameters!.object.items[0].args.radius = "7";
  pulses.values.interval = "1.5";
  const share = branch.parameters!.yes.items[0].args;
  share.distribution = "均分";
  share.element = "冰属性";
  const warning = relations(draft.clauses);
  assert.equal(warning.length, 1);
  assert.match(warning[0].message, /关联状态共 2 轮/);
  assert.equal(pulses.values.counts, "5，6，7");
  warning[0].sync!.write(pulses);
  assert.equal(pulses.values.counts, "5，6");
  assert.deepEqual(relations(draft.clauses), []);
  const choices = new Map(p.entities!.map(e => [e.id, { ...e, id: key(), name: "本次" + e.name }]));
  const result = retargetMechanic(p, second.focus, draft, choices);
  const index = indexProject(result.project);
  const text = result.mechanic.clauses.map(c => renderClause(c, index)).join("\n");
  assert.match(text, /共 2 轮/);
  assert.match(text, /每轮获得本次强化状态同时/);
  assert.match(text, /半径 7 米的本次承接区/);
  assert.match(text, /间隔 1.5 秒，各轮依次判定 5、6 次/);
  assert.match(text, /均分本次冰属性/);
  assert.match(text, /本次失败技能/);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(all(result.project)[0], m);
  assert.deepEqual(p, original);
  assert.deepEqual(result.mechanic.clauses.map(c => c.id), second.clauses.map(c => c.id));
  assert.deepEqual(result.mechanic.cases, second.project.phases[0].mechanics[1].cases);
  assert.throws(() => retargetMechanic(p, second.focus, m, choices), /条款列表已经变化/);
});

test("组合总句支持所有预设、阶段继承、实体更名、只带条款与不带总句的精确选择", () => {
  const p = instance("accumulation"), phase = p.phases[0], m = all(p)[0];
  assert.equal(Object.keys(scopePatterns).length, 13);
  for (const id of Object.keys(scopePatterns)) {
    const row = newScopeRule(id);
    phase.scopeRules = [row];
    assert.ok(scopeText(phase));
    assert.deepEqual(scopeProblems([row]), []);
    assert.doesNotThrow(() => parseProject(p));
  }
  phase.scope = "  原文  ";
  phase.scopeRules = [newScopeRule("party")];
  const only = p.entities!.find(e => e.name === "前置技能")!;
  assert.equal(scopeUses(p, only.id).length, 1);
  assert.throws(() => removeEntity(p, only.id), /总句/);
  renameEntity(p, only.id, "逆转光环");
  assert.match(scopeText(m, p.entities), /第三次逆转光环/);
  assert.match(markdown(p, true), /第三次逆转光环/);
  const pack = parseRules(group(p, m));
  assert.equal(ruleContext(pack), scopeText(phase, p.entities) + "\n" + scopeText(m, p.entities));
  const target = blank();
  const pick = emptyBindings();
  pick.entities = matchEntities(pack.entities.filter(e => e.name !== "逆转光环"), target, pick.entities);
  const dest = { project: target, focus: focusOf(target) };
  const withoutScope = prepareTransfer(pack, dest, pick);
  assert.ok(!withoutScope.project.entities?.some(e => e.name === "逆转光环"));
  assert.throws(() => prepareTransfer(pack, { ...dest, scopeRules: pack.context!.mechanicRules }, pick), /绑定技能「逆转光环」/);
  const bad = structuredClone(pack);
  bad.context!.mechanicRules![0].args.trigger = { entity: "missing" };
  assert.throws(() => parseRules(bad), /选项或实体绑定无效/);
  bad.context!.mechanicRules![0].args.trigger = { entity: pack.entities.find(e => e.kind === "状态")!.id };
  assert.throws(() => parseRules(bad), /选项或实体绑定无效/);
  const raw = newScopeRule("party");
  raw.args.n = "9";
  assert.match(scopeProblems([raw])[0], /人数不能超过/);
  assert.throws(() => prepareTransfer(pack, { ...dest, scopeRules: [raw] }, pick), /人数不能超过/);
  const range = newScopeRule("interval");
  range.args.end = "0";
  assert.ok(scopeProblems([range]).some(text => text.includes("结束轮不能早于")));
  for (const row of [{ ...raw, op: "constructor" }, { ...raw, args: { ...raw.args, role: "自填" } },
    { ...range, args: { ...range.args, subject: "任意整句" } }, { ...raw, args: { ...raw.args, unexpected: "" } }]) {
    phase.scopeRules = [row];
    assert.throws(() => parseProject(p), /总句/);
  }
});

test("逐一切换 13 种总句的 58 个属性，各选项参与生成且可回读", () => {
  const p = instance("round_share");
  let total = 0, fields = 0;
  for (const [op, pattern] of Object.entries(scopePatterns)) {
    const original = newScopeRule(op);
    for (const [key, spec] of Object.entries(pattern.fields)) {
      const baseline = structuredClone(original);
      if (spec.when) baseline.args[spec.when.field] = spec.when.value;
      const sentence = scopeText({ scopeRules: [baseline] });
      const options = spec.type === "choice" ? spec.options : spec.type === "term" ? vocab[spec.words] :
        [spec.initial === "2" ? "3" : "2"];
      fields++;
      for (const choice of options) if (choice !== spec.initial) {
        const row = structuredClone(baseline);
        row.args[key] = choice;
        p.phases[0].scopeRules = [row];
        const rendered = scopeText(parseProject(p).phases[0]);
        assert.notEqual(rendered, sentence, op + "." + key);
        assert.doesNotMatch(rendered, /undefined|NaN|〔|未指定|的的|，。/);
        assert.deepEqual(scopeProblems([row]), []);
        total++;
      }
    }
  }
  assert.deepEqual({ fields, total }, { fields: 58, total: 618 });
});

test("动作连接可逐段改、删除后收敛，导入拒绝错位、错类和数量不匹配", () => {
  const p = instance("contact_chain");
  const c = all(p)[0].clauses[2], action = c.parameters!.action;
  const render = () => renderExpression(action, c, indexProject(p));
  assert.match(render(), /爆炸。对附近玩家造成伤害，附加/);
  setLink(action, 2, "随后");
  assert.match(render(), /爆炸。对附近玩家造成伤害，随后附加/);
  assert.deepEqual(parseProject(p), p);
  action.links![0] = "同时";
  assert.throws(() => parseProject(p), /逐项连接/);
  action.links!.shift();
  assert.throws(() => parseProject(p), /逐项连接/);
  action.links = ["分句", "随后"];
  removePart(action, 1);
  assert.equal(action.links, undefined);
  assert.equal(action.join, "随后");
  assert.match(render(), /爆炸，随后附加/);
  removePart(action, 0);
  assert.equal(action.join, undefined);
  assert.deepEqual(parseProject(p), p);
  action.links = ["随后"];
  assert.throws(() => parseProject(p), /逐项连接/);
});

test("限界错误定位到参数。配置、锁定人数、连续抽取和对象数差异由作者主动同步", () => {
  const detect = (c: Clause) => parameterIssues(c, new Map()).map(i => i.message).join(" ");
  const pair = rows("pair_tether")[0];
  pair.parameters!.action.items[0].args.left = "3";
  assert.match(detect(pair), /一一配对/);
  const line = rows("line_sequence")[1];
  line.parameters!.action.items[0].args.chosen = "5";
  assert.match(detect(line), /不重复抽取/);
  const vertex = rows("ordered_dash")[0];
  vertex.parameters!.place.items[0].args.sides = "2";
  assert.match(detect(vertex), /顶点/);
  const element = rows("element_rotation");
  element[0].parameters!.life.items[0].args.first = "雷";
  assert.match(detect(element[0]), /属性需要互不相同/);
  const bad = instance("round_share");
  all(bad)[0].clauses[1].time.ref = all(bad)[0].clauses[3].id;
  assert.ok(issues(bad).some(i => i.field === "timeRef" && /状态属性/.test(i.message)));
  for (const [id, field, key, index] of [
    ["element_rotation", "object", "n", 0], ["threat_centers", "action", "count", 1],
    ["double_quota", "action", "count", 3], ["formation_split", "action", "size", 1],
    ["distance_chase", "value", "count", 1],
  ] as const) {
    const clauses = rows(id);
    const expr = clauses[index].parameters![id === "double_quota" ? "yes" : field];
    const param = expr.items.at(-1)!.args;
    const before = param[key];
    param[key] = "7";
    const suggestions = relations(clauses);
    assert.equal(suggestions.length, 1, id);
    suggestions[0].sync!.write(clauses[index]);
    assert.equal(param[key], before);
    assert.deepEqual(relations(clauses), [], id);
  }
});

test("三路人数的定额与取人数分两次同步，不覆盖判例，不跨名单、范围或时点猜测", () => {
  const m = all(instance("quota_split"))[0];
  const cases = structuredClone(m.cases);
  const clauses = m.clauses;
  clauses[2].values.threshold = "3";
  const before = structuredClone(m);
  const choices = relations(clauses)[0].choices!;
  assert.deepEqual(choices.map(c => c.label), ["三路判定统一为 2 人", "三路判定统一为 3 人"]);
  assert.deepEqual(m, before);
  choices[1].write(clauses);
  assert.deepEqual(clauses.slice(1, 4).map(c => c.values.threshold), ["3", "3", "3"]);
  const counts = () => clauses.slice(1, 4).map(c => c.parameters!.yes.items.at(-1)!.args.count);
  assert.deepEqual(counts(), ["2", "2", "2"]);
  relations(clauses)[0].choices![0].write(clauses);
  assert.deepEqual(counts(), ["3", "3", "3"]);
  assert.deepEqual(relations(clauses), []);
  assert.deepEqual(m.cases, cases);
  for (const key of ["ref", "scope", "time"] as const) {
    const copy = structuredClone(before.clauses);
    if (key === "time") copy[1].time.ref = "different";
    else copy[1].values[key] = "different";
    assert.ok(!relations(copy).some(s => s.choices));
  }
});

test("已绑定的配对数量、前几轮及队伍人数可核对并同步，范围不适用或有歧义时不推断", () => {
  const pairs = rows("paired_array");
  pairs[0].parameters!.action.items[0].args.n = "6";
  const disconnected = structuredClone(pairs);
  delete disconnected[1].parameters!.action.items[0].mentions;
  assert.deepEqual(relations(disconnected), []);
  assert.deepEqual(relations([...pairs, structuredClone(pairs[0])]), []);
  const sync = relations(pairs)[0].sync!;
  assert.equal(sync.label, "改为 6 对");
  sync.write(pairs[1]);
  assert.deepEqual(relations(pairs), []);
  for (const [id, key] of [["exclude_trigger", "rounds"], ["formation_split", "n"]] as const) {
    const m = all(instance(id))[0];
    m.scopeRules![0].args[key] = "1";
    assert.deepEqual(relations(m.clauses), []);
    assert.deepEqual(relations(m.clauses, [...m.scopeRules!, ...m.scopeRules!]), []);
    const issues = relations(m.clauses, m.scopeRules);
    assert.equal(issues.length, 1);
    issues[0].sync!.write(m.clauses.find(c => c.id === issues[0].clause)!);
    assert.deepEqual(relations(m.clauses, m.scopeRules), []);
  }
});

test("实例标记无法跳过普通规则中手写内容和单栏规则的检查", () => {
  const pack = instanceRules(instances[0]);
  assert.throws(() => parseRules({ ...pack, context: { phase: "手写条件", mechanic: "" } }), /通用实例/);
  const project = instance("round_share");
  const mechanic = all(project)[0];
  const data = collectRules({ project, mechanic, ids: [mechanic.clauses[0].id], label: "一个栏位", field: "at" });
  assert.throws(() => parseRules({ ...data, instance: true }), /通用实例/);
  const source = examples[2].project;
  const m = all(source).find(m => m.id === "kick")!;
  assert.throws(() => parseRules({ ...group(source, m), instance: true }), /通用实例/);
});

test("跟随实体改名的人数判例只更新原来相同的范围，已分歧的预期不会被掩盖", () => {
  const p = instance("double_quota");
  const m = all(p)[0];
  const entity = p.entities!.find(e => e.name === "承接区")!;
  m.cases[0].scope = "旧判例的不同范围";
  renameEntity(p, entity.id, "雪晶");
  assert.equal(m.cases[0].scope, "旧判例的不同范围");
  assert.match(m.cases[1].scope, /雪晶/);
  assert.ok(issues(p).some(i => i.field === "cases"));
});

test("已编入工程的结构可再存为通用实例。替换专名但保留参数、范围、引用与判例", () => {
  for (const { project } of formalExamples) for (const m of all(project)) {
    const base = JSON.stringify(m);
    const variant = neutralVariant(project, m);
    const text = ruleJSON(variant);
    assert.deepEqual(parseRules(JSON.parse(text)), variant);
    assert.doesNotMatch(text, /M11S|碎心踢|霸王|蝙蝠|时空重现|重猛击|大冲击|死亡波涛|混沌之泥土|极限浪波|连环细胞|大十字/);
    assert.equal(variant.clauses.length, m.clauses.length);
    assert.deepEqual(fixedText(variant.clauses, variant.entities), []);
    assert.equal(variant.cases.length, m.cases.length);
    assert.equal(variant.context?.mechanicRules?.length, m.scopeRules?.length);
    assert.equal(JSON.stringify(m), base);
    if (m.id === "throw") {
      assert.equal(variant.external.length, 2);
      assert.ok(variant.external.every(item => item.name.startsWith("外部")));
    } else {
      assert.ok(variant.label.startsWith(instances.find(item => item.id === profiles[m.id][0])!.title));
      assert.deepEqual(issues(transplant(variant, blank()).project), []);
    }
  }
});

test("普通自编机制可重新占位，不猜测自由文字，不合并不同实体，不保留本地名称和隐藏回退", () => {
  const p = instance("round_share");
  const m = all(p)[0];
  m.title = "某专名机制";
  const [c, area, hits, branch] = m.clauses;
  c.name = "自定义专名";
  c.evidence = "依据专名";
  area.values.alias = "专名区域";
  hits.values.alias = "专名名单";
  branch.values.yes = "只有回退里才有的专名";
  area.parameters!.object.items[0].args.radius = "8";
  hits.values.interval = "1.25";
  renameEntity(p, p.entities![0].id, "专名角色");
  const proposed = neutralVariant(p, m);
  assert.deepEqual(proposed.entities.map(e => e.name), ["施法者", "强化状态", "承接区", "失败技能"]);
  assert.equal(proposed.clauses[1].parameters!.object.items[0].args.radius, "8");
  assert.equal(proposed.clauses[2].values.interval, "1.25");
  assert.doesNotMatch(ruleJSON(proposed), /专名/);
  const expr = branch.parameters!.yes;
  expr.items.push(makeAtom("damage"));
  expr.join = "随后";
  const different = neutralVariant(p, m);
  assert.deepEqual(different.entities.map(e => e.name), ["角色1", "状态1", "对象1", "技能1"]);
  assert.equal(different.clauses[3].parameters!.yes.join, "随后");
  assert.doesNotMatch(ruleJSON(different), /专名/);
  assert.deepEqual(issues(transplant(different, blank()).project), []);
  m.cases[0].scope = "已失效的范围";
  assert.throws(() => neutralVariant(p, m), /旧人数判例/);
  m.scope = "手写前提";
  assert.throws(() => neutralVariant(p, m), /手写总句/);
  m.scope = "";
  delete branch.parameters!.yes;
  assert.throws(() => neutralVariant(p, m), /固定文字.+分摊与缺员.+成立时/);
});

test("本工程选区可单独提取实例，占位改名同步条件和判例，重名、空名及单栏不能混入", () => {
  const p = instance("round_share");
  const m = all(p)[0];
  renameEntity(p, p.entities![1].id, "局部状态");
  const selected = collectRules({ project: p, mechanic: m, ids: [m.clauses[1].id], known: [], label: "选段" });
  const before = ruleJSON(selected);
  const simple = neutralSelection(selected);
  assert.equal(simple.external.length, 1);
  assert.equal(simple.clauses.length, 1);
  assert.equal(simple.instance, true);
  assert.equal(ruleJSON(selected), before);
  const full = neutralSelection(collectRules({ project: p, mechanic: m, ids: [m.clauses[1].id],
    known: [], label: "选段", includeDependencies: true }));
  assert.equal(full.external.length, 0);
  assert.equal(full.clauses.length, 2);
  assert.doesNotMatch(ruleJSON(full), /局部状态/);
  assert.throws(() => neutralSelection({ ...selected, field: "place" }), /完整条款/);
  assert.throws(() => nameSlots(selected, {}), /通用实例/);
  const pack = (id: string) => instanceRules(instances.find(i => i.id === id)!);
  const distinct = pack("solo_lock");
  const [a, b] = distinct.entities.filter(e => e.kind === "对象");
  assert.throws(() => nameSlots(distinct, { [a.id]: b.name }), /同名/);
  assert.throws(() => nameSlots(distinct, { [a.id]: " " }), /不能为空/);
  const paired = pack("double_quota");
  const target = paired.entities.find(e => e.name === "承接区")!;
  const named = nameSlots(paired, { [target.id]: "判定区" });
  assert.ok(named.cases.every(t => t.scope.includes("判定区")));
  assert.ok(paired.cases.every(t => t.scope.includes("承接区")));
  assert.deepEqual(issues(transplant(named, blank()).project), []);
  const capacity = instances.find(i => i.project.phases[0].mechanics[0].scopeRules?.some(r => r.op === "capacity"))!;
  const scoped = instanceRules(capacity);
  const [object] = scopeEntityIds(scoped.context!.mechanicRules);
  assert.match(ruleContext(nameSlots(scoped, { [object]: "目标物" })), /每目标物/);
});

test("逐项复核表覆盖改版前的 180 项旧提示、9 段总句和两组对照", () => {
  const text = readFileSync("docs/机制工坊-通用实例与复核.md", "utf8");
  const sections = text.split(/^### \d{2}　/m).slice(1);
  assert.equal(sections.length, 38);
  const counts = [8, 2, 9, 5, 8, 4, 6, 6, 3, 2, 3, 7, 3, 3, 0, 6, 1, 0, 5, 4, 6, 6, 4, 5, 6, 1, 1, 7, 4, 2, 9, 8, 6, 2, 7, 5, 5, 11];
  let total = 0, scopes = 0, common = 0;
  for (const [i, { p, m }] of examples.flatMap(({ project: p }) => all(p).map(m => ({ p, m }))).entries()) {
    const section = sections[i];
    const id = profiles[m.id][0];
    assert.ok(section.startsWith(m.title + " → " + instances.find(item => item.id === id)!.title));
    assert.ok(section.includes(tips[id]));
    assert.ok(section.includes(id + ".mmw.rules.json"));
    if (m.scope) {
      assert.ok(section.includes("**原总句**　" + m.scope));
      scopes++;
    }
    const rows = section.split("\n").filter(line => /^\| \d{3} \|/.test(line));
    assert.equal(rows.length, counts[i]);
    const pack = collectRules({ project: p, mechanic: m, ids: m.clauses.map(c => c.id), label: m.title, known: exampleTerms[p.duty] });
    const remaining = fixedText(pack.clauses, pack.entities);
    for (const row of rows) {
      const [, code, label, raw, operation, changes] = row.split("|").map(s => s.trim());
      assert.equal(+code, ++total);
      assert.ok(operation && changes);
      const at = remaining.findIndex(item => label === item.title + " · " + item.label && raw.slice(1, -1) === item.text);
      if (at >= 0) remaining.splice(at, 1);
      else {
        assert.ok(["扩散", "攻击", "玩家", "范围", "受击者", "本塔", "目标玩家", "该实例", "两塔"].includes(raw.slice(1, -1)), row);
        common++;
      }
    }
    assert.deepEqual(remaining, []);
  }
  assert.equal(total, 180);
  assert.equal(common, 13);
  assert.equal(scopes, 9);
});

test("原句检索覆盖 180 段文字和 9 段总句，同文保留多个结果，只为定位忽略数值差异", () => {
  const index = indexReadings(readFileSync("docs/机制工坊-通用实例与复核.md", "utf8"));
  assert.deepEqual(new Set(index.keys()), new Set(instances.map(i => i.id)));
  assert.equal([...index.values()].filter(items => items.length).length, 36);
  const codes = new Set<string>();
  let scopes = 0;
  for (const [id, rows] of index) {
    const m = all(instance(id))[0];
    for (const row of rows) {
      const hits = matchingReadings(index, row.text);
      assert.equal(hits.get(id)?.score, 10000);
      assert.ok(hits.get(id)?.rows.includes(row));
      if (row.step !== undefined) {
        assert.ok(m.clauses[row.step]);
        codes.add(row.code);
      } else {
        assert.ok(m.scopeRules?.length);
        scopes++;
      }
    }
  }
  assert.equal(codes.size, 180);
  assert.equal(scopes, 9);
  assert.deepEqual([...matchingReadings(index, "锁定的两人").keys()], ["exclude_trigger", "distance_chase"]);
  const range = matchingReadings(index, "沿每条记录的斩痕各发动宽12.5米的直线无属性魔法攻击");
  assert.equal(range.size, 1);
  assert.equal(range.get("line_sequence")!.rows[0].code, "069");
  assert.match(range.get("line_sequence")!.rows[0].text, /宽 10 米/);
  assert.equal(matchingReadings(index, "一段无关的记录").size, 0);
  assert.equal(matchingReadings(index, "6").size, 0);
  assert.equal(matchingReadings(index, "；，。").size, 0);
  assert.equal(matchingReadings(index, "。".repeat(65536) + "无关笔记").size, 0);
  assert.equal(matchingReadings(index, "「改名」").size, 0);
  for (const sample of ["不能离开该笼，每隔 6 秒受到一次伤害。", "“西塔队员”不能离开该笼, 每隔 6.5 秒受到一次伤害!", "「甲」不能离开该笼，每隔 3 秒受到一次伤害"]) {
    const hits = [...matchingReadings(index, sample).values()].flatMap(v => v.rows.map(row => row.code));
    assert.deepEqual(hits, ["019"]);
  }
});

test("逐个调整实例的全部预设选项，数值取另一值。每项都驱动正文且有效输出不含占位", () => {
  let total = 0, controls = 0, blocked = 0;
  for (const { project } of instances) {
    const m = all(project)[0];
    const index = indexProject(project);
    const ids = new Set<string>();
    for (const { i, items } of adjustments(m, true)) for (const item of items) {
      const c = m.clauses[i];
      const original = renderClause(c, index);
      assert.equal(ids.has(item.id), false);
      ids.add(item.id);
      const { value, editor } = item;
      const values = editor.type === "choice" ? editor.options :
        editor.type === "number" ? [value === "2" ? "3" : "2"] : ["3，3，3"];
      let exercised = false;
      for (const next of values) {
        if (next === value) continue;
        const p = structuredClone(project);
        const target = all(p)[0].clauses[i];
        item.write(target, next, c);
        const changed = renderClause(target, indexProject(p));
        const where = [m.title, c.name, item.label, next].join(" ");
        assert.notEqual(changed, original, where);
        assert.doesNotMatch(changed, /undefined|NaN|未指定|的的|时时|第第|直线直线|同时时|由由|。。|，。|该该|本本|本次本次|该次该|范围范围|对象对象|攻击攻击/, where);
        const invalid = check(parseProject(p)).filter(i => i.level === "阻塞");
        if (invalid.length) {
          assert.match(invalid[0].message, /一一配对|合并职业|顶点|互不相同|不能超过候选|请填写「(内半径|朝向)」|「距离」尚未填写/, where);
          blocked++;
        } else assert.doesNotMatch(changed, /〔/, where);
        total++;
        exercised = true;
      }
      assert.ok(exercised);
      controls++;
    }
  }
  assert.deepEqual({ controls, total, blocked }, { controls: 1116, total: 9087, blocked: 40 });
});

test("切换形状只带走生效尺寸，观察距离需要明确输入。撤回可见性切换时不改动原来就有的例外", () => {
  const p = instance("position_bursts");
  const draft = group(p, all(p)[0]);
  const area = draft.clauses[1];
  const alter = (label: string, value: string) =>
    adjustments(draft, true).find(r => r.i === 1)!.items.find(f => f.label === label)!.write(area, value);
  alter("范围形状", "扇形");
  alter("朝向", "正东");
  alter("完整开角", "120");
  assert.equal(parseRules(currentRules(draft)).clauses[1].values.angle, "120");
  alter("范围形状", "环形");
  alter("内半径", "2");
  alter("外半径", "8");
  const ring = parseRules(currentRules(draft));
  assert.deepEqual(["radius", "direction", "angle"].map(f => ring.clauses[1].values[f]), ["", "", ""]);
  assert.equal(area.values.angle, "120");
  assert.deepEqual(issues(transplant(ring, blank()).project), []);
  const scene = instance("scene_visibility");
  const original = all(scene)[0];
  const c = structuredClone(original.clauses[0]);
  const visibility = adjustments(original, true)[0].items.find(f => f.label === "可见性")!;
  visibility.write(c, "限制可见距离", original.clauses[0]);
  const distance = adjustments({ clauses: [c] }, true)[0].items.find(f => f.label === "距离或例外 · 距离")!;
  assert.equal(distance.value, "");
  distance.write(c, "12");
  assert.match(renderClause(c, new Map()), /仅限 12 米内/);
  visibility.write(c, "可见", original.clauses[0]);
  assert.equal(c.parameters?.limit, undefined);
  const base = structuredClone(c);
  base.parameters!.limit = { items: [makeAtom("exception")] };
  const kept = structuredClone(base);
  visibility.write(kept, "不可见", base);
  assert.deepEqual(kept.parameters?.limit, base.parameters!.limit);
});
