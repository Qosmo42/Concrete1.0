import type { Clause, CountCase } from "./model";
import { renderExpression } from "./parameters";

// 只同步原本完整且一致的范围。范围自身依赖其他结果时不推测新值，交给判例审校。
function range(c?: Clause) {
  if (!c) return;
  const expr = c.parameters?.scope;
  if (!expr) return c.values.scope;
  if (expr.items.some(item => Object.values(item.args).some(arg => typeof arg !== "string"))) return;
  return renderExpression(expr, c, new Map());
}

export function trackCaseScopes(cases: CountCase[], clauses: Clause[]) {
  if (!cases.length) return () => {};
  const counts = new Map(clauses.filter(c => c.kind === "count").map(c => [c.id, c]));
  const linked = cases.map(test => ({
    test, rows: test.expected.map(e => counts.get(e.clause)),
  })).filter(({ test, rows }) => rows.every(c => range(c) === test.scope));
  return () => {
    for (const { test, rows } of linked) {
      const scope = range(rows[0]);
      if (scope && rows.every(c => range(c) === scope)) test.scope = scope;
    }
  };
}
