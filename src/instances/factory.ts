import { actionLinks, indexProject, newProject, type Atom, type Clause, type CountCase, type Entity, type EntityKind,
  type Expression, type Kind, type Project, type ScopeRule } from "../domain/model";
import { expandCommonWords } from "../domain/ruleTerms";
import { makeAtom, renderExpression, setExpression, setInput } from "../domain/parameters";
import { newScopeRule } from "../domain/scopes";
import { newClause } from "../domain/templates";

type Slot = Pick<Entity, "name" | "kind">;
const slot = (kind: EntityKind) => (name: string): Slot => ({ kind, name });
export const role = slot("角色");
export const skill = slot("技能");
export const state = slot("状态");
export const object = slot("对象");
export const scene = slot("地点");
export const signal = slot("信号");

type Link = typeof actionLinks[number];
type Ref = { ref: string };
type Part = { op: string; args: Record<string, string | Slot | Ref | Part> };
type Formula = Part | { parts: Part[]; links: Link[] };
type When = string | Part | { source: number; mode: Clause["time"]["mode"]; qualifier?: string | Part; seconds?: string };
type Entry = {
  kind: Kind; name: string; when: When; fields: Record<string, string | Slot | Formula | Ref>; output?: Clause["output"];
};

const idOf = (index: number) => "c" + index;
export const ref = (index: number): Ref => ({ ref: idOf(index) });
export const on = (source: number, mode: Clause["time"]["mode"] = "同时", qualifier?: string | Part, seconds?: string) =>
  ({ source, mode, qualifier, seconds });
export const use = (op: string, args: Part["args"] = {}): Part => ({ op, args });
export const subject = (which: string, actor: string) => use("subject", { which, actor });
export const inRange = use("inArea", { area: "范围", side: "内", pool: "玩家", format: "直接连用" });
export const combine = (first: Part, link: Link, second: Part, ...more: [Link, Part][]): Formula => ({
  parts: [first, second, ...more.map(pair => pair[1])], links: [link, ...more.map(pair => pair[0])],
});
export const row = (kind: Kind, name: string, when: When, fields: Entry["fields"], output?: Clause["output"]): Entry =>
  ({ kind, name, when, fields, output });
export const scope = (op: string, args: Record<string, string | Slot>) => ({ op, args });

type Spec = {
  id: string; title: string; summary: string; family: "选人与分摊" | "状态与控制" | "位置与场地" | "记录与回放" | "时序与变化" | "触发与计算";
  rows: Entry[]; scopes?: ReturnType<typeof scope>[]; pending?: number[];
  cases?: { source: number; input: number; yes: number[] }[];
};

export type Instance = Pick<Spec, "id" | "title" | "family" | "summary"> & { project: Project };

// 实例只在装配时使用顺序号。进入工程前已改为独立标识，后续重排不影响引用。
export function instance(spec: Spec): Instance {
  const { id, title, family, summary } = spec;
  const entities: Entity[] = [];
  function entity(slot: Slot) {
    const existing = entities.find(e => e.name === slot.name && e.kind === slot.kind);
    if (existing) return existing.id;
    const value = { ...slot, id: "e" + (entities.length + 1) };
    entities.push(value);
    return value.id;
  }
  function part({ op, args }: Part): Atom {
    const item = makeAtom(op);
    for (const [k, arg] of Object.entries(args)) {
      if (typeof arg === "string" || "ref" in arg) item.args[k] = arg;
      else if ("op" in arg) setInput(item, k, part(arg));
      else {
        item.args[k] = arg.name;
        (item.mentions ??= []).push({ field: k, entity: entity(arg), start: 0 });
      }
    }
    return item;
  }
  function expression(formula: Formula): Expression {
    if ("op" in formula) return { items: [part(formula)] };
    const { parts, links } = formula;
    const mixed = links.some(item => item !== links[0]);
    return { items: parts.map(part), join: links[0], ...(mixed ? { links } : {}) };
  }
  function build({ kind, name, when, fields, output }: Entry, index: number) {
    const c = newClause(kind, name, idOf(index + 1));
    if (output) c.output = output;
    if (typeof when === "string") c.time.at = when;
    else if ("source" in when) {
      c.time.mode = when.mode;
      c.time.ref = idOf(when.source);
      c.time.seconds = when.seconds ?? "";
      if (typeof when.qualifier === "string") c.time.qualifier = when.qualifier;
      else if (when.qualifier) setExpression(c, "qualifier", expression(when.qualifier));
    } else setExpression(c, "at", expression(when));
    for (const [k, value] of Object.entries(fields)) {
      if (typeof value === "string") c.values[k] = value;
      else if ("ref" in value) c.values[k] = value.ref;
      else if ("kind" in value) {
        c.values[k] = value.name;
        (c.mentions ??= []).push({ field: k, entity: entity(value), start: 0 });
      } else setExpression(c, k, expression(value));
    }
    if (spec.pending?.includes(index + 1)) c.gap = "此处需按本副本资料核对。";
    expandCommonWords(c);
    return c;
  }
  function buildScope({ op, args }: ReturnType<typeof scope>): ScopeRule {
    const result = newScopeRule(op);
    for (const [k, value] of Object.entries(args)) result.args[k] = typeof value === "string" ? value : { entity: entity(value) };
    return result;
  }
  const project = newProject();
  project.duty = id;
  project.name = title;
  project.short = family;
  project.entities = entities;
  const phase = project.phases[0];
  phase.id = "p1";
  const m = phase.mechanics[0];
  m.id = id;
  m.title = title;
  m.clauses = spec.rows.map(build);
  if (spec.scopes) m.scopeRules = spec.scopes.map(buildScope);
  const index = indexProject(project);
  for (const test of spec.cases ?? []) {
    const source = idOf(test.source);
    const rules = m.clauses.filter(c => c.kind === "count" && c.values.ref === source);
    const first = rules[0];
    const range = first.parameters?.scope;
    const expected = rules.map((c): CountCase["expected"][number] =>
      ({ clause: c.id, result: test.yes.some(i => idOf(i) === c.id) ? "成立" : "不成立" }));
    m.cases.push({ input: test.input, source, expected, scope: range ? renderExpression(range, first, index) : first.values.scope });
  }
  return { id, title, family, summary, project };
}
