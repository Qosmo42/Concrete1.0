import { test } from "node:test";
import assert from "node:assert/strict";
import { check, parseProject } from "../src/domain/checks";
import { clauseStructure, elements } from "../src/domain/concepts/resolve";
import { allAtoms, indexProject, type Expression, type Project } from "../src/domain/model";
import { activeExpressions, makeAtom, parameterIssues, removePart, renderExpression, setExpression, setInput } from "../src/domain/parameters";
import { explicitCount } from "../src/domain/headcounts";
import { operations } from "../src/domain/operations";
import { relations } from "../src/domain/relations";
import { collectRules, parseRules } from "../src/domain/rules";
import { splitAction } from "../src/domain/splitActions";
import { newClause } from "../src/domain/templates";
import { formalExamples } from "../src/examples/formal";
import { instances } from "../src/instances";
import { ruleJSON } from "../src/ruleLibrary";

test("降档和后续动作按既有动词、指代、作用对象拆分，切换其中一项不会影响原实例", () => {
  for (const effect of ["激活对应攻击", "停止对应攻击", "解除对应状态"]) {
    const c = newClause("effect"), index = new Map();
    const item = makeAtom("changeTier", { effect });
    const original: Expression = { items: [makeAtom("sampleList"), item], join: "接续" };
    const split = splitAction(original, 1, c, index)!;
    assert.equal(renderExpression(split, c, index), renderExpression(original, c, index));
    const [select, change, event] = split.items;
    assert.equal(change.args.effect, "未指定");
    assert.equal(event.op, "remove");
    const target = event.inputs!.object;
    assert.equal(target.op, "subject");
    assert.equal(target.args.which, "对应");
    assert.equal(target.args.actor, effect.slice(-2));
    target.args.which = "本轮";
    event.args.method = "恢复";
    select.args.count = "3";
    assert.match(renderExpression(split, c, index), /并恢复本轮(攻击|状态)/);
    assert.equal(item.args.effect, effect);
    assert.equal(original.items[0].args.count, "2");
    assert.equal(splitAction(split, 1, c, index), undefined);
  }
});

test("有人和无人可展开为比较关系和人数，支持零与自定义门槛，清空门槛明确待填", () => {
  for (const op of ["occupied", "areaParticipants"]) for (const who of ["有人参与", "无人参与"]) {
    const atom = makeAtom(op, { who });
    const c = newClause("effect"), idx = new Map(), expr = { items: [atom] };
    setExpression(c, "condition", expr);
    const text = () => renderExpression(expr, c, idx);
    const before = text();
    Object.assign(atom.args, explicitCount(operations[op].fields, "who", who));
    assert.equal(atom.args.compare, who === "无人参与" ? "恰好" : "超过");
    assert.equal(atom.args.threshold, "0");
    assert.equal(text(), before);
    assert.deepEqual(parameterIssues(c, idx), []);
    Object.assign(atom.args, { compare: "至少", threshold: "3", side: "外" });
    assert.match(text(), /外至少 3 人参与/);
    atom.args.threshold = "";
    assert.match(text(), /〔人数门槛〕/);
    assert.ok([...elements(clauseStructure(c, idx))].some(e => e.kind === "待填" && e.field === "condition-0-threshold"));
    assert.equal(parameterIssues(c, idx)[0].field, "condition-0-threshold");
    atom.args.who = who;
    assert.equal(parameterIssues(c, idx).length, 0);
    assert.ok(![...elements(clauseStructure(c, idx))].some(e => e.field === "condition-0-threshold"));
  }
});

const first = (p: Project) => p.phases[0].mechanics[0];
function bindings(expr: Expression) {
  return [...allAtoms(expr.items)].flatMap(item => [
    ...(item.mentions ?? []).map(m => [m.entity, m.start, m.short].join("/")),
    ...Object.values(item.args).flatMap(arg => typeof arg === "string" ? [] : [arg.ref]),
  ]).sort();
}

test("拆开可独立排列的动作不改变任何正文、实体或结果绑定。整组另存与重开保持有效", () => {
  const covered = new Map<string, number>();
  for (const source of [...instances, ...formalExamples]) {
    const project = structuredClone(source.project), index = indexProject(project);
    let changed = false;
    for (const { c } of index.values()) {
      for (const [field, expr] of activeExpressions(c)) {
        const saved = structuredClone(expr);
        let current = expr;
        for (let i = expr.items.length - 1; i >= 0; i--) {
          const next = splitAction(current, i, c, index, project.entities);
          if (!next) continue;
          const op = current.items[i].op;
          covered.set(op, (covered.get(op) ?? 0) + 1);
          assert.equal(renderExpression(next, c, index), renderExpression(expr, c, index));
          assert.deepEqual(bindings(next), bindings(expr));
          assert.equal(next.items.length, current.items.length + 1);
          current = next;
          changed = true;
        }
        assert.deepEqual(expr, saved);
        setExpression(c, field, current);
      }
    }
    if (!changed) continue;
    assert.deepEqual(check(parseProject(project)).filter(i => i.level === "阻塞"), []);
    const m = first(project);
    if (project.phases.length === 1 && project.phases[0].mechanics.length === 1) {
      const rules = collectRules({ project, mechanic: m, label: m.title, known: [], ids: m.clauses.map(c => c.id), includeDependencies: true });
      assert.deepEqual(parseRules(JSON.parse(ruleJSON(rules))), rules);
    }
  }
  assert.deepEqual(Object.fromEntries(covered), {
    castDamage: 2, catchRandom: 2, catchSome: 2, dualStatus: 2, coneAt: 2, warpFrom: 2, lineToward: 4, resetField: 3, changeTier: 2,
  });
});

