import assert from "node:assert/strict";
import { test } from "node:test";
import { parseProject, check } from "../src/domain/checks";
import { candidate, markdown } from "../src/domain/export";
import { acceptSuggestions, suggestEntities } from "../src/examples/suggestEntities";
import { focusOf, indexProject, kinds, newProject, type Clause, type Project } from "../src/domain/model";
import { templates, newClause, timed } from "../src/domain/templates";
import {
  addEntity, assertDirectory, assertMentions, clauseSlots, detachEntity, editMentions, holders, removeEntity,
  renameEntity, setSingleEntity, usesOf,
} from "../src/domain/entities";
import { bind, changeValue } from "../src/domain/bindings";
import { findTerms, fixedText, selectedTerm, tagTerm } from "../src/domain/ruleTerms";
import { collectRules, markRuleTerms, ruleProject, parseRules } from "../src/domain/rules";
import { fileSource } from "../src/domain/ruleSearch";
import { makeAtom, setExpression, switchAtom } from "../src/domain/parameters";
import { operations, optionsFor } from "../src/domain/operations";
import { savedTerms, bookmarks, saveRule, forgetRule, ruleJSON } from "../src/ruleLibrary";
import { prepareTransfer, matchEntities, emptyBindings } from "../src/domain/transfer";
import { examples } from "../src/examples";
import { unzipSync, strFromU8 } from "fflate";

function blank() {
  return { ...newProject(), name: "规则隔离测试", duty: "test_rules", short: "规则" };
}
function testProject(...clauses: Clause[]) {
  const project: Project = blank();
  const mechanic = project.phases[0].mechanics[0];
  mechanic.clauses.push(...clauses);
  return { project, mechanic, ids: clauses.map(c => c.id), label: "测试规则" };
}
function effect(name: string, action: string) {
  const c = newClause("effect", name);
  c.time.at = "判定时";
  c.values.action = action;
  return c;
}

test("手动标记精确到位置，增删文字只解除重叠部分，原稿、同名结果和宏保持原样", () => {
  const record = effect("结果来源", "锁定目标");
  record.values.alias = "青王";
  const c = effect("青王出击", "青王命中「青王」后，青王移动。");
  bind(c, "action", record);
  c.original = c.evidence = c.gap = "青王";
  const raw = newClause("text", "宏");
  raw.values.display = "宏与代码";
  raw.values.text = "  /p 青王\t青王  \r\n\n";
  const data = testProject(record, c, raw);
  const p = data.project;
  p.materials = [{ id: "demo", title: "青王", text: "青王" }];
  const actor = addEntity(p, "角色", "青王");
  const skill = addEntity(p, "技能", "青王");
  const clauses = data.mechanic.clauses;
  const matches = findTerms(clauses, p.entities!, ["角色", actor.name]);
  assert.equal(matches.length, 3);
  assert.equal(tagTerm(clauses, p.entities!, ["角色", actor.name], new Set([matches[1].id, matches[2].id])), 2);
  assert.equal(tagTerm(clauses, p.entities!, ["技能", skill.name]), 1);
  changeValue(p, record, "alias", "首轮青王名单");
  changeValue(p, c, "action", "🐲  " + c.values.action);
  renameEntity(p, actor.id, "烈焰君主");
  assert.equal(c.values.action, "🐲  烈焰君主命中「首轮青王名单」后，烈焰君主移动。");
  assert.equal(c.name, "青王出击");
  assert.equal(c.original, "青王");
  assert.equal(c.gap, "青王");
  assert.equal(p.materials[0].text, "青王");
  assert.equal(raw.values.text, "  /p 青王\t青王  \r\n\n");
  changeValue(p, c, "action", c.values.action.replace("烈焰君主", "青王"));
  renameEntity(p, actor.id, "首领");
  assert.equal(c.values.action, "🐲  青王命中「首轮青王名单」后，首领移动。");
  assert.throws(() => removeEntity(p, actor.id), /还有条款/);
  assert.equal(usesOf(p, actor.id).length, 1);
  detachEntity(c, actor.id);
  removeEntity(p, actor.id);
  renameEntity(p, skill.id, "突袭");
  assert.equal(c.name, "突袭出击");
  assert.equal(raw.values.text, "  /p 青王\t青王  \r\n\n");
  assert.deepEqual(parseProject(p), p);
});

