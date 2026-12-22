import { z } from "zod";
import {
  allAtoms, caseSchema, clauseSchema, entitySchema, idSchema, indexProject, kinds, newMechanic, newProject, outputs, scopeRulesSchema,
  type Clause, type Entity, type Mechanic, type Project,
} from "./model";
import { activeBindings } from "./bindings";
import { dependencies, isList, parseProject } from "./checks";
import { holders, unmark } from "./entities";
import { operations } from "./operations";
import { activeExpressions, activeParameter, setExpression } from "./parameters";
import { newClause, templates, timed } from "./templates";
import { fixedText, suggestTerms, tagTerm, type NamedTerm } from "./ruleTerms";
import { mapScope, scopeEntityIds, scopeText } from "./scopes";
import { groupFields } from "./ruleGroups";

const externalSchema = z.strictObject({
  id: idSchema, name: z.string(), kind: z.enum(kinds), output: z.enum(outputs), alias: z.string(),
});
const ruleSchema = z.strictObject({
  format: z.literal("mmw.rules"), version: z.literal("1"), label: z.string().trim().min(1), instance: z.literal(true).optional(),
  entities: z.array(entitySchema), external: z.array(externalSchema), clauses: z.array(clauseSchema).min(1),
  context: z.strictObject({ phase: z.string(), mechanic: z.string(), phaseRules: scopeRulesSchema, mechanicRules: scopeRulesSchema }).optional(),
  cases: z.array(caseSchema), pending: z.array(idSchema), field: z.string().min(1).optional(),
});
export type RuleSet = z.infer<typeof ruleSchema>;
export type External = RuleSet["external"][number];

export function ruleContext(rules: RuleSet) {
  const context = rules.context;
  if (!context) return "";
  return [
    scopeText({ scope: context.phase, scopeRules: context.phaseRules }, rules.entities),
    scopeText({ scope: context.mechanic, scopeRules: context.mechanicRules }, rules.entities),
  ].filter(Boolean).join("\n");
}

export function markRuleTerms(rules: RuleSet, term: NamedTerm, positions: Set<string>) {
  const data = structuredClone(rules);
  if (!positions.size || tagTerm(data.clauses, data.entities, term, positions) !== positions.size) {
    throw Error("用词位置已变化，请重新查找。");
  }
  const entity = data.entities.find(e => e.kind === term[0] && e.name === term[1])!;
  return { data, entity };
}

export function fieldText(c: Clause, field: string) {
  return field === "at" || field === "qualifier" ? c.time[field] : c.values[field];
}
export function writeField(c: Clause, field: string, text: string) {
  if (field === "at" || field === "qualifier") c.time[field] = text;
  else c.values[field] = text;
}

function* inactiveArguments(c: Clause) {
  for (const [, expression] of activeExpressions(c)) for (const atom of allAtoms(expression.items)) {
    for (const key of Object.keys(atom.args)) {
      const spec = operations[atom.op].fields[key];
      if (spec.optional && !activeParameter(atom, spec)) yield { atom, key, spec };
    }
  }
}

function dropInactive(c: Clause) {
  for (const { atom, key } of inactiveArguments(c)) {
    delete atom.args[key];
    unmark(atom, key);
  }
}

