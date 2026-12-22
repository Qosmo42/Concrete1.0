import { instanceRules, instances } from "./index";
import { renameBoundTokens } from "../domain/bindings";
import { scopeArguments } from "../domain/scopeInputs";
import { trackCaseScopes } from "../domain/caseScopes";
import { groups } from "../domain/cases";
import { assertDirectory, rewriteEntities, unmark } from "../domain/entities";
import { atomPaths, indexProject, type Clause, type Entity, type Mechanic, type Project } from "../domain/model";
import { expandCommonWords, fixedText } from "../domain/ruleTerms";
import { collectRules, parseRules, ruleProject, type RuleSet } from "../domain/rules";
import { templates } from "../domain/templates";
import { transferEntities } from "../domain/transfer";

// 只用完全一致且唯一的操作序列建议占位名。即使匹配，也不从原实例复制任何参数、条件或引用。
function structure(clauses: Clause[]) {
  return JSON.stringify(clauses.map(c => [c.kind, c.output, Object.keys(c.parameters ?? {}).sort().map(field =>
    [field, c.parameters![field].items.map(root => [...atomPaths(root)].map(({ path, atom }) => [path, atom.op]))])]));
}

function prototypeFor(clauses: Clause[]) {
  const pattern = structure(clauses);
  const matches = instances.filter(item => structure(item.project.phases[0].mechanics[0].clauses) === pattern);
  if (matches.length === 1) return instanceRules(matches[0]);
}

function positions(rules: RuleSet) {
  const slots = new Map<string, string>();
  for (const [i, c] of rules.clauses.entries()) {
    for (const m of c.mentions ?? []) if (m.field !== "name") slots.set(i + "." + m.field, m.entity);
    for (const [k, expression] of Object.entries(c.parameters ?? {})) {
      for (const [j, root] of expression.items.entries()) for (const { atom, path } of atomPaths(root)) {
        for (const m of atom.mentions ?? []) slots.set([i, k, j, ...path, m.field].join("."), m.entity);
      }
    }
  }
  for (const [i, row] of (rules.context?.mechanicRules ?? []).entries()) for (const [key, value] of Object.entries(row.args)) {
    if (typeof value === "object") slots.set(["scope", i, row.op, key].join("."), value.entity);
  }
  return slots;
}

function neutralEntities(rules: RuleSet, prototype?: RuleSet) {
  const names = new Map<string, Set<string>>();
  if (prototype) {
    const slots = positions(prototype);
    for (const [at, id] of positions(rules)) {
      const match = prototype.entities.find(e => e.id === slots.get(at));
      if (!match || match.kind !== rules.entities.find(e => e.id === id)?.kind) continue;
      if (!names.has(id)) names.set(id, new Set());
      names.get(id)!.add(match.name);
    }
  }
  const used = new Set<string>();
  const result = new Map<string, Entity>();
  for (const e of rules.entities) {
    const options = names.get(e.id);
    const base = options?.size === 1 ? [...options][0] : e.kind;
    let n = 1;
    let name = base === e.kind ? base + n : base;
    while (used.has(e.kind + ":" + name)) name = base + (++n);
    used.add(e.kind + ":" + name);
    result.set(e.id, { ...e, name });
  }
  return result;
}

export function neutralVariant(project: Project, mechanic: Mechanic) {
  const selected = collectRules({ project, mechanic, ids: mechanic.clauses.map(c => c.id), label: mechanic.title, known: [] });
  return neutralSelection(selected);
}

export function neutralSelection(selected: RuleSet) {
  if (selected.field) throw Error("请选取完整条款后再另存为实例。");
  const rules = structuredClone(selected);
  if (rules.context?.phase || rules.context?.mechanic) {
    throw Error("阶段或机制含手写总句。请先拆成适用条件，或从“跨副本复用 → 本工程”按原词保存。");
  }
  for (const clause of rules.clauses) expandCommonWords(clause);
  const fixed = fixedText(rules.clauses, rules.entities);
  if (fixed.length) {
    const first = fixed[0];
    throw Error(`仍有 ${fixed.length} 处固定文字，首处为「${first.title}」的「${first.label}」。请改用参数或绑定实体，也可从“本工程”按原词保存。`);
  }
  const model = prototypeFor(rules.clauses);
  const fallback = templates[rules.clauses[0].kind].title + " · " + rules.clauses.length + " 条";
  rules.label = (model?.label ?? fallback) + " · 变体";
  const directory = new Map(rules.entities.map(e => [e.id, e]));
  const entities = neutralEntities(rules, model);
  for (const rows of [rules.context?.phaseRules, rules.context?.mechanicRules]) {
    for (const value of scopeArguments(rows)) if (typeof value === "object") delete value.short;
  }
  const aliases = new Map<string, string>();
  const refreshCases = trackCaseScopes(rules.cases, rules.clauses);
  for (const [i, c] of rules.clauses.entries()) {
    unmark(c, "name");
    const example = model?.clauses[i];
    c.name = example?.name ?? templates[c.kind].title + " " + (i + 1);
    rewriteEntities(c, directory, entities);
    if (c.values.alias) {
      c.values.alias = example?.values.alias || "步骤" + (i + 1) + (c.output === "其他" ? "结果" : c.output);
      aliases.set(c.id, c.values.alias);
    }
  }
  for (const [i, e] of rules.external.entries()) {
    e.name = "外部" + templates[e.kind].title + " " + (i + 1);
    if (e.alias) {
      e.alias = "外部结果" + (i + 1);
      aliases.set(e.id, e.alias);
    }
  }
  for (const c of rules.clauses) {
    for (const field of new Set(c.bindings.map(b => b.field))) renameBoundTokens(c, field, aliases);
  }
  refreshCases();
  rules.entities = transferEntities({ clauses: rules.clauses, entities: [...entities.values()] },
    [...(rules.context?.phaseRules ?? []), ...(rules.context?.mechanicRules ?? [])]);
  rules.instance = true;
  const variant = parseRules(rules);
  const snapshot = ruleProject(variant);
  const active = groups(snapshot.phases[0].mechanics[0], indexProject(snapshot));
  if (rules.cases.some(t => !active.some(row => row.source === t.source && row.scope === t.scope &&
      t.expected.every(item => row.rules.includes(item.clause))))) {
    throw Error("旧人数判例的范围与现有名单不一致，请先核对发生范围。");
  }
  return variant;
}

export function nameSlots(variant: RuleSet, names: Record<string, string>) {
  if (!variant.instance) throw Error("只有通用实例可重命名占位。");
  const data = structuredClone(variant);
  const before = new Map(data.entities.map(e => [e.id, e]));
  data.entities = data.entities.map(e => Object.hasOwn(names, e.id) ? { ...e, name: names[e.id].trim() } : e);
  assertDirectory(data.entities);
  const after = new Map(data.entities.map(e => [e.id, e]));
  const refresh = trackCaseScopes(data.cases, data.clauses);
  for (const c of data.clauses) rewriteEntities(c, before, after);
  refresh();
  return parseRules(data);
}