test("中间动作拆开后，保留两侧的连接。删掉来源会提示修复，重新指定承受者可解除", () => {
  const c = newClause("effect"), idx = new Map();
  const expr: Expression = { items: [
    makeAtom("death"), makeAtom("castDamage", { skill: "测试", scale: "高额" }), makeAtom("death"),
  ], join: "同时", links: ["同时", "随后"] };
  const next = splitAction(expr, 1, c, idx)!;
  assert.deepEqual(next.links, ["同时", "接续", "随后"]);
  setExpression(c, "action", next);
  assert.equal([...elements(clauseStructure(c, idx))].find(p => p.field === "action-2-target")?.fromStep, 2);
  next.items[2].args.school = "物理斩击";
  assert.match(renderExpression(next, c, idx), /测试」，造成高额物理斩击伤害，随后/);
  assert.deepEqual(parameterIssues(c, idx), []);
  removePart(next, 1);
  assert.equal(parameterIssues(c, idx)[0].field, "action-1-target");
  const unresolved = [...elements(clauseStructure(c, idx))].find(p => p.field === "action-1-target");
  assert.equal(unresolved?.kind, "待填");
  assert.equal(unresolved.fromStep, undefined);
  next.items[1].args.target = "玩家";
  assert.deepEqual(parameterIssues(c, idx), []);
  const pair = splitAction({ items: [makeAtom("dualStatus")] }, 0, c, idx)!;
  setExpression(c, "action", pair);
  const parts = [...elements(clauseStructure(c, idx))];
  assert.equal(parts.find(p => p.role === "效果")?.value, "表述");
  assert.equal(parts.find(p => p.field === "action-join")?.value, "并列");
  pair.items[1].args.method = "解除";
  assert.equal(renderExpression(pair, c, idx), "附加易伤与解除持续伤害");
  removePart(pair, 0);
  assert.equal(renderExpression(pair, c, idx), "解除持续伤害");
});

test("三路配额即使拆为选人和位移也能同步，不因同名而误用别的收容对象", () => {
  const p = structuredClone(instances.find(i => i.id === "quota_split")!.project);
  const { clauses, cases } = first(p);
  const saved = structuredClone(cases);
  for (const c of clauses.slice(1, 4)) {
    const yes = c.parameters!.yes;
    const result = splitAction(yes, yes.items.length - 1, c, indexProject(p), p.entities);
    if (result) setExpression(c, "yes", result);
    c.values.threshold = "3";
  }
  const last = clauses[3].parameters!.yes.items;
  assert.deepEqual(last.map(a => a.op), ["sampleList", "warp"]);
  const mark = last[1].mentions![0];
  const id = mark.entity;
  mark.entity = "other";
  assert.ok(!relations(clauses).some(s => s.choices));
  mark.entity = id;
  const fix = relations(clauses).find(s => s.choices)?.choices![0];
  assert.ok(fix);
  fix.write(clauses);
  assert.equal(last[0].args.count, "3");
  assert.deepEqual(relations(clauses), []);
  assert.deepEqual(cases, saved);
});

test("上限、基准、系数、周期数量与倍率能独立调整，结构中只出现生效值", () => {
  const c = newClause("effect"), idx = new Map();
  const formula = makeAtom("difference", { actor: "目标", skill: "攻击", x: "当前 HP", floor: "5000", base: "500", factor: "2" });
  const expr: Expression = { items: [formula] };
  assert.match(renderExpression(expr, c, idx), /取 5000 和 500 − 2 ×当前 HP中的较大值/);
  Object.assign(formula.args, { bound: "取较小值", combine: "加", operation: "除" });
  assert.match(renderExpression(expr, c, idx), /取 5000 和 500 \+ 当前 HP ÷ 2中的较小值/);
  setExpression(c, "action", expr);
  formula.args.factor = "0";
  assert.match(parameterIssues(c, idx)[0].message, /正数/);
  formula.args.factor = "2";
  const effect = makeAtom("hitModifier", { change: "乘", factor: "0.5" });
  expr.items[0] = effect;
  assert.equal(renderExpression(expr, c, idx), "末击伤害减半");
  effect.args.factor = "1.4";
  assert.equal(renderExpression(expr, c, idx), "末击伤害乘以 1.4");
  effect.args.change = "提高";
  assert.ok(![...elements(clauseStructure(c, idx))].some(e => e.value === "1.4"));
  expr.items[0] = makeAtom("ticks", { count: "3", change: "获得一层状态" });
  assert.equal(renderExpression(expr, c, idx), "每隔 3 秒获得三层状态");
  const count = [...elements(clauseStructure(c, idx))].find(n => n.field === "action-0-count")!;
  assert.equal(count.value, "3");
  assert.equal(count.unit, "层");
  assert.doesNotMatch(JSON.stringify(clauseStructure(c, idx)), /获得一层状态/);
  const left = makeAtom("lineToward");
  setInput(left, "target", makeAtom("membership", { when: "本次", event: "命中", format: "取身份" }));
  const selection = splitAction({ items: [left] }, 0, c, idx)!;
  selection.items[1].inputs!.members.args.side = "外";
  assert.match(renderExpression(selection, c, idx), /^朝本次命中者.+由线外玩家分摊$/);
});
