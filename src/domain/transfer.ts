import { trackCaseScopes } from "./caseScopes";
import { renameBoundTokens } from "./bindings";
import { check, dependents, isList, parseProject } from "./checks";
import { mapScope, scopeEntityIds, scopeProblems } from "./scopes";
import { assertDirectory, holders, rewriteEntities, unmark } from "./entities";
import { indexProject, key, locate, newMechanic, type Clause, type Entity, type Focus, type Index, type Mechanic, type Project, type ScopeRule } from "./model";
import { fieldType, optionsFor } from "./operations";
import { expressionRefs, joinsFor, setExpression } from "./parameters";
import { canStoreProject } from "./projectFile";
import { fieldText, remapReferences, writeField, type External, type RuleSet } from "./rules";
import { templates, timed } from "./templates";
import { groupFields } from "./ruleGroups";

export type Bindings = {
  entities: Map<string, Entity>;
  references: Map<string, string>;
  aliases: Map<string, string>;
  withCases: boolean;
};
export type Destination = { project: Project; focus: Focus; field?: string; create?: string; nameEmpty?: string; appendScope?: string; scopeRules?: ScopeRule[] };
export type Prepared = {
  project: Project; focus: Focus; clauses: Clause[]; cases: number; added: number; caseIssues: string[];
};

export function emptyBindings(): Bindings {
  return { entities: new Map(), references: new Map(), aliases: new Map(), withCases: true };
}

export function matchEntities(entities: Entity[], project: Project, previous: Bindings["entities"]) {
  const result = new Map(previous);
  for (const source of entities) {
    if (result.has(source.id)) continue;
    const found = project.entities?.find(e => e.kind === source.kind && e.name === source.name);
    result.set(source.id, found ? { ...found } : { ...source, id: key() });
  }
  return result;
}

export function distinctAliases(clauses: Clause[], existing: Clause[], aliases: Bindings["aliases"]) {
  const result = new Map(aliases);
  const taken = new Set(existing.map(c => c.values.alias?.trim()).filter(Boolean));
  for (const c of clauses) {
    if (!c.values.alias) continue;
    const name = aliases.get(c.id)?.trim() || c.values.alias;
    let next = name;
    let n = 2;
    while (taken.has(next.trim())) next = name + "（" + n++ + "）";
    result.set(c.id, next);
    taken.add(next.trim());
  }
  return result;
}

export function compatibleFields(c: Clause, destination: Clause, field: string) {
  const group = groupFields(c, field);
  if (group) return c.kind === destination.kind && group.every(f => c.values[f.key].trim()) ? [field] : [];
  if (field === "timing") {
    if (!timed(c.kind) || !timed(destination.kind)) return [];
    const present = c.time.mode === "指定时点" ? c.time.at.trim() || c.parameters?.at : c.time.ref;
    return present ? [field] : [];
  }
  const target = templates[destination.kind].fields.find(f => f.key === field);
  if (!target && !(timed(destination.kind) && ["at", "qualifier"].includes(field))) return [];
  if (target?.visible && !target.visible(destination.values)) return [];
  if (field === "at" && destination.time.mode !== "指定时点" || field === "qualifier" && destination.time.mode === "指定时点") return [];
  if (["ref", "alias", "text", "display"].includes(field)) return [];
  const allowed = optionsFor(destination, field);
  const source = templates[c.kind].fields.filter(f => !f.visible || f.visible(c.values)).map(f => f.key);
  if (timed(c.kind)) source.push(c.time.mode === "指定时点" ? "at" : "qualifier");
  return source.filter(key => {
    const expression = c.parameters?.[key];
    if (expression) return (!expression.join || joinsFor(field).includes(expression.join)) &&
      expression.items.every(a => allowed.includes(a.op));
    if (key === "value" && c.kind !== destination.kind) return false;
    const text = fieldText(c, key);
    if (!text || (target?.options && !target.options.includes(text))) return false;
    if (target?.options && c.kind !== destination.kind) return false;
    return key === field || (fieldType(key) !== "参数" && fieldType(key) === fieldType(field));
  });
}

