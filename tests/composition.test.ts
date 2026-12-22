import assert from "node:assert/strict";
import { test } from "node:test";
import { check, dependencies, parseProject } from "../src/domain/checks";
import { addEntity, editMentions, mentionsOf, removeEntity, renameEntity, setSingleEntity } from "../src/domain/entities";
import { allAtoms, duplicateMechanic, focusOf, indexProject, newProject, type Clause, type Entity, type Project } from "../src/domain/model";
import { inputsFor, operations, optionsFor } from "../src/domain/operations";
import { activeExpressions, atomFor, composeInput, makeAtom, renderExpression, setInput, switchAtom, wordAtom } from "../src/domain/parameters";
import { relations } from "../src/domain/relations";
import { renderClause } from "../src/domain/render";
import { collectRules, parseRules } from "../src/domain/rules";
import { adjustments } from "../src/domain/ruleParameters";
import { fixedText, suggestTerms, visibleSlots } from "../src/domain/ruleTerms";
import { scopeText } from "../src/domain/scopes";
import { newClause } from "../src/domain/templates";
import { emptyBindings, matchEntities, prepareTransfer, referenceChoices } from "../src/domain/transfer";
import { isCombinedWord } from "../src/domain/wordCombinations";
import { newEntityNames, vocab } from "../src/domain/vocabulary";
import { formalExamples } from "../src/examples/formal";
import { instanceRules, instances } from "../src/instances";
import { byPlace } from "../src/instances/basic";
import { ref } from "../src/instances/factory";
import { joined } from "./linkedSelection";
import { neutralVariant } from "../src/instances/variant";
import { ruleJSON } from "../src/ruleLibrary";

const first = (p: Project) => p.phases[0].mechanics[0];
const target = (c: Clause) => c.parameters!.target.items[0];
const atoms = (c: Clause) => activeExpressions(c).flatMap(([, expr]) => [...allAtoms(expr.items)]);
const blockers = (p: Project) => check(p).filter(i => i.level === "阻塞").map(i => i.message);
const fresh = () => ({ ...newProject(), duty: "another", name: "测试副本", short: "测试" });

test("按位置选人将对象、地点、成员分别绑定，名单引用指向判定结果", () => {
  const p = structuredClone(byPlace.project);
  const m = first(p), [c] = m.clauses;
  const inside = target(c), selected = inside.inputs!.area;
  assert.equal(c.output, "名单");
  assert.equal(inside.op, "zonePlayers");
  assert.equal(selected.op, "selectedObject");
  const ids = [selected.mentions!.find(x => x.field === "object")!.entity,
    selected.mentions!.find(x => x.field === "place")!.entity, inside.mentions!.find(x => x.field === "group")!.entity];
  assert.equal(new Set([...ids, c.id]).size, 4);
  assert.deepEqual(ids.map(id => p.entities!.find(e => e.id === id)!.kind), ["对象", "地点", "角色"]);
  assert.equal(p.entities!.length, 3);
  const render = () => renderClause(c, indexProject(p));
  assert.equal(render(), "判定时，从全员中选出位于西侧塔内的玩家，记为「本次名单」。");
  for (const id of ids) assert.throws(() => removeEntity(p, id), /绑定/);
  renameEntity(p, ids[1], "东侧");
  assert.match(render(), /东侧塔内的玩家/);
  renameEntity(p, ids[0], "法阵");
  assert.match(render(), /东侧法阵内的玩家/);
  renameEntity(p, ids[2], "甲");
  assert.match(render(), /东侧法阵内的甲/);
  assert.deepEqual(blockers(parseProject(JSON.parse(JSON.stringify(p)))), []);
  const pack = parseRules(JSON.parse(ruleJSON(neutralVariant(p, m))));
  assert.doesNotMatch(ruleJSON(pack), /东侧|法阵|甲/);
  assert.equal(pack.entities.length, 3);
  assert.deepEqual(fixedText(pack.clauses, pack.entities), []);
  assert.deepEqual(new Set(atoms(pack.clauses[0]).flatMap(a => a.mentions?.map(m => m.entity) ?? [])), new Set(pack.entities.map(e => e.id)));
  assert.equal(byPlace.project.entities!.find(e => e.id === ids[0])!.name, "塔");
});

