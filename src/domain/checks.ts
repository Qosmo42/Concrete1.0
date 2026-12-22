import { positive, resolveCount, roundCounts, validCounts } from "./calculations";
import { projectSchema, indexProject, type Clause, type Index, type Focus, type Project } from "./model";
import { templates, timed } from "./templates";
import { renderClause } from "./render";
import { assertExpressions, expressionRefs, parameterIssues, selectedTime } from "./parameters";
import { activeBindings, linkable, resolved } from "./bindings";
import { assertMaterial } from "./materials";
import { assertDirectory, assertMentions } from "./entities";
import { assertScopes, scopeProblems } from "./scopes";
import { relations } from "./relations";
import { compareCase } from "./cases";

export type Issue = { level: "阻塞" | "待核" | "提示"; focus: Partial<Focus>; message: string; field?: string };
export { fileLimit } from "./model";

export function parseProject(value: unknown): Project {
  if (value && typeof value === "object" && "schema_version" in value) {
    throw Error("这是站点攻略包，缺少条款参数。请打开 .mmw.json 机制工程。");
  }
  if (value && typeof value === "object" && "format" in value && value.format === "mmw.rules") {
    throw Error("这是独立规则，在「跨副本复用 → 打开来源文件」中使用。");
  }
  const result = projectSchema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw Error(`工程结构或版本不匹配（${first.path.join(".") || "根对象"}）。需要 mmw.mechanics 0.2 格式。`);
  }
  const project = result.data;
  assertDirectory(project.entities ?? []);
  const directory = new Map(project.entities?.map(e => [e.id, e]));
  const materials = project.materials ?? [];
  materials.forEach(assertMaterial);
  if (new Set(materials.map(m => m.title.trim())).size !== materials.length) throw Error("对照资料名称重复。");
  if (new Set(materials.map(m => m.id)).size !== materials.length) throw Error("对照资料标识重复。");
  const ids = new Set<string>();
  function register(id: string) {
    if (ids.has(id)) throw Error(`工程内标识重复（${id}），无法确定引用。`);
    ids.add(id);
  }
  for (const p of project.phases) {
    register(p.id);
    assertScopes(p, directory);
    for (const m of p.mechanics) {
      register(m.id);
      assertScopes(m, directory);
      for (const c of m.clauses) {
        register(c.id);
        assertExpressions(c);
        const fields = templates[c.kind].fields;
        const keys = new Set(fields.map(f => f.key));
        const links = new Set<string>();
        for (const b of c.bindings) {
          const token = JSON.stringify([b.field, b.token]);
          if (!linkable(c, b.field) || links.has(token)) throw Error("工程包含重复或不支持的字段引用。");
          links.add(token);
        }
        if (Object.keys(c.values).some(k => !keys.has(k)) ||
          fields.some(f => !Object.hasOwn(c.values, f.key) || (f.options && !f.options.includes(c.values[f.key])))) {
          throw Error(`「${m.title} / ${c.name}」的模板字段缺失或不受支持。`);
        }
        assertMentions(c, directory);
      }
    }
  }
  return project;
}

export function dependencies(c: Clause) {
  const refs: string[] = [];
  if (timed(c.kind) && c.time.mode !== "指定时点") refs.push(c.time.ref);
  if ("ref" in c.values) refs.push(c.values.ref);
  return [...new Set([...refs, ...activeBindings(c).map(b => b.source), ...expressionRefs(c)])];
}

// 沿用时保留指向原结果的引用。不能让当前条款引用自己，或经其他读者再绕回自身。
export function dependents(id: string, index: Index) {
  const reverse = new Map<string, string[]>();
  for (const { c } of index.values()) {
    for (const source of dependencies(c)) {
      const list = reverse.get(source) ?? [];
      list.push(c.id);
      reverse.set(source, list);
    }
  }
  const blocked = new Set([id]);
  for (const source of blocked) for (const next of reverse.get(source) ?? []) blocked.add(next);
  return blocked;
}

// 仅追踪实际引用的边。编号与数组位置不产生先后关系。
function cycles(index: Index) {
  const seen = new Set<string>(), active = new Set<string>(), bad = new Set<string>();
  for (const id of index.keys()) {
    if (seen.has(id)) continue;
    const path: string[] = [];
    const todo = [{ id, leave: false }];
    while (todo.length) {
      const step = todo.pop()!;
      if (step.leave) {
        active.delete(step.id);
        path.pop();
      } else if (active.has(step.id)) {
        for (const key of path.slice(path.indexOf(step.id))) bad.add(key);
      } else if (!seen.has(step.id) && index.has(step.id)) {
        seen.add(step.id);
        active.add(step.id);
        path.push(step.id);
        todo.push({ id: step.id, leave: true });
        for (const next of dependencies(index.get(step.id)!.c)) todo.push({ id: next, leave: false });
      }
    }
  }
  return bad;
}

