import { examples } from "./index";
import { profiles } from "./profiles";
import { instanceRules, instances } from "../instances";
import { addEntity, holders, setSingleEntity } from "../domain/entities";
import { dependencies, parseProject } from "../domain/checks";
import { focusOf, indexProject, inputAt, newProject, type Mechanic, type Project } from "../domain/model";
import { renderClause } from "../domain/render";
import { remapReferences } from "../domain/rules";
import { mapScope, scopeText } from "../domain/scopes";
import { emptyBindings, prepareTransfer, transferEntities } from "../domain/transfer";

function calibrate(source: Mechanic) {
  const [id, names = {}, changes = []] = profiles[source.id];
  const rules = instanceRules(instances.find(item => item.id === id)!);
  const pick = emptyBindings();
  for (const e of rules.entities) pick.entities.set(e.id, { ...e, name: names[e.name] ?? e.name });
  for (const [i, c] of source.clauses.entries()) if (c.values.alias) pick.aliases.set(rules.clauses[i].id, c.values.alias);
  const blank = newProject();
  const out = prepareTransfer(rules, { project: blank, focus: focusOf(blank), scopeRules: rules.context?.mechanicRules }, pick);
  const result = out.project.phases[0].mechanics[0];
  for (const [number, field, key, name, kind, part = 0] of changes) {
    const path = key.split(".");
    const arg = path.pop()!;
    const item = number ? inputAt(result.clauses[number - 1].parameters![field].items[part], path) : undefined;
    if (kind === "简称") {
      const value = item ? item.mentions?.find(m => m.field === arg) : result.scopeRules![+field].args[arg];
      if (!value || typeof value === "string") throw Error(source.title + " 缺少简称所指的实体。");
      value.short = name;
      continue;
    }
    const current = out.project.entities?.find(e => e.name === name && e.kind === kind);
    const entity = kind ? current ?? addEntity(out.project, kind, name) : undefined;
    if (!item) {
      result.scopeRules![+field].args[arg] = entity ? { entity: entity.id } : name;
    } else {
      item.args[arg] = name;
      setSingleEntity(item, arg, entity?.id);
    }
  }
  parseProject(out.project);
  return { result, entities: out.project.entities ?? [] };
}

// 默认只装配随应用分发的教学稿。用户旧稿必须经过逐组匹配、手动选择和输出复核。
function formalize(base: Project, selected?: Set<string>) {
  const project = structuredClone(base);
  const original = indexProject(base);
  for (const phase of project.phases) for (const m of phase.mechanics) {
    if (selected && !selected.has(m.id)) continue;
    const { result, entities } = calibrate(m);
    // 通用平台实例附带两条独立来源。教学工程用已有的跨机制引用，避免重复结算。
    const external = m.id === "throw" ? ["apex-hit", "restore"] : [];
    const ids = new Map(result.clauses.map((c, i) => [c.id, m.clauses[i]?.id ?? external[i - m.clauses.length]]));
    const bound = result.clauses.slice(0, m.clauses.length);
    const local = new Map<string, string>();
    for (const e of transferEntities({ clauses: bound, entities }, result.scopeRules)) {
      const list = (project.entities ??= []);
      let entity = list.find(item => item.kind === e.kind && item.name === e.name);
      if (!entity) {
        let n = list.length + 1;
        while (list.some(item => item.id === base.duty + "-term-" + n)) n++;
        entity = { ...e, id: base.duty + "-term-" + n };
        list.push(entity);
      }
      local.set(e.id, entity.id);
    }
    if (result.scopeRules) {
      m.scopeRules = mapScope(result.scopeRules, local);
      const text = scopeText({ scopeRules: m.scopeRules }, project.entities);
      if (text !== m.scope) throw Error(m.title + " 的组合总句与原稿不符。");
      m.scope = "";
    }
    for (const [i, c] of m.clauses.entries()) {
      const from = bound[i];
      remapReferences(from, ids);
      for (const h of holders(from)) for (const mention of h.mentions ?? []) mention.entity = local.get(mention.entity)!;
      const sameRefs = JSON.stringify(dependencies(from).sort()) === JSON.stringify(dependencies(c).sort());
      if (!sameRefs || c.kind !== from.kind || c.output !== from.output) throw Error(c.name + " 的引用或结果与原稿不符。");
      if (from.parameters) c.parameters = from.parameters;
      if (from.mentions) c.mentions = from.mentions;
    }
  }
  const index = indexProject(project);
  for (const { c } of index.values()) {
    if (renderClause(c, index) !== renderClause(original.get(c.id)!.c, original)) {
      throw Error(c.name + " 的参数输出与原稿不符。");
    }
  }
  return parseProject(project);
}

export const formalExamples = examples.map(item => ({ ...item, project: formalize(item.project) }));

// 比较可编辑内容时忽略对象键顺序。批注、出处、判例和资料不参与替换。
function signature(m: Mechanic) {
  const clauses = m.clauses.map(({ id, kind, name, time, values, bindings, output, parameters, mentions }) =>
    ({ id, kind, name, time, values, bindings, output, parameters, mentions }));
  return JSON.stringify({ scope: m.scope, scopeRules: m.scopeRules, clauses }, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value) ?
      Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
}

const upgradeSources = new Map(examples.map(({ project }, i) => {
  const result = new Map(formalExamples[i].project.phases.flatMap(p => p.mechanics.map(m => [m.id, signature(m)] as const)));
  const raw = project.phases.flatMap(p => p.mechanics.map(m => [m.id, signature(m)] as const));
  return [project.duty, new Map(raw.filter(([id, value]) => value !== result.get(id)))] as const;
}));

export function matchingInstances(project: Project) {
  const reference = upgradeSources.get(project.duty);
  if (!reference) return [];
  return project.phases.flatMap(p => p.mechanics.filter(m => reference.has(m.id) && reference.get(m.id) === signature(m)));
}

export function convertInstances(project: Project, selected: Set<string>) {
  const allowed = new Set(matchingInstances(project).map(m => m.id));
  if (!selected.size || [...selected].some(id => !allowed.has(id))) {
    throw Error("所选机制与原始示例不再一致，请重新选择。");
  }
  return formalize(project, selected);
}
