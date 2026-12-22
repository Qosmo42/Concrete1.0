import { actionLinks, inputAt, type Atom, type Clause, type Expression } from "./model";
import { inputsFor, operations, optionsFor, type NumberKind } from "./operations";
import { activeParameter, activeExpressions, argumentFor, fieldName, joinsFor, makeAtom, setExpression, setInput, setLink, wordAtom } from "./parameters";
import type { RuleSet } from "./rules";
import { templates } from "./templates";
import { vocab, vocabularyFor } from "./vocabulary";
import { groupFields } from "./ruleGroups";
import { wordChoices } from "./wordCombinations";

export type Adjustment = {
  id: string; title: string; label: string; value: string;
  editor: { type: "number"; unit: string; rule: NumberKind } | { type: "choice"; options: readonly string[]; implicit?: string; labels?: Readonly<Record<string, string>> } | { type: "rounds" };
  write: (target: Clause, value: string, initial?: Clause) => void;
  expanded?: (draft: Clause) => boolean;
  restore?: (draft: Clause) => void;
};

// 仅完整条款可以切换会改变其他栏位的选项，单栏沿用不应修改相邻字段。
function updateField(field: string, whole: boolean): Adjustment["write"] {
  return (c, value, initial) => {
    c.values[field] = value;
    if (!whole || field !== "visibility" || c.values.limit) return;
    if (value === "限制可见距离" && !c.parameters?.limit) {
      setExpression(c, "limit", { items: [makeAtom("viewing", { distance: "" })] });
    } else if (value !== "限制可见距离" && initial && !initial.parameters?.limit && c.parameters?.limit?.items[0].op === "viewing") {
      setExpression(c, "limit");
    }
  };
}

export function adjustments(rules: Pick<RuleSet, "clauses" | "field">, withWords = false) {
  return rules.clauses.map((clause, i) => {
    const only = !i ? rules.field : undefined;
    const group = only && groupFields(clause, only);
    const title = clause.name || templates[clause.kind].title;
    const items: Adjustment[] = [];
    const offer = (key: string, label: string, value: string, editor: Adjustment["editor"], write: Adjustment["write"],
      word?: Pick<Adjustment, "expanded" | "restore">) =>
      items.push({ id: "tune-" + i + "-" + key, title, label, value, editor, write, ...word });
    if (clause.time.mode === "延迟" && (!only || only === "timing")) {
      offer("seconds", "延迟秒数", clause.time.seconds, { type: "number", unit: "秒", rule: "positive" },
        (c, v) => { c.time.seconds = v; });
    }
    if (withWords && (!only || only === "at" || only === "timing") &&
      clause.time.mode === "指定时点" && !clause.parameters?.at &&
      !clause.mentions?.some(m => m.field === "at") && vocab.times.includes(clause.time.at)) {
      offer("at", "触发时点", clause.time.at, { type: "choice", options: vocab.times }, (c, v) => { c.time.at = v; });
    }
    if (withWords && (!only || only === "qualifier" || only === "timing") && clause.time.mode !== "指定时点" &&
      !clause.parameters?.qualifier && !clause.mentions?.some(m => m.field === "qualifier") && vocab.qualifiers.includes(clause.time.qualifier)) {
      offer("qualifier", "事件限定", clause.time.qualifier, { type: "choice", options: vocab.qualifiers },
        (c, v) => { c.time.qualifier = v; });
    }
    for (const f of templates[clause.kind].fields) {
      if (only && f.key !== only && !(group && group.includes(f))) continue;
      if ((f.visible && !f.visible(clause.values)) || clause.kind === "text") continue;
      const value = clause.values[f.key];
      const whole = withWords && !rules.field;
      const set = updateField(f.key, whole);
      const groupWords = vocabularyFor(clause, f.key);
      if (withWords && groupWords && f.key !== "alias" && !clause.parameters?.[f.key] && !clause.bindings.some(b => b.field === f.key) &&
          !clause.mentions?.some(m => m.field === f.key) && (vocab[groupWords].includes(value) || (whole && f.key === "direction" && !value))) {
        const allowed = optionsFor(clause, f.key);
        offer(f.key, f.label, value, { type: "choice", options: wordChoices(vocab[groupWords], allowed, value) }, (c, v, initial) => {
          const item = wordAtom(v, allowed);
          if (item) {
            if ("format" in rules) c.values[f.key] = f.options?.[0] ?? "";
            setExpression(c, f.key, { items: [item] });
          } else set(c, v, initial);
        }, {
          expanded: c => !!c.parameters?.[f.key],
          restore: c => { setExpression(c, f.key); c.values[f.key] = value; },
        });
      }
      if (f.unit) {
        const rule = f.key === "threshold" ? "natural" : f.key === "angle" ? "angle" : "positive";
        offer(f.key, f.label, value, { type: "number", unit: f.unit, rule }, set);
      }
      if (f.key === "counts") offer(f.key, f.label, value, { type: "rounds" }, set);
      if (f.options && (f.key !== "shape" || whole)) offer(f.key, f.label, value, { type: "choice", options: f.options }, set);
    }
    for (const [field, expr] of activeExpressions(clause)) {
      const name = fieldName(clause, field)!;
      if (expr.items.length > 2 && expr.join && joinsFor(field).includes("同时")) {
        for (let j = 1; j < expr.items.length; j++) {
          offer(field + "-join-" + j, name + " " + (j + 1) + " · 与上项", expr.links?.[j - 1] ?? expr.join,
            { type: "choice", options: actionLinks }, (c, v) => setLink(c.parameters![field], j, v as typeof actionLinks[number]));
        }
      } else if (expr.join) {
        offer(field + "-join", name + " · 组合方式", expr.join, { type: "choice", options: joinsFor(field) },
          (c, v) => { c.parameters![field].join = v as Expression["join"]; });
      }
      function append(atom: Atom, j: number, prefix: string, path: string[]) {
        for (const [arg, spec] of Object.entries(operations[atom.op].fields)) {
          if (!activeParameter(atom, spec)) continue;
          const id = [field, j, ...path, arg].join("-");
          const label = prefix + " · " + spec.label;
          const input = atom.inputs?.[arg];
          if (input) {
            append(input, j, label, [...path, arg]);
            continue;
          }
          const at = (c: Clause) => inputAt(c.parameters![field].items[j], path);
          const write = (c: Clause, v: string) => {
            if (spec.optional && v === spec.initial) delete at(c).args[arg];
            else at(c).args[arg] = v;
          };
          if (spec.type === "term") {
            const word = argumentFor(atom, arg, spec);
            if (withWords && typeof word === "string" && !spec.binding && !atom.mentions?.some(m => m.field === arg) && (vocab[spec.words].includes(word) || (spec.implicit && !word))) {
              const allowed = inputsFor(spec);
              offer(id, label, word, { type: "choice", implicit: spec.implicit, options: wordChoices(spec.implicit ? ["", ...vocab[spec.words]] : vocab[spec.words], allowed, word, spec.baseOnly) }, (c, v) => {
                const child = wordAtom(v, allowed);
                if (child) setInput(at(c), arg, child); else write(c, v);
              }, {
                expanded: c => !!at(c).inputs?.[arg],
                restore: c => { setInput(at(c), arg); write(c, word); },
              });
            }
            continue;
          }
          offer(id, label, String(argumentFor(atom, arg, spec)), spec, write);
        }
      }
      expr.items.forEach((atom, j) => append(atom, j, name + (expr.items.length > 1 ? " " + (j + 1) : ""), []));
    }
    return { i, title, items };
  }).filter(row => row.items.length);
}