test("三项可直接选择之前的对象、位置和已分配名单，复制与跨副本引用均重排所有内部 ID", () => {
  const p = structuredClone(joined.project), m = first(p);
  const [tower, place, roster, chosen, damage] = m.clauses;
  assert.deepEqual(new Set(dependencies(chosen)), new Set([roster.id, place.id, tower.id]));
  assert.deepEqual(dependencies(damage), [chosen.id]);
  tower.values.alias = "刚生成的对象";
  place.values.alias = "锁定位置";
  roster.values.alias = "第一组";
  const line = renderClause(chosen, indexProject(p));
  assert.match(line, /「第一组」中位于「锁定位置」的「刚生成的对象」内的玩家/);
  for (const from of [tower, place, roster]) assert.ok(line.includes("「" + from.values.alias + "」"));
  assert.ok(!renderClause(damage, indexProject(p)).includes(roster.values.alias));
  const rules = collectRules({ project: p, mechanic: m, label: m.title, ids: [damage.id], includeDependencies: true, known: [] });
  assert.equal(rules.clauses.length, 5);
  assert.deepEqual(rules.external, []);
  const dest = fresh(), pick = emptyBindings();
  pick.entities = matchEntities(rules.entities, dest, pick.entities);
  const out = prepareTransfer(parseRules(JSON.parse(ruleJSON(rules))), { project: dest, focus: focusOf(dest) }, pick);
  assert.deepEqual(blockers(parseProject(out.project)), []);
  for (const list of [duplicateMechanic(m).clauses, out.clauses]) {
    assert.ok(list.every(c => !m.clauses.some(old => old.id === c.id)));
    assert.deepEqual(new Set(dependencies(list[3])), new Set(list.slice(0, 3).map(c => c.id)));
    assert.deepEqual(dependencies(list[4]), [list[3].id]);
  }
  const partial = collectRules({ project: p, mechanic: m, label: m.title, ids: [chosen.id], includeDependencies: false, known: [] });
  assert.equal(partial.external.length, 3);
  for (const item of partial.external) {
    const eligible = referenceChoices(partial, item, indexProject(p), chosen);
    assert.deepEqual(eligible.map(t => t.c), [tower, place, roster].filter(c => c.output === item.output));
  }
  const root = target(chosen);
  root.inputs!.area.args.place = { ref: roster.id };
  assert.match(blockers(p).join(), /所在位置.*引用位置/);
  root.inputs!.area.args.place = { ref: damage.id };
  assert.match(blockers(p).join(), /成环/);
  root.inputs!.area.args.place = { ref: "lost" };
  assert.match(blockers(p).join(), /引用的结果已失效/);
});

test("展开或收回限定时保留适用的主体绑定，位置和候选名单不串位", () => {
  const p = structuredClone(byPlace.project);
  const root = target(first(p).clauses[0]), index = indexProject(p);
  const selected = root.inputs!.area;
  const basis = root.mentions![0].entity;
  const at = selected.mentions!.find(m => m.field === "place")!.entity;
  composeInput(selected, "place", "relativePoint", index, p.entities);
  assert.deepEqual(selected.inputs!.place.mentions, [{ field: "point", start: 0, entity: at }]);
  assert.equal(selected.inputs!.place.args.point, "西侧");
  assert.deepEqual(blockers(parseProject(p)), []);
  composeInput(selected, "place", "", index, p.entities);
  assert.equal(selected.args.place, "西侧");
  const tower = selected.mentions!.find(m => m.field === "object")!.entity;
  composeInput(root, "area", "", index, p.entities);
  assert.equal(root.inputs, undefined);
  assert.equal(root.args.area, "塔");
  assert.equal(root.mentions!.find(m => m.field === "area")!.entity, tower);
  composeInput(root, "area", "selectedObject", index, p.entities);
  const restored = target(first(p).clauses[0]).inputs!.area;
  assert.deepEqual(restored.mentions, [{ field: "object", start: 0, entity: tower }]);
  assert.equal(restored.args.place, "未指定");
  assert.deepEqual(switchAtom(root, "gather", index).inputs, root.inputs);
  composeInput(root, "group", "byStatus", index, p.entities);
  assert.equal(target(first(p).clauses[0]).inputs!.group.mentions![0].entity, basis);
  composeInput(root, "group", "", index, p.entities);
  assert.equal(root.mentions!.find(m => m.field === "group")!.entity, basis);
  assert.deepEqual(blockers(parseProject(p)), []);
  const q = structuredClone(joined.project), from = target(first(q).clauses[3]);
  composeInput(from, "group", "namedList", indexProject(q));
  assert.deepEqual(from.inputs!.group.args.list, ref(3));
  composeInput(from, "group", "", indexProject(q));
  assert.deepEqual(from.args.group, ref(3));
});

