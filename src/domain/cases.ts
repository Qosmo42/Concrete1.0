import type { CountCase, Index, Mechanic } from "./model";
import { resolveCount, type CountInput } from "./calculations";
import { resolved } from "./bindings";

export function groups(m: Mechanic, index: Index) {
  const result = new Map<string, { source: string; scope: string; rules: string[] }>();
  for (const c of m.clauses) {
    if (c.kind !== "count") continue;
    const { ref: source, scope } = resolved(c, index);
    const from = index.get(source)?.c;
    if (!from?.values.alias?.trim() || from.output !== "名单" || !scope.trim()) continue;
    const id = JSON.stringify([source, scope]);
    const group = result.get(id) ?? { source, scope, rules: [] };
    group.rules.push(c.id);
    result.set(id, group);
  }
  return [...result.values()];
}

export function runCase(group: ReturnType<typeof groups>[number], input: CountInput, index: Index) {
  return group.rules.map(clause => {
    const v = resolved(index.get(clause)!.c, index);
    const answer = resolveCount(v.compare, v.threshold, input);
    const result = answer === true ? "成立" : answer === false ? "不成立" : answer;
    const body = answer === "未知" ? "条件未知，保留可能分支。" :
      answer === "未执行" ? "未产生名单，不能继续计数。" :
      answer ? v.yes || "请填写效果" : v.no || "跳过本条";
    return { clause, result, body } as const;
  });
}

export function compareCase(m: Mechanic, test: CountCase, index: Index) {
  const group = groups(m, index).find(g => g.source === test.source && g.scope === test.scope);
  if (!group) return ["名单或发生范围已改变"];
  const current = runCase(group, test.input, index);
  const issues: string[] = [];
  for (const row of test.expected) {
    const now = current.find(x => x.clause === row.clause);
    if (!now) issues.push("原判例中的条款已删除或更换了名单");
    else if (now.result !== row.result) {
      issues.push(`${index.get(row.clause)!.number}预期${row.result}，当前${now.result}`);
    }
  }
  if (current.some(x => !test.expected.some(e => e.clause === x.clause))) issues.push("同一名单新增了判定");
  return issues;
}