export function referenceChoices(rules: RuleSet, input: External, index: Index, target?: Clause) {
  const blocked = target && dependents(target.id, index);
  const isCount = rules.clauses.some(c => c.kind === "count" && c.values.ref === input.id);
  const named = rules.clauses.some(c => c.bindings.some(b => b.source === input.id) || expressionRefs(c).includes(input.id));
  const read = rules.clauses.some(c => c.kind === "read" && c.values.ref === input.id);
  const sameSource = target && readSource(rules.clauses[0]) === input.id;
  const linkedStatus = rules.clauses.some(c => c.time.ref === input.id && c.parameters?.qualifier?.items.some(item => item.op === "linkedStatus"));
  const reusing = rules.clauses.some(c => c.kind === "reuse" && c.values.ref === input.id);
  return [...index.values()].filter(({ c }) => {
    if (blocked?.has(c.id)) return false;
    if (sameSource && target.values.ref && c.id !== target.values.ref) return false;
    if (linkedStatus && (c.kind !== "status" || !c.values.status?.trim())) return false;
    if (isCount && !isList(c)) return false;
    if (reusing && c.kind !== input.kind) return false;
    if ((read || named) && c.output !== input.output) return false;
    return !named || !!c.values.alias?.trim();
  });
}

export function transferEntities(rules: Pick<RuleSet, "clauses" | "entities">, scopes?: ScopeRule[]) {
  const ids = new Set(scopeEntityIds(scopes));
  for (const c of rules.clauses) for (const h of holders(c)) for (const m of h.mentions ?? []) ids.add(m.entity);
  return rules.entities.filter(e => ids.has(e.id));
}

function mapEntities(entities: Entity[], project: Project, pick: Pick<Bindings, "entities">) {
  const additions: Entity[] = [];
  const resolved = new Map<string, Entity>();
  for (const old of entities) {
    const choice = pick.entities.get(old.id);
    if (!choice) throw Error(`请绑定${old.kind}「${old.name}」。`);
    if (choice.kind !== old.kind) throw Error(`「${old.name}」需要绑定同类实体。`);
    const existing = project.entities?.find(e => e.id === choice.id) ?? additions.find(e => e.id === choice.id);
    if (existing && (existing.kind !== choice.kind || existing.name !== choice.name)) {
      throw Error("目标实体已经变化，请重新选择。");
    }
    if (!existing) additions.push(structuredClone(choice));
    resolved.set(old.id, existing ?? choice);
  }
  if (additions.length) {
    assertDirectory([...(project.entities ?? []), ...additions]);
    (project.entities ??= []).push(...additions);
  }
  const renamed = new Set(entities.filter(e => resolved.get(e.id)?.name !== e.name).map(e => e.id));
  return { resolved, renamed, added: additions.length };
}

function mapReferences(rules: RuleSet, index: Index, pick: Bindings, toField?: Clause) {
  const ids = new Map<string, string>();
  const names = new Map<string, string>();
  for (const input of rules.external) {
    const ref = pick.references.get(input.id);
    if (!ref || !referenceChoices(rules, input, index, toField).some(row => row.c.id === ref)) {
      throw Error(`为「${input.name}」选择符合条件的本副本条款。`);
    }
    ids.set(input.id, ref);
    const alias = index.get(ref)!.c.values.alias;
    if (alias) names.set(input.id, alias);
  }
  for (const c of rules.clauses) {
    ids.set(c.id, key());
    if (c.values.alias) {
      const alias = pick.aliases.get(c.id) ?? c.values.alias;
      if (!alias.trim() || /[「」\r\n]/u.test(alias)) throw Error("结果名不能为空或带有换行、引号。");
      names.set(c.id, alias);
    }
  }
  return { ids, names };
}

export function readSource(c: Clause) {
  const result = c.parameters?.value?.items.find(x => x.op === "readNamed")?.args.result;
  return typeof result === "object" ? result.ref : undefined;
}

