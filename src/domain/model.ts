import { z } from "zod";

export const kinds = [
  "effect", "select", "record", "repeat", "count", "branch", "object", "area",
  "contact", "input", "status", "vision", "read", "reuse", "see", "text",
] as const;
export const modes = ["指定时点", "同时", "结算后", "延迟", "并行"] as const;
export const key = () => crypto.randomUUID();
export const idSchema = z.string().regex(/^[\w-]{1,80}$/);
const id = idSchema;
export const outputs = ["名单", "身份", "位置", "范围", "对象", "数值", "其他"] as const;
function checkedRecord<T extends z.ZodType>(value: T) {
  return z.preprocess((input, ctx) => {
    if (input && typeof input === "object" && Object.hasOwn(input, "__proto__")) {
      ctx.addIssue({ code: "custom", message: "不支持的模板字段" });
    }
    return input;
  }, z.record(z.string(), value));
}

export const entityKinds = ["角色", "技能", "状态", "对象", "地点", "方向", "信号", "数值", "其他"] as const;
export const entitySchema = z.strictObject({ id, kind: z.enum(entityKinds), name: z.string().min(1) });
export type Entity = z.infer<typeof entitySchema>;
export type EntityKind = Entity["kind"];
const short = z.string().min(1).max(64).optional();
const mentionSchema = z.strictObject({ field: z.string().min(1), entity: id, start: z.number().int().nonnegative(), short });
export type Mention = z.infer<typeof mentionSchema>;
export const isShortName = (full: string, text: string) =>
  !!text.trim() && text.length < full.length && (full.endsWith(text) || full.startsWith(text));
const mentions = z.array(mentionSchema).optional();

const baseAtom = z.strictObject({
  mentions,
  op: z.string().min(1),
  args: checkedRecord(z.union([z.string(), z.strictObject({ ref: id })])),
});
// 同一参数只存一种来源。组合由已有操作给出，叶子仍然是原有的值、实体或结果引用。
export type Atom = z.infer<typeof baseAtom> & { inputs?: Record<string, Atom> };
const atomSchema: z.ZodType<Atom> = baseAtom.extend({
  inputs: checkedRecord(z.lazy(() => atomSchema)).optional(),
});

export function* atomPaths(atom: Atom, path: string[] = []): Generator<{ atom: Atom; path: string[] }> {
  yield { atom, path };
  for (const [name, child] of Object.entries(atom.inputs ?? {})) yield* atomPaths(child, [...path, name]);
}

export function* allAtoms(items: Atom[]) {
  for (const root of items) for (const { atom } of atomPaths(root)) yield atom;
}

export function inputAt(root: Atom, path: string[]) {
  return path.reduce((parent, key) => parent.inputs![key], root);
}
export const actionLinks = ["同时", "结算后", "分句", "接续", "并且", "随后", "连用", "并列", "列举", "并"] as const;
const expressionSchema = z.strictObject({
  links: z.array(z.enum(actionLinks)).optional(),
  items: z.array(atomSchema).min(1),
  join: z.enum(["全部满足", "至少满足一项", "恰好满足一项", ...actionLinks]).optional(),
});
export type Expression = z.infer<typeof expressionSchema>;
export type Argument = Atom["args"][string];
export const clauseSchema = z.strictObject({
  mentions,
  id, name: z.string(), kind: z.enum(kinds),
  time: z.strictObject({
    mode: z.enum(modes), at: z.string(), ref: z.string(), seconds: z.string(), qualifier: z.string().default(""),
  }),
  values: checkedRecord(z.string()),
  output: z.enum(outputs),
  bindings: z.array(z.strictObject({ field: z.string(), source: id, token: z.string().min(1) })),
  parameters: checkedRecord(expressionSchema).optional(),
  evidence: z.string(), gap: z.string(), impact: z.string(),
  original: z.string().optional(),
});
export const unavailableCounts = ["未知", "未执行"] as const;
export const countResults = ["成立", "不成立", ...unavailableCounts] as const;
export const caseSchema = z.strictObject({
  source: id, scope: z.string(),
  input: z.union([z.number().int().nonnegative(), z.enum(unavailableCounts)]),
  expected: z.array(z.strictObject({ clause: id, result: z.enum(countResults) })).min(1),
});
export type CountCase = z.infer<typeof caseSchema>;
const scopeBase = z.strictObject({
  op: z.string().min(1), args: checkedRecord(z.union([z.string(), z.strictObject({ entity: id, short })])),
});
export type ScopeRule = z.infer<typeof scopeBase> & { inputs?: Record<string, ScopeRule> };
const scopeRuleSchema: z.ZodType<ScopeRule> = scopeBase.extend({
  inputs: checkedRecord(z.lazy(() => scopeRuleSchema)).optional(),
});
export const scopeRulesSchema = z.array(scopeRuleSchema).min(1).optional();
const mechanicSchema = z.strictObject({
  scopeRules: scopeRulesSchema,
  id, title: z.string(), originalLabel: z.string().optional(), scope: z.string(), source: z.string(),
  lesson: z.string(), question: z.string(), answer: z.string(),
  clauses: z.array(clauseSchema), cases: z.array(caseSchema).default([]),
});
const phaseSchema = z.strictObject({
  scopeRules: scopeRulesSchema,
  id, title: z.string(), originalLabel: z.string().optional(), scope: z.string().optional(), mechanics: z.array(mechanicSchema),
});
export const fileLimit = 4 * 1024 * 1024;
const materialSchema = z.strictObject({ id, title: z.string().min(1), text: z.string().min(1) });
export type Material = z.infer<typeof materialSchema>;