test("直接词条与子组合互斥，工程与规则均拒绝错类、未知、悬空或篡改的绑定", () => {
  const changes: ((c: Clause) => void)[] = [
    c => { target(c).args.area = "塔"; },
    c => { target(c).inputs!.area.op = "damage"; },
    c => { target(c).inputs!.area.op = "未知"; },
    c => { delete target(c).inputs!.area.args.place; },
    c => { target(c).inputs!.area.mentions![1].entity = "missing"; },
    c => { target(c).inputs!.area.mentions![0].short = "西塔"; },
    c => { target(c).inputs!.area.args.feature = "自定义"; },
    c => { target(c).inputs!.area.inputs = { feature: makeAtom("selectedObject") }; },
  ];
  for (const change of changes) {
    const p = structuredClone(byPlace.project), rules = instanceRules(byPlace);
    change(first(p).clauses[0]);
    change(rules.clauses[0]);
    assert.throws(() => parseProject(p));
    assert.throws(() => parseRules(rules));
  }
  const p = structuredClone(byPlace.project);
  p.entities!.find(e => e.kind === "地点")!.kind = "角色";
  assert.throws(() => parseProject(p));
  assert.throws(() => setInput(makeAtom("quantity"), "n", makeAtom("zonePlayers")), /不能/);
  assert.throws(() => setInput(makeAtom("zonePlayers"), "constructor"), /不能/);
});

test("所有允许组合的字段可以逐一展开和收回，数值与选项不出现术语组合", () => {
  const seen = new Set<string>(), index = indexProject(byPlace.project);
  let combinations = 0;
  const c = newClause("effect");
  const duplicate = /该该|本本|本次本次|攻击攻击|该次该|的的|范围范围|对象对象|时时|未指定|undefined|NaN/;
  for (const [op, { fields }] of Object.entries(operations)) {
    const defaults = atomFor(c, op, index);
    assert.doesNotMatch(renderExpression({ items: [defaults] }, c, index), duplicate, op);
    for (const [key, spec] of Object.entries(fields)) for (const choice of inputsFor(spec)) {
      assert.equal(spec.type, "term");
      const item = structuredClone(defaults);
      composeInput(item, key, choice, index);
      assert.doesNotMatch(renderExpression({ items: [item] }, c, index), duplicate, [op, key, choice].join("."));
      assert.equal(item.inputs![key].op, choice);
      assert.ok(!Object.hasOwn(item.args, key));
      assert.deepEqual(switchAtom(item, op, index).inputs, item.inputs);
      composeInput(item, key, "", index);
      assert.ok(Object.hasOwn(item.args, key));
      assert.equal(item.inputs?.[key], undefined);
      if (!Object.keys(defaults.inputs ?? {}).some(k => k !== key)) assert.equal(item.inputs, undefined);
      seen.add(choice);
      combinations++;
    }
  }
  assert.equal(combinations, 1265);
  assert.equal(seen.size, 21);
  assert.ok(["inArea", "selectedObject", "byStatus", "relativePoint", "namedList"].every(op => seen.has(op)));
});

test("复合称呼留作原文待核，没有作者选择不推断成新对象", () => {
  for (const text of ["西塔队员", "东侧平台上的玩家", "北塔内的成员", "大球承接者", "西塔", "场心塔", "大球", "初始球体"]) {
    const c = newClause("record"), entities: Entity[] = [];
    c.values.owner = text;
    suggestTerms([c], entities);
    assert.deepEqual(entities, []);
    assert.ok(fixedText([c], entities).some(x => x.text === text));
    assert.equal(c.values.owner, text);
  }
  assert.ok(!newEntityNames("对象").some(s => ["大型对象", "小型对象", "方向状态", "伤害区"].includes(s)));
  assert.ok(!newEntityNames("方向").some(s => ["输入方向", "记录方向", "目标所在方向"].includes(s)));
  assert.ok(newEntityNames("方向").includes("西北"));
  assert.ok(!newEntityNames("地点", byPlace.project.entities).includes("西侧"));
});

