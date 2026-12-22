import { changeValue } from "../bindings";
import { setSingleEntity } from "../entities";
import { indexProject, type Clause, type Project } from "../model";
import { inputsFor, operations, optionsFor, type Parameter } from "../operations";
import {
  activeExpressions, activeParameter, argumentFor, atomFor, composeInput, fieldName,
  joinsFor, setExpression, setInput, wordAtom,
} from "../parameters";
import { combinationFor } from "../wordCombinations";
import { compatibleSlots, fitsWord, type InventoryEntry } from "./inventory";

export type Target = {
  key: string; label: string; control: string; filled: boolean;
  inner?: { index: number; path: string[]; field: string };
};

function supports(f: Parameter, row: InventoryEntry) {
  if (row.kind === "条款操作") return inputsFor(f).includes(row.id);
  if (f.type === "choice") return f.options.includes(row.name);
  return f.type === "term" && !f.binding && fitsWord(f.words, row.name, inputsFor(f), f.baseOnly);
}

// 替换顶层短语和只改短语内一个参数分别列出。路径按参数名定位，不按同名文字查找。
export function targets(c: Clause, row: InventoryEntry): Target[] {
  if (row.kind === "句型" || row.kind === "总句操作") return [];
  const list: Target[] = compatibleSlots(c, row).map(({ key, label }) => ({
    key, label, control: key,
    filled: !!(c.parameters?.[key] || (key === "at" || key === "qualifier" ? c.time[key] : c.values[key])),
  }));
  for (const [key, expr] of activeExpressions(c)) {
    function visit(index: number, path: string[], title: string) {
      const atom = path.reduce((a, k) => a.inputs![k], expr.items[index]);
      for (const [field, spec] of Object.entries(operations[atom.op].fields)) {
        if (!activeParameter(atom, spec)) continue;
        const label = title + " · " + spec.label;
        if (supports(spec, row)) {
          const nested = row.kind === "条款操作" || combinationFor(row.name, inputsFor(spec));
          const control = [key, index, ...path, field].join("-") + (nested ? "-input" : "");
          const value = argumentFor(atom, field, spec);
          list.push({ key, label, control, inner: { index, path, field },
            filled: !!atom.inputs?.[field] || (!!value && value !== "未指定") });
        }
        if (atom.inputs?.[field]) visit(index, [...path, field], label);
      }
    }
    expr.items.forEach((_, i) => visit(i, [], fieldName(c, key) + (expr.items.length > 1 ? "第 " + (i + 1) + " 项" : "")));
  }
  return list;
}

export function applyEntry(p: Project, c: Clause, row: InventoryEntry, target: Target, append = false) {
  const slot = targets(c, row).find(t => t.control === target.control);
  const allowed = joinsFor(target.key);
  if (!slot || slot.key !== target.key || (append && (slot.inner || !c.parameters?.[slot.key] || !allowed.length))) {
    throw Error("「" + row.name + "」当前不能用于「" + target.label + "」。");
  }
  const { key, inner } = slot, expr = c.parameters?.[key];
  if (inner) {
    const atom = inner.path.reduce((a, k) => a.inputs![k], expr!.items[inner.index]);
    const field = inner.field;
    if (row.kind === "条款操作") return composeInput(atom, field, row.id, indexProject(p), p.entities);
    const input = wordAtom(row.name, inputsFor(operations[atom.op].fields[field]));
    setInput(atom, field, input);
    if (!input) atom.args[field] = row.name;
    return;
  }
  const item = row.kind === "词条" ? wordAtom(row.name, optionsFor(c, key)) :
    atomFor(c, row.id, indexProject(p), !append && expr?.items.length === 1 ? expr.items[0] : undefined);
  if (!item) {
    if (key === "at" || key === "qualifier") {
      setExpression(c, key);
      c.time[key] = row.name;
    } else changeValue(p, c, key, row.name);
    setSingleEntity(c, key);
    return;
  }
  if (!append || !expr) return setExpression(c, key, { items: [item] });
  expr.items.push(item);
  expr.join ??= allowed[0];
  expr.links?.push(expr.links.at(-1)!);
}
