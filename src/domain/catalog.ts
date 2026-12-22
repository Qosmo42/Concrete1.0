import { describePlan, operationPlans } from "./concepts/plans";
import { dependents } from "./checks";
import { allAtoms, type Clause, type Expression, type Index } from "./model";
import { operations, optionsFor, patternCategories } from "./operations";
import {
  activeExpressions, atomFor, fieldName, joinsFor, parameterIssues, renderExpression,
} from "./parameters";

const families: Record<string, string[]> = {
  ...patternCategories,
  伤害: ["damage", "share", "sourceDamage", "eachDamage", "direct", "product", "difference", "setHP", "death"],
  技能: ["cast", "castDamage", "circleAt", "coneAt", "namedAttack", "beginCast", "fullscreen", "cancelCast"],
  状态: ["inflict", "addStatus", "stacks", "clearStatus", "modify", "scale", "permission", "immune"],
  空间: ["push", "warp", "warpFrom", "removeAll", "remove", "appearance"],
  取值: ["gather", "eachRecord", "seriesRecord", "remember"],
  轮次: ["moment", "rounds", "ordinal", "roundRange", "series"],
  事件: ["skillTime", "repeatedSkill", "actorTime", "statusTime", "during"],
  时间偏移: ["offset", "objectOffset"],
};
const categories = new Map(Object.entries(families).flatMap(([name, ids]) => ids.map(id => [id, name] as const)));
export const categoryOf = (id: string) => categories.get(id) ?? "基础句式";

export type Pattern = {
  key: string; title: string; group: string; preview: string; query: string;
  expression: Expression; origin?: string; structure: string;
};

function pattern(c: Clause, index: Index, key: string, expression: Expression, origin?: string): Pattern {
  const names = expression.items.map(item => operations[item.op].name);
  const title = names.join(" · ");
  const preview = renderExpression(expression, c, index);
  const group = origin ? "本工程" : categoryOf(expression.items[0].op);
  const fields = [...allAtoms(expression.items)].flatMap(({ op }) => [operations[op].name,
    ...Object.values(operations[op].fields).flatMap(f => f.type === "choice" ? [f.label, ...f.options] : [f.label])]);
  const structure = expression.items.map(({ op }) =>
    describePlan(operationPlans[op], key => operations[op].fields[key].label)).join(" · ");
  return { key, title, group, preview, origin, expression, structure,
    query: [title, group, preview, origin, structure, ...fields].join(" ").toLowerCase() };
}

export function patternsFor(c: Clause, field: string, index: Index) {
  const allowed = optionsFor(c, field);
  const previous = c.parameters?.[field]?.items;
  const items = allowed.map(op => {
    const atom = atomFor(c, op, index, previous?.length === 1 ? previous[0] : undefined);
    return pattern(c, index, op, { items: [atom] });
  });
  const blocked = dependents(c.id, index);
  const current = index.get(c.id)?.m;
  const rows = [...index.values()].sort((a, b) => Number(b.m === current) - Number(a.m === current));
  for (const row of rows) {
    const source = row.c;
    for (const [from, expression] of activeExpressions(source)) {
      if (source.id === c.id && from === field) continue;
      if (expression.join && !joinsFor(field).includes(expression.join)) continue;
      if (expression.items.some(a => a.op === "readNamed") && source.values.ref !== c.values.ref) continue;
      if (!expression.items.every(({ op }) => allowed.includes(op))) continue;
      if ([...allAtoms(expression.items)].some(({ args }) =>
        Object.values(args).some(v => typeof v === "object" && blocked.has(v.ref)))) continue;
      if (parameterIssues(source, index).some(i => i.field.startsWith(from + "-"))) continue;
      const origin = `${row.path}${row.number} · ${row.m.title} · ${source.name} / ${fieldName(source, from)}`;
      items.push(pattern(c, index, source.id + ":" + from, structuredClone(expression), origin));
    }
  }
  return items;
}

export function matchPatterns(items: Pattern[], group: string, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/u);
  return items.filter(item => (!group || item.group === group) && words.every(word => item.query.includes(word)));
}