// 从空句型白名单复制，不携带原稿、依据、练习、未生效参数、隐藏值或手写回退缓存。
function activeClause(source: Clause, only?: string) {
  if (only && (["ref", "text", "display", "alias"].includes(only) || only === "timing" && !timed(source.kind))) {
    throw Error("这个字段不能单独复用。");
  }
  const c = newClause(source.kind, only ? "" : source.name, source.id);
  if (only === "qualifier") c.time.mode = source.time.mode;
  if (only && c.kind === "area" && templates.area.fields.find(f => f.key === only)?.visible) c.values.shape = source.values.shape;
  if (!only) c.output = source.output;
  if (timed(c.kind) && (!only || only === "timing")) {
    c.time.mode = source.time.mode;
    if (c.time.mode !== "指定时点") c.time.ref = source.time.ref;
    if (c.time.mode === "延迟") c.time.seconds = source.time.seconds;
  }
  const fields = templates[source.kind].fields.filter(f => !f.visible || f.visible(source.values)).map(f => f.key);
  const clock = source.time.mode === "指定时点" ? "at" : "qualifier";
  if (timed(c.kind)) fields.push(clock);
  const group = only && groupFields(source, only);
  const keep = new Set(group ? group.map(f => f.key) : only ? [only === "timing" ? clock : only] : fields);
  const expressions = new Map(activeExpressions(source));
  for (const field of keep) {
    if (!fields.includes(field)) throw Error("来源条款没有这个生效字段。");
    const expression = expressions.get(field);
    if (expression) setExpression(c, field, structuredClone(expression));
    else writeField(c, field, fieldText(source, field));
  }
  c.bindings = structuredClone(activeBindings(source).filter(b => keep.has(b.field)));
  const mentions = source.mentions?.filter(m => m.field === "name" && !only || keep.has(m.field) && !expressions.has(m.field));
  if (mentions?.length) c.mentions = structuredClone(mentions);
  dropInactive(c);
  return c;
}

export function remapReferences(c: Clause, ids: Map<string, string>) {
  const target = (id: string) => {
    const resolved = ids.get(id);
    if (!resolved) throw Error(`「${c.name}」有尚未绑定的条款引用。`);
    return resolved;
  };
  if (c.time.ref) c.time.ref = target(c.time.ref);
  if (c.values.ref) c.values.ref = target(c.values.ref);
  for (const link of c.bindings) link.source = target(link.source);
  for (const expr of Object.values(c.parameters ?? {})) {
    for (const item of allAtoms(expr.items)) {
      for (const arg of Object.values(item.args)) if (typeof arg !== "string") arg.ref = target(arg.ref);
    }
  }
}

function useLocalIds(rules: RuleSet) {
  const ids = new Map(rules.clauses.map((c, i) => [c.id, "r" + (i + 1)]));
  const entities = new Map(rules.entities.map((e, i) => [e.id, "e" + (i + 1)]));
  for (const [i, input] of rules.external.entries()) {
    ids.set(input.id, "x" + (i + 1));
    input.id = ids.get(input.id)!;
  }
  for (const c of rules.clauses) {
    c.id = ids.get(c.id)!;
    remapReferences(c, ids);
    for (const holder of holders(c)) for (const mark of holder.mentions ?? []) mark.entity = entities.get(mark.entity)!;
  }
  for (const test of rules.cases) {
    test.source = ids.get(test.source)!;
    for (const expected of test.expected) expected.clause = ids.get(expected.clause)!;
  }
  if (rules.context?.phaseRules) rules.context.phaseRules = mapScope(rules.context.phaseRules, entities);
  if (rules.context?.mechanicRules) rules.context.mechanicRules = mapScope(rules.context.mechanicRules, entities);
  for (const e of rules.entities) e.id = entities.get(e.id)!;
  rules.pending = rules.pending.map(id => ids.get(id)!);
  return rules;
}

export type RuleSelection = {
  project: Project; mechanic: Mechanic; ids: string[]; label: string; known?: NamedTerm[]; field?: string;
  includeDependencies?: boolean;
};