function applyField(c: Clause, field: string, from: Clause, source: string) {
  const group = groupFields(from, source);
  if (group) {
    for (const f of group) c.values[f.key] = from.values[f.key];
    return;
  }
  if (field === "timing") {
    c.time.mode = from.time.mode;
    c.time.ref = from.time.ref;
    if (from.time.mode === "延迟") c.time.seconds = from.time.seconds;
    const key = from.time.mode === "指定时点" ? "at" : "qualifier";
    applyField(c, key, from, key);
    return;
  }
  const expression = from.parameters?.[source];
  setExpression(c, field, expression);
  if (expression) {
    const ref = readSource(from);
    if (field === "value" && ref) c.values.ref = ref;
    return;
  }
  unmark(c, field);
  writeField(c, field, fieldText(from, source));
  c.bindings = c.bindings.filter(b => b.field !== field);
  for (const link of from.bindings) if (link.field === source) c.bindings.push({ ...link, field });
  for (const mark of from.mentions ?? []) if (mark.field === source) (c.mentions ??= []).push({ ...mark, field });
}

// 调整已插入的条款时复用原 ID，其他机制对这些条款的引用、原稿和注记都不重建。
export function retargetMechanic(before: Project, focus: Focus, draft: Mechanic, choices: Bindings["entities"]) {
  const project = structuredClone(before);
  const { mechanic } = locate(project, focus);
  if (!mechanic || mechanic.id !== draft.id || draft.clauses.length !== mechanic.clauses.length ||
      mechanic.clauses.some((c, i) => c.id !== draft.clauses[i].id)) throw Error("条款列表已经变化，请重新打开调整面板。");
  Object.assign(mechanic, structuredClone(draft));
  const directory = new Map(project.entities?.map(e => [e.id, e]));
  const active = transferEntities({ clauses: mechanic.clauses, entities: [...directory.values()] }, mechanic.scopeRules);
  const { resolved, renamed, added } = mapEntities(active, project, { entities: choices });
  const track = trackCaseScopes(mechanic.cases, mechanic.clauses);
  for (const c of mechanic.clauses) rewriteEntities(c, directory, resolved);
  if (mechanic.scopeRules) {
    mechanic.scopeRules = mapScope(mechanic.scopeRules, new Map([...resolved].map(([id, e]) => [id, e.id])), renamed);
  }
  track();
  parseProject(project);
  const issues = check(project).filter(i => i.focus.mechanic === mechanic.id && (i.level === "阻塞" || i.field === "cases"));
  return { project, mechanic, added, issues };
}

