import { indexProject, type Atom, type Clause, type Entity, type Expression, type Index, type Project, type ScopeRule } from "../model";
import { roundCounts, validCounts } from "../calculations";
import { periodic } from "../modifiers";
import { activeParameter, activeExpressions, argumentFor, hasPreviousTarget } from "../parameters";
import { fieldType, operations } from "../operations";
import { scopePatterns } from "../scopes";
import { templates, timed } from "../templates";
import { vocab, vocabularyFor, type Vocabulary } from "../vocabulary";
import { clausePlans, operationPlans, scopePlans, timingPlan } from "./plans";
import { type Operand, type Step } from "./steps";
import { concepts, type WordNode } from "./words";

export type Element = {
  role: string;
  kind: "操作" | "组合" | "基础词" | "实体" | "条款" | "结果" | "数值" | "名称" | "原文" | "待填" | "表述";
  value: string;
  field?: string;
  ref?: string;
  fromStep?: number;
  entity?: string;
  short?: string;
  start?: number;
  unit?: string;
  parts?: Element[];
};

export function wordElement(role: string, value: string): Element {
  const current = concepts.get(value);
  function expand(label: string, node: WordNode): Element {
    if (node.parts.length) return { role: label, kind: "组合", value: node.value,
      parts: node.parts.map(p => expand(p.role, p.node)) };
    const kind = node.name === "语法与表述" ? "表述" : node.name === "名称与标识" ? "名称" :
      node.name === "数值与单位" && /^\d+(?:\.\d+)?$/.test(node.value) ? "数值" : "基础词";
    return { role: label, kind, value: node.value };
  }
  return current ? expand(role, current) : { role, value, kind: value ? "原文" : "待填" };
}

function bind(plan: Step, lookup: (key: string) => Element | undefined, role = ""): Element {
  function run(arg: Operand): Element[] {
    if (typeof arg === "string") {
      const part = lookup(arg);
      return part ? [part] : [];
    }
    if ("value" in arg) return [wordElement(arg.role, arg.value)];
    const parts = arg.args.flatMap(run);
    if (!parts.length && arg.args.length) return [];
    return [{ role: "", kind: "操作", value: arg.basic, parts }];
  }
  return { role, kind: "操作", value: plan.basic, parts: plan.args.flatMap(run) };
}

function reference(role: string, ref: string, index: Index, kind: "条款" | "结果" = "结果"): Element {
  const row = index.get(ref)?.c;
  return { role, ref, kind: ref ? kind : "待填", value: (kind === "结果" && row?.values.alias) || row?.name || ref };
}

function raw(role: string, value: string, words?: Vocabulary): Element {
  if (!value) return { role, value, kind: "待填" };
  if (words === "aliases" || words === "statuses" || words === "skills") return { role, value, kind: "名称" };
  return words && vocab[words].includes(value) ? wordElement(role, value) : { role, value, kind: "原文" };
}

// 有标记的字面永远先解释为引用。不得根据实体名或别名猜测选人规则。
function marked(
  role: string, holder: Atom | Clause, field: string, value: string, entities: readonly Entity[], index: Index,
): Element | undefined {
  const parts: Element[] = [];
  for (const mark of holder.mentions ?? []) {
    if (mark.field !== field) continue;
    const name = entities.find(e => e.id === mark.entity)?.name ?? mark.entity;
    parts.push({ role, entity: mark.entity, value: name, kind: "实体", short: mark.short, start: mark.start });
  }
  if ("bindings" in holder) {
    for (const b of holder.bindings) if (b.field === field) parts.push(reference(b.token, b.source, index));
  }
  if (!parts.length) return;
  if (parts.length === 1 && parts[0].value === value) return parts[0];
  return { role, kind: "原文", value, parts };
}