function example(id: string) {
  const p = structuredClone(formalExamples.find(item => item.project.phases.some(phase => phase.mechanics.some(m => m.id === id)))!.project);
  const m = p.phases.flatMap(phase => phase.mechanics).find(m => m.id === id)!;
  const text = () => [scopeText(m, p.entities), ...m.clauses.map(c => renderClause(c, indexProject(p)))].join("\n");
  return { p, m, text };
}

test("场心塔、塔内玩家与混乱者分别来自位置限定、名单结果与状态筛选", () => {
  const { p, m, text } = example("jail");
  assert.ok(!p.entities!.some(e => ["塔内玩家", "场心塔", "本塔"].includes(e.name)));
  const roster = m.clauses[0];
  const tower = p.entities!.find(e => e.name === "塔")!;
  assert.equal(atoms(roster).flatMap(a => a.mentions ?? []).filter(mark => mark.entity === tower.id).length, 2);
  renameEntity(p, tower.id, "法阵");
  renameEntity(p, p.entities!.find(e => e.kind === "地点" && e.name === "场心")!.id, "西侧");
  assert.match(text(), /西侧法阵判定时.*位于法阵内/);
  assert.equal(roster.output, "名单");
  assert.equal(roster.values.alias, "塔内玩家");
  roster.values.alias = "本次名单";
  assert.doesNotMatch(text(), /塔内玩家/);
  assert.ok(m.clauses.slice(1, 4).every(c => dependencies(c).includes(roster.id)));
  const control = example("confusion");
  assert.ok(!control.p.entities!.some(e => e.name === "混乱者"));
  const status = control.p.entities!.find(e => e.kind === "状态" && e.name === "混乱")!;
  renameEntity(control.p, status.id, "沉默");
  assert.equal(control.text().match(/沉默者/g)?.length, 3);
  assert.doesNotMatch(control.text(), /混乱者/);
});

test("同一实体在总句、时点、动作和位置中的简称均可追溯，改名或转为变体时不残留旧称", () => {
  for (const [id, source, count, old] of [
    ["boards", "冲浪板", 8, /冲浪板|每块板|该板落点/],
    ["orb", "魔力晶球", 9, /魔力晶球|初始球|移动球/],
    ["warp", "传送区域", 9, /传送区|区域中心|该区域|个区域/],
  ] as const) {
    const { p, m, text } = example(id);
    const obj = p.entities!.find(e => e.kind === "对象" && e.name === source)!;
    const uses = m.clauses.flatMap(atoms).flatMap(a => a.mentions ?? []).filter(mark => mark.entity === obj.id);
    assert.ok(uses.some(mark => mark.short));
    assert.ok(uses.length >= count - 1);
    const variant = neutralVariant(p, m);
    assert.ok(variant.clauses.flatMap(atoms).every(a => !a.mentions?.some(mark => mark.short)));
    renameEntity(p, obj.id, "标记物");
    assert.doesNotMatch(text(), old);
    assert.equal(text().match(/标记物/g)?.length, count);
    assert.deepEqual(blockers(parseProject(p)), []);
  }
  const { p, m } = example("boards");
  const a = m.clauses.flatMap(atoms).find(a => a.mentions?.some(mark => mark.short))!;
  const mark = a.mentions!.find(item => item.short)!;
  editMentions(a, mark.field, "冲浪板", "冲浪板中心", p.entities);
  a.args[mark.field] = "冲浪板中心";
  assert.equal(mark.short, undefined);
  assert.deepEqual(blockers(parseProject(p)), []);
});