export const projectSchema = z.strictObject({
  format: z.literal("mmw.mechanics"), version: z.literal("0.2"),
  duty: z.string(), name: z.string(), short: z.string(), type: z.enum(["raid", "ultimate", "trial"]),
  source: z.string(), manuscript: z.string().optional(), materials: z.array(materialSchema).optional(),
  entities: z.array(entitySchema).optional(), phases: z.array(phaseSchema).min(1),
});
export type Kind = typeof kinds[number];
export type Clause = z.infer<typeof clauseSchema>;
export type Mechanic = z.infer<typeof mechanicSchema>;
export type Phase = z.infer<typeof phaseSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Focus = { phase: string; mechanic: string; clause: string };

export function newMechanic(title: string, id: string = key()): Mechanic {
  return { id, title, scope: "", source: "", lesson: "", question: "", answer: "", clauses: [], cases: [] };
}

export function newProject(): Project {
  return {
    format: "mmw.mechanics", version: "0.2", duty: "", name: "", short: "", source: "", type: "raid",
    phases: [{ id: key(), title: "第一阶段", mechanics: [newMechanic("新机制")] }],
  };
}

export function locate(project: Project, focus?: Partial<Focus>) {
  const phase = project.phases.find(p => p.id === focus?.phase) ?? project.phases[0];
  const mechanic = phase.mechanics.find(m => m.id === focus?.mechanic) ?? phase.mechanics.at(0);
  const clause = mechanic?.clauses.find(c => c.id === focus?.clause) ?? mechanic?.clauses.at(0);
  return { phase, mechanic, clause };
}

export function focusOf(project: Project, focus?: Partial<Focus>): Focus {
  const { phase, mechanic, clause } = locate(project, focus);
  return { phase: phase.id, mechanic: mechanic?.id ?? "", clause: clause?.id ?? "" };
}

export function numeral(n: number) {
  if (n <= 20) return String.fromCodePoint(0x245f + n);
  if (n <= 35) return String.fromCodePoint(0x3251 + n - 21);
  if (n <= 50) return String.fromCodePoint(0x32b1 + n - 36);
  return `（${n}）`;
}

export const pad = (n: number) => String(n).padStart(2, "0");
export const caption = (item: { title: string; originalLabel?: string }) =>
  item.title + (item.originalLabel ? `（原稿 ${item.originalLabel}）` : "");

export type IndexedClause = {
  c: Clause; m: Mechanic; p: Phase; path: string; number: string; focus: Focus;
};

export function indexProject(project: Project) {
  const index = new Map<string, IndexedClause>();
  project.phases.forEach((p, pi) => p.mechanics.forEach((m, mi) => {
    const path = `P${pi + 1}·${pad(mi + 1)}`;
    m.clauses.forEach((c, ci) => index.set(c.id, {
      c, m, p, path, number: numeral(ci + 1), focus: { phase: p.id, mechanic: m.id, clause: c.id },
    }));
  }));
  return index;
}
export type Index = ReturnType<typeof indexProject>;

export function move<T>(list: T[], at: number, diff: number) {
  const to = at + diff;
  if (at >= 0 && to >= 0 && to < list.length) list.splice(to, 0, ...list.splice(at, 1));
}

export function duplicateMechanic(m: Mechanic) {
  const copy = structuredClone(m);
  copy.id = key();
  copy.title += "（副本）";
  const ids = new Map(copy.clauses.map(c => [c.id, key()]));
  for (const c of copy.clauses) {
    c.id = ids.get(c.id)!;
    c.time.ref = ids.get(c.time.ref) ?? c.time.ref;
    for (const expression of Object.values(c.parameters ?? {})) {
      for (const item of allAtoms(expression.items)) {
        for (const arg of Object.values(item.args)) {
          if (typeof arg !== "string") arg.ref = ids.get(arg.ref) ?? arg.ref;
        }
      }
    }
    for (const link of c.bindings) link.source = ids.get(link.source) ?? link.source;
    if (c.values.ref) c.values.ref = ids.get(c.values.ref) ?? c.values.ref;
  }
  for (const test of copy.cases) {
    test.source = ids.get(test.source) ?? test.source;
    for (const row of test.expected) row.clause = ids.get(row.clause) ?? row.clause;
  }
  return copy;
}