export function resolveAtom(atom: Atom, clause: Clause, index: Index, entities: readonly Entity[], path: string, role = ""): Element {
  const spec = operations[atom.op];
  const root = bind(operationPlans[atom.op], key => {
    const field = path + "-" + key;
    const desc = spec.fields[key], name = desc.label;
    if (!activeParameter(atom, desc)) return;
    if (atom.op === "ticks") {
      const current = periodic[String(atom.args.change)];
      if (key === "change") return { role: name, kind: "操作", value: "事件", field,
        parts: [wordElement("动作", current.action), wordElement("效果", current.effect)] };
      if (key === "count") {
        const value = String(argumentFor(atom, key, desc));
        return { role: name, kind: value ? "数值" : "待填", field, value, unit: current.unit };
      }
    }
    const nested = atom.inputs?.[key];
    if (nested) return { ...resolveAtom(nested, clause, index, entities, field, name), field: field + "-input" };
    const arg = argumentFor(atom, key, desc);
    if (desc.optional && !desc.initial && !arg) return;
    if (arg === "未指定" && (desc.type === "choice" ||
        (desc.type === "term" && vocab[desc.words].includes(arg) && !atom.mentions?.some(m => m.field === key)))) return;
    if (desc.type === "term" && desc.implicit && arg === "") {
      if (desc.implicit !== "前项对象") return;
      return { role: name, kind: "结果", value: desc.implicit, field };
    }
    if (typeof arg !== "string") return { ...reference(name, arg.ref, index), field };
    if (desc.type === "number") return { role: name, kind: arg ? "数值" : "待填", value: arg, field, unit: desc.unit };
    if (desc.type === "choice") return { ...wordElement(name, arg), field };
    return { ...(marked(name, atom, key, arg, entities, index) ?? raw(name, arg, desc.words)), field };
  }, role);
  if (atom.op === "linkedStatus") {
    const anchor = index.get(clause.time.ref)?.c;
    const source = reference("跟随时序来源", clause.time.ref, index, "条款");
    if (anchor?.kind === "status") {
      const { op, status } = anchor.values;
      source.parts = [wordElement("状态变化", op),
        marked("状态", anchor, "status", status, entities, index) ?? raw("状态", status, "statuses")];
    }
    root.parts!.push({ ...source, field: "timeRef" });
  }
  return root;
}

function resolveExpression(key: string, title: string, expr: Expression, clause: Clause, index: Index, entities: readonly Entity[]): Element {
  const actions = fieldType(key) === "动作";
  const atoms = expr.items.map((item, i) => resolveAtom(item, clause, index, entities, key + "-" + i));
  for (const [i, atom] of atoms.entries()) {
    for (const part of elements([atom])) {
      if (part.kind === "结果" && !part.ref && part.value === "前项对象") {
        if (hasPreviousTarget(expr, i)) part.fromStep = i;
        else part.kind = "待填";
      }
    }
  }
  if (atoms.length === 1) return { ...atoms[0], role: title, field: key };
  const parts: Element[] = [];
  for (const [i, atom] of atoms.entries()) {
    if (i && actions && expr.join) parts.push({
      ...wordElement("与上项", expr.links?.[i - 1] ?? expr.join),
      field: key + (atoms.length > 2 ? "-join-" + i : "-join"),
    });
    parts.push({ ...atom, role: "第 " + (i + 1) + " 项", field: i ? key + "-" + i : key });
  }
  if (expr.join && !actions) parts.unshift({ ...wordElement("组合方式", expr.join), field: key + "-join" });
  // 连用、列举或逗号只说明句面连接，不能因此推导出结算先后。
  return { role: title, kind: "操作", value: actions ? "表述" : "集合", parts };
}