test("实体整理覆盖 62 个示例名称与 127 处用词，原稿、候选正文不变，重开不重复推荐", () => {
  let terms = 0, places = 0;
  for (const { project } of examples) {
    const copy = parseProject(JSON.parse(JSON.stringify(project)));
    for (const { c } of indexProject(copy).values()) c.values = Object.fromEntries(Object.entries(c.values).reverse());
    const list = suggestEntities(copy);
    terms += list.length;
    const ids = new Set(list.flatMap(x => x.matches.map(m => m.id)));
    places += acceptSuggestions(copy, list, ids);
    const again = parseProject(JSON.parse(JSON.stringify(copy)));
    assert.deepEqual(suggestEntities(again), []);
    assert.equal(markdown(again, true), markdown(project, true));
    assert.deepEqual(unzipSync(candidate(again))["strategy.json"], unzipSync(candidate(project))["strategy.json"]);
  }
  assert.deepEqual({ terms, places }, { terms: 62, places: 127 });
  const custom = effect("霸王", "文本里写着霸王");
  custom.id = "hits";
  const other = testProject(custom);
  other.project.duty = "m11s";
  assert.deepEqual(suggestEntities(other.project), []);
  const area = newClause("area");
  area.values.direction = "非活动朝向";
  setExpression(area, "direction", { items: [makeAtom("toward", { point: "非活动朝向" })] });
  assert.deepEqual(suggestEntities(testProject(area).project), []);
});

test("目录名、字段类别、引用冲突和重复位置在工程读取时拒绝", () => {
  const status = newClause("status");
  const { project } = testProject(status);
  const actor = addEntity(project, "角色", "赤王");
  for (const invalid of ["", "\u200B", "名字\n跨行", "「名单」"]) assert.throws(() => addEntity(project, "角色", invalid));
  assert.throws(() => addEntity(project, "角色", " 赤王 "), /同名/);
  assert.throws(() => assertDirectory([actor, { ...actor, name: "蓝王" }]), /标识重复/);
  status.values.actor = actor.name;
  setSingleEntity(status, "actor", actor.id);
  assert.deepEqual(parseProject(project), project);
  const mark = status.mentions![0];
  status.mentions!.push({ ...mark });
  assert.throws(() => parseProject(project), /重叠/);
  status.mentions!.pop();
  status.values.status = actor.name;
  mark.field = "status";
  assert.throws(() => parseProject(project), /需要状态/);
  mark.field = "evidence";
  assert.throws(() => parseProject(project), /不能绑定/);
  mark.field = "actor";
  mark.start = 1;
  assert.throws(() => parseProject(project), /名称不匹配/);
  mark.start = 0;
  mark.entity = "not_known";
  assert.throws(() => parseProject(project), /实体不存在/);
  const reader = effect("引用", "「赤王」");
  reader.bindings = [{ field: "action", source: "x", token: "赤王" }];
  reader.mentions = [{ field: "action", start: 1, entity: actor.id }];
  assert.throws(() => assertMentions(reader, new Map([[actor.id, actor]])), /重叠/);
  const part = newClause("status");
  part.values.status = "赤王的增伤";
  tagTerm([part], [actor], ["角色", "赤王"]);
  editMentions(part, "status", part.values.status, "赤王", [actor]);
  assert.equal(part.mentions, undefined);
});