test("通用实例与参数版工程不用未展开的组合词冒充基本输入", () => {
  let total = 0;
  for (const { project } of [...instances, ...formalExamples]) {
    for (const { c } of indexProject(project).values()) {
      for (const slot of visibleSlots(c)) {
        if (!slot.words || !slot.text || mentionsOf(slot).length) continue;
        const where = [c.name, slot.label, slot.text].join(" / ");
        assert.equal(isCombinedWord(slot.text), false, where);
        if (["people", "members", "actors", "pools", "excludes", "objects", "regions"].includes(slot.words)) {
          assert.doesNotMatch(slot.text, /^(?:该|本|对应|每|所有|附近|存活|死亡|目标玩家)|(?:防护|治疗|进攻)与|.+(?:玩家|队员)$/, where);
        }
        total++;
      }
    }
  }
  assert.equal(total, 329);
  const groups = formalExamples.flatMap(({ project }) => project.phases.flatMap(p => p.mechanics));
  const nested = groups.map(m => m.clauses.flatMap(atoms).filter(a => a.inputs).length);
  assert.equal(nested.filter(n => n > 0).length, 25);
  assert.equal(nested.reduce((a, b) => a + b), 53);
});

test("词表快捷项由原有参数精确生成，编辑前后的常用组合不依赖复合实体", () => {
  const mapped = new Map<string, string>();
  const c = newClause("select"), index = indexProject(byPlace.project);
  for (const word of new Set(Object.values(vocab).flat())) {
    const item = wordAtom(word, Object.keys(operations));
    if (!item) continue;
    assert.equal(renderExpression({ items: [item] }, c, index), word);
    for (const atom of allAtoms([item])) {
      for (const arg of Object.values(atom.args)) if (typeof arg === "string") assert.ok(!isCombinedWord(arg), arg);
    }
    mapped.set(word, item.op);
  }
  assert.equal(mapped.size, 96);
  assert.equal(mapped.get("塔内玩家"), "inArea");
  assert.equal(mapped.get("该塔中心"), "objectLocation");
  assert.equal(mapped.get("非治疗玩家"), "purpose");
  assert.equal(mapped.get("仇恨第 2 的玩家"), "ranking");
  assert.equal(wordAtom("仇恨第 2 的玩家", ["selectedObject"]), undefined);
  const record = newClause("record");
  const choices = optionsFor(record, "owner");
  assert.equal(wordAtom("塔内玩家", choices)!.args.area, "塔");
  assert.equal(wordAtom("塔内玩家", choices)!.args.pool, "玩家");
});

test("关联端点与玩家分别引用，职业并集复用现有分组，并检查内部重复和排除条件", () => {
  const p = structuredClone(instances.find(item => item.id === "pair_tether")!.project);
  const m = first(p), row = m.clauses[3];
  const pair = m.clauses[0].parameters!.action.items[0].inputs!.groupA;
  assert.equal(pair.op, "purpose");
  assert.equal(pair.args.role, "防护");
  assert.equal(pair.args.also, "治疗");
  const text = (c: Clause) => renderClause(c, indexProject(p));
  assert.match(text(m.clauses[0]), /防护与治疗/);
  pair.args.also = "进攻";
  assert.match(text(m.clauses[0]), /防护与进攻/);
  for (const role of ["进攻", "全体", "非防护"]) {
    pair.args.role = role;
    assert.ok(blockers(p).some(message => message.includes("合并职业")));
  }
  pair.args.role = "治疗";
  const who = row.parameters!.yes.items[0].inputs!.actor;
  assert.deepEqual({ ...who.args }, { which: "该", related: "端", actor: "玩家" });
  assert.match(text(row), /该端玩家/);
  const end = addEntity(p, "对象", "连接点"), player = addEntity(p, "角色", "参与方");
  for (const [field, e] of [["related", end], ["actor", player]] as const) {
    who.args[field] = e.name;
    setSingleEntity(who, field, e.id);
  }
  assert.match(text(row), /该连接点的参与方/);
  renameEntity(p, end.id, "起点");
  assert.match(text(row), /该起点的参与方/);
  const updated = row.parameters!.yes.items[0].inputs!.actor;
  updated.args.filter = "存活";
  assert.match(text(row), /该起点的存活参与方/);
  assert.deepEqual(updated.mentions!.map(m => m.entity), [end.id, player.id]);
  assert.deepEqual(blockers(parseProject(p)), []);
});