export function collectRules({ project, mechanic, ids, label, known, field, includeDependencies }: RuleSelection): RuleSet {
  const wanted = new Set(ids);
  const local = new Map(mechanic.clauses.map(c => [c.id, c]));
  if (!wanted.size || ids.some(id => !local.has(id)) || (field && wanted.size !== 1)) {
    throw Error("请选择同一机制内的有效条款。");
  }
  // 单栏只追踪本栏的依赖。其他随附来源均为完整条款，按原顺序放到目标条款之前。
  const root = field ? activeClause(local.get(ids[0])!, field) : undefined;
  if (includeDependencies) for (const id of wanted) {
    const c = root?.id === id ? root : local.get(id)!;
    for (const ref of dependencies(c)) if (local.has(ref)) wanted.add(ref);
  }
  const source = mechanic.clauses.filter(c => wanted.has(c.id) && c.id !== root?.id);
  const index = indexProject(project);
  const clauses = source.map(c => activeClause(c));
  if (root) {
    source.unshift(local.get(root.id)!);
    clauses.unshift(root);
  }
  const external: External[] = [];
  const entityIds = new Set<string>();
  for (const c of clauses) {
    for (const id of dependencies(c)) {
      if (root?.id === id) throw Error("本栏与所选来源互相引用，请先修复引用环。");
      if ((!id && c === root) || wanted.has(id) || external.some(row => row.id === id)) continue;
      const row = index.get(id)?.c;
      if (!row) throw Error(`「${c.name}」的来源条款已失效，请先在原工程修复。`);
      external.push({ id, name: row.name, kind: row.kind, output: row.output, alias: row.values.alias ?? "" });
    }
    for (const h of holders(c)) for (const m of h.mentions ?? []) entityIds.add(m.entity);
  }
  const phase = project.phases.find(p => p.mechanics.some(m => m.id === mechanic.id));
  const context = {
    phase: phase?.scope ?? "", mechanic: mechanic.scope,
    ...(phase?.scopeRules ? { phaseRules: phase.scopeRules } : {}),
    ...(mechanic.scopeRules ? { mechanicRules: mechanic.scopeRules } : {}),
  };
  for (const id of [...scopeEntityIds(context.phaseRules), ...scopeEntityIds(context.mechanicRules)]) entityIds.add(id);
  const entities: Entity[] = structuredClone((project.entities ?? []).filter(e => entityIds.has(e.id)));
  // 已有目录的工程以作者标记为准。手动解除的同名词不应在下一次复用时自动绑回去。
  suggestTerms(clauses, entities, known ?? (project.entities?.length ? [] : undefined));
  const cases = field ? [] : mechanic.cases.filter(t => wanted.has(t.source) && t.expected.every(x => wanted.has(x.clause)));
  return useLocalIds({
    format: "mmw.rules", version: "1", label: label.trim() || "未命名规则", clauses, external, entities,
    ...(field ? { field } : {}), ...(context.phase.trim() || context.mechanic.trim() || context.phaseRules || context.mechanicRules ? { context } : {}),
    pending: source.filter(c => c.gap.trim() || c.impact.trim()).map(c => c.id), cases: structuredClone(cases),
  });
}

// 文件与本地收藏共用严格校验。外部依赖只保留绑定所需的签名，无原副本的条款正文。
export function ruleProject(rules: RuleSet): Project {
  const project = newProject();
  const m = project.phases[0].mechanics[0];
  m.title = project.name = rules.label;
  if (rules.context) {
    m.scope = rules.context.mechanic;
    project.phases[0].scope = rules.context.phase;
    if (rules.context.phaseRules) project.phases[0].scopeRules = structuredClone(rules.context.phaseRules);
    if (rules.context.mechanicRules) m.scopeRules = structuredClone(rules.context.mechanicRules);
  }
  project.entities = structuredClone(rules.entities);
  m.cases = structuredClone(rules.cases);
  m.clauses = structuredClone(rules.clauses);
  for (const c of m.clauses) if (rules.pending.includes(c.id)) c.gap = "原规则有待核项，请按本副本资料核对。";
  if (rules.external.length) {
    const stubs = newMechanic("需在目标副本绑定");
    stubs.clauses = rules.external.map(e => {
      const c = newClause(e.kind, e.name, e.id);
      c.output = e.output;
      if (Object.hasOwn(c.values, "alias")) c.values.alias = e.alias;
      return c;
    });
    project.phases[0].mechanics.push(stubs);
  }
  return project;
}

function usedEntities({ clauses, context }: Pick<RuleSet, "clauses" | "context">) {
  const ids = new Set(clauses.flatMap(c => holders(c).flatMap(h => (h.mentions ?? []).map(m => m.entity))));
  for (const id of [...scopeEntityIds(context?.phaseRules), ...scopeEntityIds(context?.mechanicRules)]) ids.add(id);
  return ids;
}