test("导入、收藏和下载共用白名单，原始资料、停用值和注记不会流入规则或候选包", () => {
  const c = newClause("area", "场心");
  c.values.radius = "4";
  c.values.origin = "场心";
  c.time.at = "出现时";
  c.values.direction = "内部朝向";
  c.values.action = "手写回退缓存";
  setExpression(c, "action", { items: [makeAtom("setHP")] });
  setExpression(c, "direction", { items: [makeAtom("toward", { point: { ref: "offline" } })] });
  c.time.qualifier = "隐藏限定";
  c.time.ref = "stale-time";
  c.time.seconds = "隐藏秒数";
  c.original = c.impact = "私有原稿";
  c.evidence = "私有证据";
  const info = testProject(c);
  info.project.source = "私有来源";
  info.project.manuscript = "私有原稿";
  info.project.materials = [{ id: "secret", title: "资料", text: "私有摘记" }];
  info.mechanic.source = info.mechanic.answer = "私有答题";
  addEntity(info.project, "技能", "未引用技能");
  const rules = collectRules(info);
  const json = ruleJSON(rules);
  assert.doesNotMatch(json, /私有|内部朝向|隐藏|手写回退|未引用技能|offline|stale-time/);
  assert.deepEqual(rules.pending, ["r1"]);
  const source = fileSource(JSON.parse(json), "合成.mmw.rules.json");
  assert.ok(source.rulesOnly);
  assert.doesNotMatch(JSON.stringify(source.project), /私有/);
  assert.equal(fileSource(info.project, "原工程.mmw.json").project.manuscript, "私有原稿");
  const target = blank();
  const result = prepareTransfer(rules, { project: target, focus: focusOf(target) }, emptyBindings());
  assert.match(result.clauses[0].gap, /待核/);
  const content = strFromU8(unzipSync(candidate(result.project))["strategy.json"]);
  assert.doesNotMatch(content, /私有|待核|mmw.rules|entities|mentions/);
  assert.throws(() => parseRules({ ...rules, version: "2" }), /结构或版本/);
  assert.throws(() => parseRules({ ...rules, hidden: "extra" }), /结构或版本/);
  assert.throws(() => parseRules({ ...rules, pending: ["r1", "r1"] }), /待核标记/);
  assert.throws(() => parseRules({ ...rules, entities: [{ id: "x", kind: "状态", name: "未用" }] }), /未使用的实体/);
  const edited = structuredClone(rules);
  edited.clauses[0].values.action = "隐藏内容";
  assert.throws(() => parseRules(edited), /未生效/);
  edited.clauses[0].original = "原稿";
  assert.throws(() => parseRules(edited), /夹带/);
  assert.throws(() => fileSource({ schema_version: "1.0.0" }, "candidate.json"), /站点攻略包/);
});

test("收藏仅访问专用前缀，重复名称独立，损坏项隔离，删除前核对快照", () => {
  const rules = collectRules(testProject(effect("测试", "指定效果")));
  const data = new Map<string, string>([["mmw:mechanics:02:never_open", "not a rule"]]);
  const storage: Storage = {
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => { assert.match(k, /^mmw:rules:1:/u); return data.get(k) ?? null; },
    setItem: (k, v) => { data.set(k, v); },
    removeItem: k => { data.delete(k); },
    clear: () => { throw Error("不可清空"); },
  };
  const id = saveRule(rules, storage);
  saveRule(rules, storage);
  const original = bookmarks(storage);
  assert.equal(original.items.length, 2);
  assert.equal(original.error, "");
  data.set("mmw:rules:1:damaged", "{");
  const mixed = bookmarks(storage);
  assert.equal(mixed.items.length, 2);
  assert.match(mixed.error, /1 份/);
  forgetRule(mixed.items.find(i => i.id !== id)!, storage);
  data.set("mmw:rules:1:" + id, "{}");
  assert.throws(() => forgetRule(mixed.items.find(i => i.id === id)!, storage), /已更改/);
  assert.equal(data.size, 3);
  assert.throws(() => saveRule(rules, { ...storage, setItem: () => { throw Error("quota"); } }), /无法保存/);
});

test("解除绑定后的同名用词保持为普通文字，插入或改绑结果不影响其他位置", () => {
  const a = newClause("status"), b = newClause("status");
  a.values.actor = b.values.actor = "甲方";
  const c = effect("参照", "甲方靠近「甲方」");
  const src = effect("目标", "锁定");
  src.values.alias = "甲方";
  const data = testProject(a, b, c, src);
  const entity = addEntity(data.project, "角色", "甲方");
  tagTerm(data.mechanic.clauses, data.project.entities!, ["角色", "甲方"]);
  detachEntity(b, entity.id);
  bind(c, "action", src, undefined, data.project.entities);
  assert.equal(c.mentions?.length, 1);
  changeValue(data.project, src, "alias", "结果");
  const rules = collectRules(data);
  assert.ok(rules.clauses[0].mentions?.length);
  assert.equal(rules.clauses[1].mentions, undefined);
  renameEntity(data.project, entity.id, "改名");
  assert.equal(a.values.actor, "改名");
  assert.equal(b.values.actor, "甲方");
  assert.equal(c.values.action, "改名靠近「结果」");
  const next = effect("新来源", "锁定");
  next.values.alias = "第二次";
  bind(c, "action", next, 0, data.project.entities);
  renameEntity(data.project, entity.id, "再次改名");
  assert.equal(c.values.action, "「第二次」再次改名靠近「结果」");
});

