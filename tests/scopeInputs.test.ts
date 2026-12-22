import assert from "node:assert/strict";
import { test } from "node:test";
import { parseProject } from "../src/domain/checks";
import { elements, scopeStructure } from "../src/domain/concepts/resolve";
import { addEntity, removeEntity, renameEntity } from "../src/domain/entities";
import { focusOf, newProject, type Entity, type ScopeRule } from "../src/domain/model";
import { explicitCount } from "../src/domain/headcounts";
import { operations } from "../src/domain/operations";
import { collectRules, parseRules } from "../src/domain/rules";
import { combineScope, scopeInputs, setScopeValue } from "../src/domain/scopeInputs";
import { assertScopes, newScopeRule, renderScope, scopeEntityIds, scopePatterns, scopeProblems } from "../src/domain/scopes";
import { emptyBindings, matchEntities, prepareTransfer } from "../src/domain/transfer";
import { byPlace } from "../src/instances/basic";
import { ruleJSON } from "../src/ruleLibrary";

test("总句的定额取自约定，人数短语可展开为门槛，不把缺员猜成某个数", () => {
  const { fields } = scopePatterns.quota;
  for (const word of ["超员", "足额", "缺员"]) assert.equal(explicitCount(fields, "branch", word), undefined);
  for (const word of ["无人", "单人", "多人"]) {
    const r = newScopeRule("quota");
    r.args.branch = word;
    const before = renderScope([r]);
    assertScopes({ scopeRules: [r] }, new Map());
    Object.assign(r.args, explicitCount(fields, "branch", word));
    assert.equal(renderScope([r]), before);
    r.args.threshold = "4";
    assert.match(renderScope([r]), /4 人/);
    r.args.threshold = "-1";
    assert.match(scopeProblems([r]).join(""), /人数门槛/);
    r.args.branch = "足额";
    assert.deepEqual(scopeProblems([r]), []);
    assert.doesNotMatch(JSON.stringify(scopeStructure(r)), /-1/);
  }
});

function composition() {
  const p = structuredClone(byPlace.project);
  const m = p.phases[0].mechanics[0];
  const row = newScopeRule("members");
  m.scopeRules = [row];
  const tower = p.entities!.find(e => e.kind === "对象")!;
  const place = p.entities!.find(e => e.kind === "地点")!;
  const player = p.entities!.find(e => e.kind === "角色")!;
  const state = addEntity(p, "状态", "限制标记");
  setScopeValue(row, "status", { entity: state.id });
  combineScope(row, "pool", scopePatterns.members.fields.pool, "inArea", p.entities!);
  const filter = row.inputs!.pool, area = filter.inputs!.area;
  setScopeValue(filter, "pool", { entity: player.id });
  setScopeValue(area, "object", { entity: tower.id });
  setScopeValue(area, "place", { entity: place.id });
  setScopeValue(area, "which", "未指定");
  return { p, m, state, player, place, tower, row, area };
}

test("总句和正文引用同一对象、位置、角色与状态，改名、另存和跨副本时逐层重绑", () => {
  const { p, m, state, player, place, tower, row, area } = composition();
  const directory = p.entities!;
  const body = () => renderScope(m.scopeRules, directory);
  assert.equal(body(), "仅考虑持有「限制标记」的西侧塔内的玩家。");
  const expected = new Set([tower.id, place.id, player.id, state.id]);
  assert.deepEqual(new Set(scopeEntityIds(m.scopeRules)), expected);
  assert.deepEqual(new Set([...elements([scopeStructure(row, directory)])].flatMap(x => x.entity ?? [])), expected);
  assert.throws(() => removeEntity(p, state.id), /绑定|总句/);
  renameEntity(p, place.id, "东侧");
  assert.equal(body(), "仅考虑持有「限制标记」的东侧塔内的玩家。");
  renameEntity(p, tower.id, "高塔");
  setScopeValue(area, "object", { entity: tower.id, short: "塔" });
  assert.equal(body(), "仅考虑持有「限制标记」的东侧塔内的玩家。");
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p))), p);
  const rules = parseRules(JSON.parse(ruleJSON(collectRules({
    project: p, mechanic: m, label: m.title, ids: m.clauses.map(c => c.id), known: [], includeDependencies: true,
  }))));
  assert.equal(rules.entities.length, 4);
  const dest = { ...newProject(), duty: "new", short: "测试", name: "测试副本" };
  const pick = emptyBindings();
  pick.entities = matchEntities(rules.entities, dest, pick.entities);
  const names: Partial<Record<Entity["kind"], string>> = { 地点: "北侧", 对象: "平台", 角色: "分身", 状态: "新标记" };
  for (const value of pick.entities.values()) value.name = names[value.kind]!;
  const moved = prepareTransfer(rules, { project: dest, focus: focusOf(dest), scopeRules: rules.context!.mechanicRules }, pick);
  const to = parseProject(moved.project), scopes = to.phases[0].mechanics[0].scopeRules;
  assert.deepEqual(new Set(scopeEntityIds(scopes)), new Set(to.entities!.map(e => e.id)));
  assert.ok(!scopeEntityIds(scopes).some(id => expected.has(id)));
  assert.equal(renderScope(scopes, to.entities), "仅考虑持有「新标记」的北侧平台内的分身。");
  assert.equal(body(), "仅考虑持有「限制标记」的东侧塔内的玩家。");
  renameEntity(p, tower.id, "法阵");
  assert.match(body(), /东侧法阵/);
});

test("逐个检查总句能用的组合。不能越过总句边界读取条款结果", () => {
  let count = 0;
  for (const [op, pattern] of Object.entries(scopePatterns)) for (const [k, spec] of Object.entries(pattern.fields)) {
    for (const variant of scopeInputs(spec)) {
      const row = newScopeRule(op);
      combineScope(row, k, spec, variant, []);
      assert.equal(row.inputs![k].op, variant);
      assert.ok(!Object.hasOwn(row.args, k));
      assertScopes({ scopeRules: [row] }, new Map());
      if (variant === "byStatus") {
        assert.equal(row.inputs![k].args.status, "");
        assert.match(scopeProblems([row]).join(""), /状态.*尚未填写/);
        assert.match(renderScope([row]), /〔状态〕/);
        setScopeValue(row.inputs![k], "status", "标记");
      }
      assert.deepEqual(scopeProblems([row]), []);
      assert.doesNotMatch(renderScope([row]), /〔|未指定|undefined/);
      combineScope(row, k, spec, "", []);
      assert.equal(row.inputs, undefined);
      assertScopes({ scopeRules: [row] }, new Map());
      count++;
    }
  }
  assert.equal(count, 14);
  const spec = scopePatterns.members.fields.pool;
  assert.throws(() => combineScope(newScopeRule("members"), "pool", spec, "namedList", []), /不能/);
  for (const mutate of [
    (a: ScopeRule) => { a.args.object = { entity: "missing" }; },
    (a: ScopeRule) => { a.args.which = "unknown"; },
    (a: ScopeRule) => { a.inputs = { object: newScopeRule("party") }; },
    (a: ScopeRule) => { a.op = "toString"; },
    (a: ScopeRule) => { a.args.unknown = "x"; },
  ]) {
    const { p, area } = composition();
    mutate(area);
    assert.throws(() => parseProject(p), /总句/);
  }
  const { p, area, player } = composition();
  setScopeValue(area, "place", { entity: player.id });
  assert.throws(() => parseProject(p), /绑定无效/);
  assert.ok(!scopeInputs(operations.selectedObject.fields.object).length);
});