test("存活等条件限定名单中的成员，跨副本改绑同时跟随对象与名单来源", () => {
  const project = structuredClone(joined.project), mechanic = first(project);
  const damage = mechanic.clauses[4];
  const actor = makeAtom("subject", { actor: { ref: "c4" }, filter: "存活" });
  setInput(damage.parameters!.action.items[0], "target", actor);
  const text = () => renderClause(damage, indexProject(project));
  assert.match(text(), /对「本次名单」中存活的玩家/);
  actor.args.related = { ref: "c1" };
  assert.match(text(), /对「本次名单」中「本轮对象」的存活玩家/);
  assert.deepEqual(new Set(dependencies(damage)), new Set(["c1", "c4"]));
  const pack = parseRules(collectRules({ project, mechanic, ids: [damage.id], label: "关联项和主体", includeDependencies: true, known: [] }));
  assert.equal(pack.clauses.length, 5);
  for (const { project: dest } of formalExamples) {
    const pick = emptyBindings();
    pick.entities = matchEntities(pack.entities, dest, pick.entities);
    for (const c of pack.clauses) if (c.values.alias) pick.aliases.set(c.id, "演练" + c.values.alias);
    const out = prepareTransfer(pack, { project: dest, focus: focusOf(dest), create: "引用演练" }, pick);
    const result = renderClause(out.clauses[4], indexProject(out.project));
    assert.match(result, /「演练本次名单」中「演练本轮对象」的存活玩家/);
    assert.deepEqual(blockers(parseProject(out.project)), []);
  }
  actor.args.filter = "附近";
  assert.match(text(), /「本次名单」中「本轮对象」附近的玩家/);
  actor.args.filter = "死亡";
  assert.match(text(), /「本次名单」中「本轮对象」的已死亡玩家/);
  delete actor.args.related;
  assert.match(text(), /「本次名单」中死亡的玩家/);
  const identity = newClause("record", "记录身份", "individual");
  identity.output = "身份";
  Object.assign(identity.values, { owner: "目标", value: "身份", alias: "选中身份" });
  mechanic.clauses.splice(4, 0, identity);
  actor.args.actor = { ref: identity.id };
  assert.match(text(), /「选中身份」（死亡）/);
  delete actor.args.filter;
  assert.match(text(), /对「选中身份」各/);
});

test("旧词只在另存通用实例的副本里展开，显式实体和旧工程逐字保留", () => {
  const p = structuredClone(joined.project), m = first(p);
  m.clauses[1].values.owner = "塔内玩家";
  m.clauses[4].parameters!.action.items[0].args.target = "仇恨第 2 的玩家";
  const bytes = JSON.stringify(p);
  const saved = neutralVariant(p, m);
  assert.equal(saved.clauses[1].parameters!.owner.items[0].op, "inArea");
  assert.equal(saved.clauses[1].values.owner, "");
  assert.equal(saved.clauses[4].parameters!.action.items[0].inputs!.target.op, "ranking");
  assert.equal(JSON.stringify(p), bytes);
  assert.deepEqual(parseProject(JSON.parse(bytes)), p);
  assert.deepEqual(parseRules(JSON.parse(ruleJSON(saved))), saved);
  const card = structuredClone(byPlace.project);
  const player = card.entities!.find(e => e.kind === "角色")!;
  renameEntity(card, player.id, "非防护玩家");
  const copied = neutralVariant(card, first(card));
  const chosen = target(copied.clauses[0]);
  assert.ok(chosen.mentions!.some(mark => mark.field === "group"));
  assert.ok(!chosen.inputs!.group);
});

test("整组中展开快捷词可还原，另存和跨副本回读不夹带原字段", () => {
  const pack = instanceRules(byPlace), base = structuredClone(pack);
  const parent = adjustments(pack, true)[0].items.find(i => i.id === "tune-0-pool")!;
  const c = pack.clauses[0];
  parent.write(c, "每座塔内的玩家", base.clauses[0]);
  assert.equal(parent.expanded!(c), true);
  const area = c.parameters!.pool.items[0].inputs!.area;
  assert.equal(area.op, "selectedObject");
  assert.equal(area.args.which, "每座");
  assert.equal(area.args.object, "塔");
  parseRules(JSON.parse(ruleJSON(pack)));
  const sub = adjustments(pack, true)[0].items.find(i => i.id === "tune-0-pool-0-pool")!;
  sub.write(c, "非防护玩家");
  assert.equal(c.parameters!.pool.items[0].inputs!.pool.op, "purpose");
  parseRules(JSON.parse(ruleJSON(pack)));
  sub.restore!(c);
  parent.restore!(c);
  assert.deepEqual(pack, base);
});