// 预览先完成全部映射和校验，确认后由编辑器作为一次可撤销的事务写入同一份内容。
export function prepareTransfer(rules: RuleSet, dest: Destination, pick: Bindings, sourceField?: string): Prepared {
  const project = structuredClone(dest.project);
  const focus = { ...dest.focus };
  const { phase, mechanic: current, clause } = locate(project, focus);
  const field = dest.field;
  if (!current || current.id !== focus.mechanic || phase.id !== focus.phase) throw Error("请先选中一个目标机制。");
  if (field && (dest.create !== undefined || dest.appendScope || dest.scopeRules?.length)) throw Error("单栏沿用不能更换机制或修改总句。");
  if (dest.nameEmpty !== undefined) {
    if (field || dest.create !== undefined || current.clauses.length || !dest.nameEmpty.trim()) throw Error("只能给空的目标机制命名。");
    current.title = dest.nameEmpty;
  }
  let mechanic = current;
  if (dest.create !== undefined) {
    if (!dest.create.trim()) throw Error("请填写要新建的机制名。");
    mechanic = newMechanic(dest.create);
    phase.mechanics.splice(phase.mechanics.indexOf(current) + 1, 0, mechanic);
    focus.mechanic = mechanic.id;
    focus.clause = "";
  }
  if (dest.appendScope?.trim()) {
    mechanic.scope = [mechanic.scope, dest.appendScope].filter(Boolean).join("\n");
  }
  if (!!rules.field !== !!field || rules.field !== sourceField) throw Error("请按规则类型选择整组或单栏复用。");
  if (field && (!clause || clause.id !== focus.clause || !sourceField || !rules.clauses.length ||
      !compatibleFields(rules.clauses[0], clause, field).includes(sourceField))) throw Error("来源与目标字段不兼容。");
  const index = indexProject(project);
  const { resolved, renamed, added } = mapEntities(transferEntities(rules, dest.scopeRules), project, pick);
  if (dest.scopeRules?.length) {
    const ids = new Map([...resolved].map(([id, entity]) => [id, entity.id]));
    const rows = mapScope(dest.scopeRules, ids, renamed)!;
    (mechanic.scopeRules ??= []).push(...rows);
  }
  const { ids, names } = mapReferences(rules, index, pick, field ? clause : undefined);
  const directory = new Map(rules.entities.map(e => [e.id, e]));
  const incoming = structuredClone(rules.clauses);
  const tests = structuredClone(rules.cases);
  const refreshCases = trackCaseScopes(tests, incoming);
  for (const c of incoming) {
    rewriteEntities(c, directory, resolved);
    if (c.values.alias) c.values.alias = names.get(c.id)!;
    for (const key of new Set(c.bindings.map(b => b.field))) renameBoundTokens(c, key, names);
    if (rules.pending.includes(c.id)) c.gap = "原规则有待核项，请按本副本资料核对。";
    remapReferences(c, ids);
    c.id = ids.get(c.id)!;
  }
  let cases = 0;
  const at = mechanic.clauses.findIndex(row => row.id === focus.clause);
  const additions = field ? incoming.slice(1) : incoming;
  const used = new Set(mechanic.clauses.map(c => c.values.alias?.trim()).filter(Boolean));
  for (const c of additions) {
    const alias = c.values.alias?.trim();
    if (!alias) continue;
    if (used.has(alias)) throw Error(`同一机制内「${alias}」重名，请修改结果名或给重名项加序号。`);
    used.add(alias);
  }
  if (field) {
    mechanic.clauses.splice(at, 0, ...additions);
    applyField(clause!, field, incoming[0], sourceField!);
    if (incoming[0].gap && !clause!.gap.includes(incoming[0].gap)) {
      clause!.gap = [clause!.gap, incoming[0].gap].filter(Boolean).join("\n");
    }
  } else {
    mechanic.clauses.splice(at + 1, 0, ...additions);
    focus.clause = incoming[0].id;
    refreshCases();
    if (pick.withCases) for (const test of tests) {
      mechanic.cases.push({ ...test, source: ids.get(test.source)!,
        expected: test.expected.map(row => ({ ...row, clause: ids.get(row.clause)! })) });
      cases++;
    }
  }
  if (!canStoreProject(project, dest.project)) throw Error("复用后工程超过 4 MiB，请减少条款或先移除已备份的资料。");
  parseProject(project);
  const problem = scopeProblems(dest.scopeRules)[0];
  if (problem) throw Error(problem);
  const inserted = new Set(additions.map(c => c.id));
  const related = field && groupFields(incoming[0], field);
  const caseIssues: string[] = [];
  for (const issue of check(project)) {
    if (issue.field === "cases" && issue.focus.mechanic === mechanic.id) caseIssues.push(issue.message);
    if (issue.level !== "阻塞") continue;
    const affected = inserted.has(issue.focus.clause ?? "") || (field && issue.focus.clause === focus.clause &&
      (issue.field === field || issue.field?.startsWith(field + "-") || issue.message.includes("成环") ||
        related && related.some(f => f.key === issue.field) ||
        field === "inner" && issue.field === "outer" && !!clause?.values.outer ||
        field === "qualifier" && issue.field === "timeRef" && clause?.parameters?.qualifier?.items[0].op === "linkedStatus" ||
        field === "timing" && /^(at|qualifier|timeRef|seconds)(-|$)/.test(issue.field ?? "")));
    if (affected) throw Error(issue.message);
  }
  return { project, focus, clauses: field ? [...additions, clause!] : additions, added, cases, caseIssues };
}