const missing = (s: string) => !/[^\p{White_Space}\p{Default_Ignorable_Code_Point}]/u.test(s);
export function check(project: Project, index = indexProject(project)): Issue[] {
  const issues: Issue[] = [];
  const bad = cycles(index);
  let focus: Partial<Focus> = {};
  const add = (message: string, field?: string, level: Issue["level"] = "阻塞") =>
    issues.push({ message, field, level, focus });
  if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(project.duty)) add("副本 ID 使用小写字母、数字或分段下划线。", "duty");
  if (missing(project.name)) add("填写副本全名。", "name");
  if (missing(project.short)) add("填写副本简称。", "short");
  if (project.manuscript && project.phases.some(p => p.mechanics.some(m => m.clauses.some(c => c.kind === "text")))) {
    add("工程仍含原稿条款，原编号与手写引用不会自动转换。请对照导入时的原稿复核。", undefined, "待核");
  }
  for (const p of project.phases) {
    focus = { phase: p.id };
    for (const problem of scopeProblems(p.scopeRules)) add(problem, "scope");
    if (missing(p.title)) add("填写阶段名。", "title");
    if (!p.mechanics.length) add("阶段内至少需要一个机制。");
    for (const m of p.mechanics) {
      focus = { phase: p.id, mechanic: m.id };
      for (const problem of scopeProblems(m.scopeRules)) add(problem, "scope");
      if (missing(m.title)) add("填写机制名。", "title");
      if (!m.clauses.length) add("机制内至少需要一条效果。");
      for (const test of m.cases) {
        const failures = compareCase(m, test, index);
        const who = typeof test.input === "number" ? test.input + " 人" : test.input;
        if (failures.length) add("人数判例（" + who + "）" + failures.join("，"), "cases", "待核");
      }
      for (const issue of relations(m.clauses, m.scopeRules)) {
        focus = { phase: p.id, mechanic: m.id, clause: issue.clause };
        add(issue.message, issue.field, "待核");
      }
      const aliases = new Set<string>();
      for (const c of m.clauses) {
        focus = { phase: p.id, mechanic: m.id, clause: c.id };
        const { time, kind } = c;
        const v = resolved(c, index);
        const detail = selectedTime(c, index);
        for (const problem of parameterIssues(c, index)) add(problem.message, problem.field);
        if (missing(c.name)) add("填写条款标题。", "name");
        if (timed(kind)) {
          if (time.mode === "指定时点" && missing(detail)) add("填写触发时点或指定关联条款。", "at");
          if (time.mode !== "指定时点" && !index.has(time.ref)) add("时序引用已失效，请重选条款。", "timeRef");
          if (time.mode === "延迟" && !positive(time.seconds)) add("延迟须为正数。同刻后批请用「结算后」。", "seconds");
        }
        if (bad.has(c.id)) add("条款引用成环，请检查触发、读取与复用关系。", "ref");
        for (const f of templates[kind].fields) {
          if (f.visible && !f.visible(v)) continue;
          const s = v[f.key];
          if (!f.optional && missing(s)) add(`请填写「${f.label}」。`, f.key);
          else if (f.key === "ref" && !index.has(s)) add("引用条款已失效，请重新选择。", "ref");
          else if (f.unit && f.key !== "threshold" && !positive(s)) add(`「${f.label}」需要正数。`, f.key);
        }
        for (const link of activeBindings(c)) {
          if (!index.get(link.source)?.c.values.alias?.trim() || !c.values[link.field]?.includes("「" + link.token + "」")) {
            add("命名结果引用失效，请恢复来源或解除绑定。", link.field);
          } else if (index.get(link.source)?.c.values.alias !== link.token) {
            add("引用更名与原有内容冲突，请解除绑定后重新指定。", link.field);
          }
        }
        if (v.alias?.trim()) {
          if (/[「」\r\n]/.test(v.alias)) add("结果命名不包含引号「」或换行。", "alias");
          if (aliases.has(v.alias.trim())) add(`同一机制内「${v.alias}」重名，请补充范围。`, "alias");
          aliases.add(v.alias.trim());
        }
        if (kind === "count") {
          const source = index.get(v.ref)?.c;
          if (source && !isList(source)) add("人数判定需要引用已命名的名单。", "ref");
          if (resolveCount(v.compare, v.threshold, 0) === "未知" && v.threshold) add("人数必须为非负整数。", "threshold");
        }
        if (kind === "repeat" && v.counts && !validCounts(roundCounts(v.counts))) {
          add("判定次数应为正整数，多轮用逗号分隔。", "counts");
        }
        if (kind === "area" && v.shape === "环形" && +v.inner >= +v.outer) add("外半径须大于内半径。", "outer");
        if (kind === "area" && v.shape === "扇形" && +v.angle > 360) add("扇形开角不能超过 360°。", "angle");
        if (kind === "vision" && v.visibility === "限制可见距离" && missing(v.limit)) add("请写出可见距离或其取值依据。", "limit");
        if (c.gap.trim() || c.impact.trim()) add(c.gap.trim() || "请补充证据缺口。", "gap", "待核");
        if (missing(c.evidence) && missing(m.source) && missing(project.source)) add("本条尚无依据，建议补充来源。", "evidence", "提示");
        const body = renderClause(c, index);
        if (/[〈〔][^〉〕]+[〉〕]|待核|待填/.test(body)) add("正文含未决内容，请确认后将缺口移至注记。", "gap", "待核");
        if (/顺便|同理|吃到|中招|接着|处理成功/.test(body)) add("动词可能有歧义，建议展开为明确的时序或结果。", undefined, "提示");
        if (Object.entries(c.values).filter(([field]) => !c.parameters?.[field]).map(([, s]) => s).concat(detail).some(s => /[①-⑳㉑-㉟㊱-㊿]/.test(s))) {
          add("手写的条款编号不会随重排更新，请核对指代。", undefined, "提示");
        }
      }
    }
  }
  return issues;
}

export function isList(c: Clause) {
  return c.output === "名单" && !!c.values.alias?.trim();
}