test("直线攻击只用已有排序与承受者，名次、人数、属性和宽度独立调整", () => {
  const { p, m, text } = example("fire");
  const attack = m.clauses[0].parameters!.action.items[0], who = attack.inputs!.target;
  assert.equal(attack.op, "lineToward");
  assert.equal(who.op, "ranking");
  assert.match(text(), /仇恨第 1 的玩家发动宽 6 米的直线/);
  who.args.count = "2";
  assert.match(text(), /仇恨第 2 的玩家发动宽 6 米的直线/);
  who.args.property = "当前 HP";
  who.args.order = "最低";
  assert.match(text(), /当前 HP最低的 2 人发动宽 6 米的直线/);
  attack.args.width = "0";
  assert.ok(blockers(p).some(s => s.includes("全宽")));
  attack.args.width = "";
  assert.deepEqual(blockers(parseProject(p)), []);
  assert.match(text(), /最低的 2 人发动直线/);
  assert.doesNotMatch(text(), /〔全宽|宽 0 米/);
  setInput(attack, "target");
  attack.args.target = "玩家";
  assert.match(text(), /朝玩家发动直线/);
});

test("两个同名同位置对象按各自生成条款引用，不把名称或坐标当作本次实例标识", () => {
  const p = structuredClone(joined.project), m = first(p);
  const [one, , , firstPick] = m.clauses;
  const second = structuredClone(one);
  second.id = "second";
  second.values.alias = "另一座塔";
  const other = structuredClone(firstPick);
  other.id = "other";
  other.values.alias = "第二份名单";
  target(other).inputs!.area.args.object = { ref: second.id };
  m.clauses.splice(1, 0, second);
  m.clauses.push(other);
  assert.deepEqual(blockers(parseProject(p)), []);
  assert.ok(dependencies(firstPick).includes(one.id));
  assert.ok(!dependencies(firstPick).includes(second.id));
  assert.ok(dependencies(other).includes(second.id));
  assert.ok(!dependencies(other).includes(one.id));
  assert.equal(p.entities!.length, 1);
  const pick = (c: Clause) => renderClause(c, indexProject(p));
  assert.match(pick(firstPick), /本轮对象/);
  assert.match(pick(other), /另一座塔/);
  const rules = collectRules({ project: p, mechanic: m, label: m.title, ids: [other.id], includeDependencies: true, known: [] });
  assert.ok(rules.clauses.some(c => c.values.alias === "另一座塔"));
  assert.ok(!rules.clauses.some(c => c.values.alias === "本轮对象"));
});

test("同一对象的大小与位置是限定，分支按限定匹配来源数量", () => {
  const { p, m } = example("surf");
  const [record, branch] = m.clauses;
  const config = record.parameters!.value.items[0], action = branch.parameters!.action.items[0];
  const { first, second } = config.inputs!, { kind } = action.inputs!;
  const obj = p.entities!.find(e => e.name === "水球")!;
  assert.deepEqual([first.args.feature, second.args.feature, kind.args.feature], ["大", "小", "大"]);
  for (const a of [first, second, kind]) assert.equal(a.mentions!.find(x => x.field === "object")!.entity, obj.id);
  assert.ok(!p.entities!.some(e => ["大球", "小球"].includes(e.name)));
  const issues = () => relations(m.clauses, m.scopeRules);
  assert.deepEqual(issues(), []);
  kind.args.feature = "小";
  const correction = issues().find(x => x.sync);
  assert.ok(correction);
  correction.sync!.write(branch);
  assert.equal(branch.parameters!.action.items[0].args.size, "8");
  assert.deepEqual(issues(), []);
  branch.parameters!.action.items[0].inputs!.kind.args.place = "东侧";
  assert.match(issues().map(i => i.message).join(), /不在来源/);
  second.args.feature = "大";
  assert.match(issues().map(i => i.message).join(), /对象和限定相同/);
});