test("手动补齐结果引号时只解除其内的实体，实体改名不允许与已有结果重叠", () => {
  const source = effect("来源", "第一次选取");
  source.values.alias = "甲方";
  const target = effect("下轮", "「甲方」和甲方靠近甲方及「青王」");
  bind(target, "action", source);
  const { project, mechanic } = testProject(source, target);
  const first = addEntity(project, "角色", "甲方");
  const second = addEntity(project, "技能", "青王");
  assert.equal(tagTerm(mechanic.clauses, project.entities!, ["角色", "甲方"]), 2);
  assert.equal(tagTerm(mechanic.clauses, project.entities!, ["技能", "青王"]), 1);
  changeValue(project, target, "action", target.values.action.replace("和", "和「"));
  changeValue(project, target, "action", target.values.action.replace("靠近", "」靠近"));
  assert.equal(target.mentions?.length, 2);
  const before = JSON.stringify(project);
  assert.throws(() => renameEntity(project, second.id, "甲方"), /绑定重叠/);
  assert.equal(JSON.stringify(project), before);
  renameEntity(project, first.id, "乙方");
  changeValue(project, source, "alias", "首轮名单");
  assert.equal(target.values.action, "「首轮名单」和「首轮名单」靠近乙方及「青王」");
  assert.deepEqual(parseProject(project), project);
});

test("长条款按需取回同名词，继续加载后能单独标记后面的用词", () => {
  const c = effect("演习", "🐲击退任意目标，".repeat(215));
  const { project, mechanic } = testProject(c);
  const entity = addEntity(project, "角色", "🐲");
  const get = (limit: number) => findTerms(mechanic.clauses, project.entities!, ["角色", "🐲"], limit);
  const first = get(100), more = get(200);
  assert.equal(first.length, 100);
  assert.equal(more.length, 200);
  assert.deepEqual(first.map(m => m.id), more.slice(0, 100).map(m => m.id));
  const review = fixedText([c], project.entities!)[0];
  const preferred = selectedTerm(review, more[177].start, more[177].start + 2);
  const pinned = findTerms([c], project.entities!, preferred.term, 100, preferred.position);
  assert.equal(pinned.length, 100);
  assert.equal(pinned[0].id, more[177].id);
  assert.equal(tagTerm([c], project.entities!, ["角色", "🐲"], new Set([more[177].id])), 1);
  assert.equal(get(215).length, 214);
  renameEntity(project, entity.id, "演习首领");
  assert.equal(c.values.action.indexOf("演习首领"), more[177].start);
  assert.deepEqual(parseProject(project), project);
});

test("核对区只将选定位置的未绑定文字提为实体，避免与已有标记、结果、原文重叠", () => {
  const source = effect("选取来源", "锁定");
  source.values.alias = "名单";
  const c = effect("回击", "🐉甲方靠近「名单」，甲方选择    甲方   ");
  bind(c, "action", source);
  const raw = newClause("text", "原文");
  raw.values.text = "甲方";
  const original = collectRules(testProject(source, c, raw));
  const lines = fixedText(original.clauses, original.entities);
  const line = lines.find(l => l.text.startsWith("🐉"))!;
  const named = line.text.indexOf("名单");
  assert.throws(() => selectedTerm(line, named, named + 1), /包含已绑定/);
  assert.throws(() => selectedTerm(lines.find(l => l.title === "原文")!, 0, 1), /整条复用/);
  const seed = selectedTerm(line, line.text.lastIndexOf("甲方") - 3, line.text.length);
  assert.deepEqual(seed.term, ["角色", "甲方"]);
  const { data, entity } = markRuleTerms(original, seed.term, new Set([seed.position]));
  const now = fixedText(data.clauses, data.entities).find(l => l.id === line.id && l.label === line.label)!;
  const at = line.text.lastIndexOf("甲方");
  assert.deepEqual(now.protectedRanges, [{ start: named - 1, end: named + 3 }, { start: at, end: at + 2 }]);
  assert.throws(() => selectedTerm(now, at - 1, at + 1), /包含已绑定/);
  assert.throws(() => markRuleTerms(data, seed.term, new Set([seed.position])), /位置已变化/);
  assert.equal(entity.name, "甲方");
  assert.equal(original.entities.length, 0);
  assert.deepEqual(parseRules(JSON.parse(ruleJSON(data))), data);
});

