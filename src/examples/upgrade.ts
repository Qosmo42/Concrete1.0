import { allAtoms, indexProject, type Expression, type Index, type Project } from "../domain/model";
import { resolved } from "../domain/bindings";
import { argumentProblem, renderExpression, setExpression } from "../domain/parameters";
import { operations } from "../domain/operations";
import { examples } from "./index";

type Proposal = { id: string; field: string; expression: Expression };

// 旧示例中只有仍指向同一命名结果、字面与解析结果均相同的字段才可选用参数。
export function matchingParameters(project: Project, index: Index) {
  const original = examples.find(e => e.project.duty === project.duty)?.project;
  const list: Proposal[] = [];
  if (!original) return list;
  for (const { c: example } of indexProject(original).values()) {
    const c = index.get(example.id)?.c;
    if (!c || c.kind !== example.kind) continue;
    for (const [field, expression] of Object.entries(example.parameters ?? {})) {
      if (c.parameters?.[field] || (field === "at" && c.time.mode !== "指定时点")) continue;
      const written = field === "at" ? c.time.at : c.values[field];
      const prior = field === "at" ? example.time.at : example.values[field];
      if (written !== prior || renderExpression(expression, c, index) !== written) continue;
      if (field !== "at" && resolved(c, index)[field] !== written) continue;
      const links = c.bindings.filter(b => b.field === field);
      const refs = new Set<string>();
      const valid = [...allAtoms(expression.items)].every(({ op, args }) => Object.entries(args).every(([key, value]) => {
        if (typeof value !== "string") refs.add(value.ref);
        return !argumentProblem(operations[op].fields[key], value, index);
      }));
      if (!valid || refs.size !== links.length ||
        links.some(b => !refs.has(b.source) || b.token !== index.get(b.source)?.c.values.alias)) continue;
      list.push({ id: c.id, field, expression });
    }
  }
  return list;
}

export function applyMatching(project: Project, list: Proposal[]) {
  const index = indexProject(project);
  for (const { id, field, expression } of list) setExpression(index.get(id)!.c, field, structuredClone(expression));
}