export function clauseStructure(c: Clause, index: Index, entities: readonly Entity[] = []) {
  const expressions = new Map(activeExpressions(c));
  const fields = templates[c.kind].fields;
  function parameter(key: string, title: string) {
    const expr = expressions.get(key);
    return expr && resolveExpression(key, title, expr, c, index, entities);
  }
  const timing = timed(c.kind) ? bind(timingPlan, key => {
    const t = c.time;
    if (key === "mode") return { ...wordElement("时序关系", t.mode), field: "timing" };
    if (key === "at") {
      if (t.mode !== "指定时点") return;
      return parameter(key, "触发时点") ?? { ...(marked("触发时点", c, key, t.at, entities, index) ?? raw("触发时点", t.at, "times")), field: key };
    }
    if (t.mode === "指定时点") return;
    if (key === "ref") return { ...reference("时序来源", t.ref, index, "条款"), field: "timeRef" };
    if (key === "seconds" && t.mode === "延迟") return { role: "延迟", kind: "数值", value: t.seconds, unit: "秒", field: key };
    if (key === "qualifier") return parameter(key, "事件限定") ??
      (t.qualifier ? { ...(marked("事件限定", c, key, t.qualifier, entities, index) ?? raw("事件限定", t.qualifier, "qualifiers")), field: key } : undefined);
  }, "时序") : undefined;
  const content = bind(clausePlans[c.kind], key => {
    const f = fields.find(item => item.key === key)!;
    if (f.visible && !f.visible(c.values)) return;
    const expression = parameter(key, f.label);
    if (expression) return expression;
    const v = c.values[key];
    if (!v && f.optional) return;
    const field = key;
    if (key === "ref") return { ...reference(f.label, v, index, "条款"), field };
    if (f.options) return { ...wordElement(f.label, v), field };
    if (key === "counts") {
      const counts = roundCounts(v);
      if (!validCounts(counts)) return { role: f.label, kind: v ? "原文" : "待填", value: v, field };
      return { role: f.label, kind: "操作", value: "逐项", field, parts: counts.map((value, i) =>
        ({ role: counts.length === 1 ? "次数" : "第 " + (i + 1) + " 轮", kind: "数值", value, unit: "次" })) };
    }
    if (f.unit) return { role: f.label, kind: "数值", value: v, unit: f.unit, field };
    return { ...(marked(f.label, c, key, v, entities, index) ?? raw(f.label, v, vocabularyFor(c, key))), field };
  }, templates[c.kind].title);
  return [timing, content].filter((element): element is Element => !!element);
}

export function scopeStructure(item: ScopeRule, entities: readonly Entity[] = [], nested = false): Element {
  const spec = (nested ? operations : scopePatterns)[item.op];
  return bind((nested ? operationPlans : scopePlans)[item.op], key => {
    const desc = spec.fields[key], v = item.args[key] ?? desc.initial, role = desc.label;
    if (!activeParameter(item, desc)) return;
    const child = item.inputs?.[key];
    if (child) return { ...scopeStructure(child, entities, true), role };
    if (v === "未指定") return;
    if (typeof v !== "string") return { role, kind: "实体", entity: v.entity, short: v.short, value: entities.find(e => e.id === v.entity)?.name ?? v.entity };
    if (desc.type === "number") return { role, kind: v ? "数值" : "待填", value: v, unit: desc.unit };
    return desc.type === "choice" ? wordElement(role, v) : raw(role, v, desc.words);
  }, spec.name);
}

export function* elements(tree: Element[]): Generator<Element> {
  for (const item of tree) {
    yield item;
    if (item.parts) yield* elements(item.parts);
  }
}

export function projectStructure(p: Project) {
  const index = indexProject(p);
  const scopes = (item: { scope?: string; scopeRules?: ScopeRule[] }) => ({
    originalScope: item.scope || undefined,
    scope: item.scopeRules?.map(rule => scopeStructure(rule, p.entities)),
  });
  return {
    format: "mmw.mechanics.structure", version: p.version, name: p.name, duty: p.duty, entities: p.entities,
    phases: p.phases.map(phase => ({
      id: phase.id, title: phase.title, ...scopes(phase),
      mechanics: phase.mechanics.map(m => ({
        id: m.id, title: m.title, ...scopes(m), cases: m.cases,
        clauses: m.clauses.map(c => ({ id: c.id, name: c.name, output: c.output, steps: clauseStructure(c, index, p.entities) })),
      })),
    })),
  };
}