test("收藏池只提供同类的通用短语，跳过实体、名单、宏和隐藏回退输入", () => {
  const a = effect("第一条", "测试");
  a.time.at = "信号亮起后的次轮";
  a.values.alias = "不能进入共享词库";
  const b = effect("第二条", "测试");
  b.time.at = "另一个不能进入的回退输入";
  setExpression(b, "at", { items: [makeAtom("skillTime", { skill: "新技能名" })] });
  const raw = newClause("text");
  raw.values.text = "绝不进入的私人宏";
  raw.values.display = "宏与代码";
  const rules = collectRules(testProject(a, b, raw));
  const phrases = savedTerms([{ id: "one", rules }]);
  assert.deepEqual([...(phrases.get("times") ?? [])], ["信号亮起后的次轮"]);
  assert.doesNotMatch(JSON.stringify([...phrases.values()].flatMap(values => [...values])), /不能进入|新技能名|私人宏/);
  assert.throws(() => parseProject(rules), /跨副本复用/);
});

test("组内文字引用与实体同时改名，两个结果交换名称不串写", () => {
  const left = effect("左来源", "记录左侧"), right = effect("右来源", "记录右侧");
  left.values.alias = "左";
  right.values.alias = "右侧名单";
  const c = effect("结算", "「左」由灯塔引导，「右侧名单」靠近灯塔。");
  bind(c, "action", left);
  bind(c, "action", right);
  const rules = collectRules({ ...testProject(left, right, c), known: [["对象", "灯塔"]] });
  const target = blank();
  const pick = emptyBindings();
  const local = addEntity(target, "对象", "月亮中央");
  pick.entities.set("e1", local);
  pick.aliases = new Map([["r1", right.values.alias], ["r2", left.values.alias]]);
  const result = prepareTransfer(rules, { project: target, focus: focusOf(target) }, pick);
  assert.equal(result.clauses[2].values.action, "「右侧名单」由月亮中央引导，「左」靠近月亮中央。");
  renameEntity(result.project, local.id, "甲");
  assert.equal(result.clauses[2].values.action, "「右侧名单」由甲引导，「左」靠近甲。");
  pick.aliases.set("r2", right.values.alias);
  assert.throws(() => prepareTransfer(rules, { project: target, focus: focusOf(target) }, pick), /相同的名称/);
  assert.equal(target.phases[0].mechanics[0].clauses.length, 0);
});

test("含实体的判例范围随显式换名同步，不掩盖已有的预期差异", () => {
  const p = structuredClone(examples[2].project);
  const { c, m } = indexProject(p).get("share")!;
  c.values.scope = "北塔本击";
  for (const t of m.cases) t.scope = c.values.scope;
  const rules = collectRules({ project: p, mechanic: m, label: m.title, ids: m.clauses.map(row => row.id), known: [["对象", "北塔"]] });
  const target = blank();
  const entity = addEntity(target, "对象", "南塔");
  const pick = emptyBindings();
  pick.entities.set("e1", entity);
  const result = prepareTransfer(rules, { project: target, focus: focusOf(target) }, pick);
  const cases = result.project.phases[0].mechanics[0].cases;
  assert.equal(cases[0].scope, "南塔本击");
  assert.deepEqual(check(result.project).filter(i => i.field === "cases"), []);
  cases[1].scope = "其他范围";
  renameEntity(result.project, entity.id, "第一座塔");
  assert.equal(cases[0].scope, "第一座塔本击");
  assert.equal(cases[1].scope, "其他范围");
  assert.equal(check(result.project).filter(i => i.field === "cases").length, 1);
});