// 弹窗中保留试过的尺寸及计数事件。写入与保存时只取当前生效的参数和引用。
export function currentRules(draft: RuleSet) {
  const clauses = draft.clauses.map((c, i) => {
    if (c.kind === "area" && !(draft.field && !i)) return activeClause(c);
    if (inactiveArguments(c).next().done) return c;
    const copy = structuredClone(c);
    dropInactive(copy);
    return copy;
  });
  if (clauses.every((c, i) => c === draft.clauses[i])) return draft;
  const ids = usedEntities({ clauses, context: draft.context });
  const refs = new Set(clauses.flatMap(dependencies));
  return { ...draft, clauses, entities: draft.entities.filter(e => ids.has(e.id)), external: draft.external.filter(row => refs.has(row.id)) };
}

export function parseRules(value: unknown): RuleSet {
  const result = ruleSchema.safeParse(value);
  if (!result.success) throw Error("规则文件结构或版本不符，请检查 " + (result.error.issues[0].path.join(".") || "文件根节点") + "。");
  const rules = result.data;
  const project = parseProject(ruleProject(rules));
  if (rules.instance && (rules.field || rules.context?.phase || rules.context?.mechanic || fixedText(rules.clauses, rules.entities).length)) {
    throw Error("通用实例只接受完整条款、组合总句和已标明实体的选项。单栏或手写内容请按普通规则保存。");
  }
  const used = usedEntities(rules);
  if (rules.entities.some(e => !used.has(e.id))) throw Error("规则文件含未使用的实体。");
  const index = indexProject(project);
  const ids = new Set(rules.clauses.map(c => c.id));
  const root = rules.field ? rules.clauses[0] : undefined;
  const needed = new Set(rules.clauses.flatMap(c => dependencies(c).filter(id => !!id || c !== root)));
  if (root) {
    const reachable = new Set([root.id]);
    for (const id of reachable) {
      for (const ref of dependencies(index.get(id)!.c)) if (ids.has(ref)) reachable.add(ref);
    }
    if (rules.cases.length || reachable.size !== ids.size || needed.has(root.id)) {
      throw Error("单栏规则只能附带本栏依赖的条款，不能包含判例或循环引用。");
    }
  }
  for (const id of needed) if (!index.has(id)) throw Error("规则文件缺少依赖的声明。");
  if (rules.external.some(e => !needed.has(e.id))) throw Error("规则文件含未使用的外部条款。");
  if (new Set(rules.pending).size !== rules.pending.length || rules.pending.some(id => !ids.has(id))) {
    throw Error("规则的待核标记重复或没有对应条款。");
  }
  for (const e of rules.external) {
    if ((index.get(e.id)?.c.values.alias ?? "") !== e.alias) throw Error("外部条款的句型不支持此结果名。");
  }
  for (const c of rules.clauses) {
    if (c.original !== undefined || c.evidence || c.gap || c.impact) throw Error("规则文件不能夹带原稿或注记。");
    for (const { spec } of inactiveArguments(c)) {
      if (spec.type === "term") throw Error("规则文件含未生效的「" + spec.label + "」或实体绑定。");
    }
    const active = activeClause(c, c === root ? rules.field : undefined);
    if (c.name !== active.name || c.output !== active.output || Object.entries(c.values).some(([k, v]) => v !== active.values[k]) ||
        JSON.stringify(c.time) !== JSON.stringify(active.time) ||
        Object.keys(c.parameters ?? {}).length !== Object.keys(active.parameters ?? {}).length ||
        c.bindings.length !== active.bindings.length || c.mentions?.length !== active.mentions?.length) {
      throw Error("规则文件含未生效的字段、参数或绑定。");
    }
  }
  for (const t of rules.cases) {
    if (!ids.has(t.source) || !isList(index.get(t.source)!.c) || t.expected.some(row => {
      const c = index.get(row.clause)?.c;
      return !ids.has(row.clause) || c?.kind !== "count" || c.values.ref !== t.source;
    })) {
      throw Error("规则中的人数判例必须只引用组内名单和人数判定。");
    }
  }
  return rules;
}