test("宏只作整条复用，空格与 CRLF 原样回读，组合条件和连续动作保留顺序", () => {
  const c = newClause("branch", "双条件");
  c.time.at = "出现时";
  setExpression(c, "condition", { items: [makeAtom("actorTest"), makeAtom("hasStatus", { status: "自定义增益" })], join: "全部满足" });
  setExpression(c, "yes", { items: [makeAtom("setHP"), makeAtom("warp")], join: "结算后" });
  const raw = newClause("text", "宏");
  raw.values.display = "宏与代码";
  raw.values.text = "  /p 自定义增益\t一  \r\n\r\n/p 二 ";
  const rules = parseRules(collectRules(testProject(c, raw)));
  assert.ok(fixedText(rules.clauses, rules.entities).some(item => item.text === raw.values.text));
  assert.equal(rules.entities[0].name, "自定义增益");
  assert.equal(rules.entities.length, 1);
  const target = blank(), pick = emptyBindings();
  pick.entities = matchEntities(rules.entities, target, pick.entities);
  pick.entities.get("e1")!.name = "新状态";
  const copy = prepareTransfer(rules, { project: target, focus: focusOf(target) }, pick);
  assert.equal(copy.clauses[0].parameters?.condition.items[1].args.status, "新状态");
  assert.deepEqual(copy.clauses[0].parameters?.yes, c.parameters?.yes);
  assert.equal(copy.clauses[1].values.text, raw.values.text);
  const atom = copy.clauses[0].parameters!.condition.items[1];
  assert.deepEqual(switchAtom(atom, atom.op, indexProject(copy.project)).mentions, atom.mentions);
});

test("246 种操作与所支持的栏位共 2045 种搭配，从一份工程经文件回读再交给另一份工程", () => {
  const visited = new Set<string>();
  const combinations = new Set<string>();
  for (const kind of kinds) {
    const c = newClause(kind);
    const fields = templates[kind].fields.map(f => f.key);
    if (timed(kind)) fields.push("at", "qualifier");
    for (const field of fields) for (const op of optionsFor(c, field)) {
      combinations.add([kind, field, op].join("."));
      visited.add(op);
      const owner = newClause(kind);
      const source = effect("来源", "记录测试取值");
      source.values.alias = "测试结果";
      source.output = "名单";
      if (owner.kind === "area") owner.values.shape = "扇形";
      if (field === "qualifier") { owner.time.mode = "同时"; owner.time.ref = source.id; }
      if ("ref" in owner.values) owner.values.ref = source.id;
      const atom = makeAtom(op);
      for (const [k, spec] of Object.entries(operations[op].fields)) {
        if (spec.type !== "term" || spec.initial) continue;
        if (spec.binding) {
          source.output = spec.accepts[0];
          atom.args[k] = { ref: source.id };
        } else atom.args[k] = "测试专名";
      }
      setExpression(owner, field, { items: [atom] });
      const data = testProject(source, owner);
      const snapshot = parseRules(JSON.parse(ruleJSON(collectRules(data))));
      const portable = ruleProject(snapshot);
      const local = portable.phases[0].mechanics[0];
      const one = collectRules({ project: portable, mechanic: local, ids: ["r2"], field, label: op, known: [], includeDependencies: true });
      const dest = newClause(kind);
      if (kind === "area") dest.values.shape = "扇形";
      if (field === "qualifier") dest.time.mode = "同时";
      const { project } = testProject(dest);
      if (op === "linkedStatus") {
        const status = newClause("status");
        status.values.status = "测试状态";
        status.time.at = "开始时";
        status.values.actor = "首领";
        dest.time.ref = status.id;
        project.phases[0].mechanics[0].clauses.push(status);
      }
      const pick = emptyBindings();
      pick.entities = matchEntities(one.entities, project, pick.entities);
      const result = prepareTransfer(one, { project, focus: focusOf(project), field }, pick, field);
      const copy = result.clauses.at(-1)!;
      assert.equal(copy.parameters![field].items[0].op, op);
      assert.ok(holders(copy).length > 1);
      assert.ok(clauseSlots(copy).length);
    }
  }
  assert.deepEqual([...visited].sort(), Object.keys(operations).sort());
  assert.equal(visited.size, 246);
  assert.equal(combinations.size, 2045);
});
