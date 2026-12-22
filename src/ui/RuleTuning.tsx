import { useMemo } from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { relations } from "../domain/relations";
import { isCombinedWord } from "../domain/wordCombinations";
import { focusAfterUpdate } from "./common";
import { WordParts } from "./WordParts";
import type { ScopeRule } from "../domain/model";
import { adjustments, type Adjustment } from "../domain/ruleParameters";
import type { RuleSet } from "../domain/rules";
import type { Excerpt } from "../domain/materials";
import { ExcerptButton } from "./ExcerptButton";
import { NumberControl, RoundControl } from "./NumberControl";

export function TuneLink({ i, label }: { i: number; label: string }) {
  return <button className="link tune-link" type="button" aria-label={"调参数 · " + label} onClick={e => {
    const panel = e.currentTarget.closest(".binding-columns")?.querySelector<HTMLDetailsElement>(".rule-tuning");
    const row = panel?.querySelector<HTMLElement>(`[data-step="${i}"]`);
    if (!panel || !row) return;
    panel.open = true;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "start" });
  }}><SlidersHorizontal/>调参数</button>;
}

export function RuleTuning<T extends Pick<RuleSet, "clauses" | "field">>({ rules, initial, change, expanded, current, scopes, quote }: {
  rules: T; initial: T; change: (rules: T) => void; expanded?: boolean; current?: boolean; scopes?: ScopeRule[]; quote?: Excerpt;
}) {
  const rows = useMemo(() => adjustments(rules, true), [rules]);
  const baseline = useMemo(() => adjustments(initial, true), [initial]);
  const original = useMemo(() => new Map(baseline.flatMap(group =>
    group.items.map(item => [item.id, item.value] as const))), [baseline]);
  if (!rows.length) return null;
  const suggestions = relations(rules.clauses, scopes);
  const expandedWords = baseline.flatMap(({ i, items }) => items
    .filter(item => item.expanded?.(rules.clauses[i])).map(item => ({ i, item })));
  const modified = rows.flatMap(r => r.items).filter(item => original.has(item.id) && item.value !== original.get(item.id));
  const changed = modified.length + expandedWords.length;
  function apply(i: number, item: Adjustment, value: string) {
    const updated = structuredClone(rules);
    item.write(updated.clauses[i], value, initial.clauses[i]);
    if (item.expanded?.(updated.clauses[i])) {
      const group = adjustments(updated, true).find(g => g.i === i);
      const first = group?.items.find(control => control.id.startsWith(item.id + "-"));
      if (first) return focusAfterUpdate(first.id, () => change(updated));
    }
    change(updated);
  }
  function reset() {
    const updated = structuredClone(rules);
    for (const row of rows) {
      const base = initial.clauses[row.i], clause = updated.clauses[row.i];
      for (const item of row.items) {
        const value = original.get(item.id);
        if (value !== undefined && value !== item.value) item.write(clause, value, base);
      }
      if (base.kind === "area" && !rules.field) {
        for (const field of ["radius", "angle", "width", "length", "inner", "outer", "direction"]) {
          clause.values[field] = base.values[field];
        }
      }
    }
    for (const { i, item } of expandedWords) item.restore?.(updated.clauses[i]);
    const first = expandedWords[0]?.item ?? modified[0];
    if (first) focusAfterUpdate(first.id, () => change(updated));
    else change(updated);
  }
  return <details className="rule-tuning" open={expanded}>
    <summary>调整参数 · {original.size} 项{!!changed && <span>已改 {changed}</span>}</summary>
    <div className="row"><small>{current ? "修改只应用于本机制。各条款的属性面板还可更换句式和增删动作。" : "只调整这次引用。插入后可在属性里增删动作和条件。"}</small>
      {!!changed && <button className="link" onClick={reset}><RotateCcw/>还原参数</button>}
    </div>
    {rows.map(({ title, i, items }) => <div className="tuning-group" tabIndex={-1} key={i} data-step={i}>
      <b>{i + 1}　{title}</b>
      {suggestions.filter(issue => issue.clause === rules.clauses[i].id).map(({ message, sync, choices }, j) =>
        <div className="relation-note" key={j}><span>{message}</span>
          {sync && <button className="link" onClick={() => {
            const next = structuredClone(rules);
            sync.write(next.clauses[i]);
            change(next);
          }}>{sync.label}</button>}
          {choices?.map(choice => <button key={choice.label} className="link" onClick={() => {
            const next = structuredClone(rules);
            choice.write(next.clauses);
            change(next);
          }}>{choice.label}</button>)}
        </div>)}
      {items.map(item => {
        const { editor, id, label, value } = item;
        const name = title + " · " + label;
        const combinations = editor.type === "choice" && item.expanded ? editor.options.filter(isCombinedWord) : [];
        const set = (v: string) => apply(i, item, v);
        return <div className="tuning-control" key={id}>
          <label htmlFor={id} className={original.has(id) && value !== original.get(id) ? "good" : ""}>{label}</label>
          {editor.type === "choice" ?
            <select id={id} value={value} aria-label={name} onChange={e => set(e.target.value)}>
              {!value && !editor.implicit && <option value="" disabled>请选择{label}</option>}
              {editor.options.filter(v => !combinations.includes(v)).map(v => <option key={v} value={v}>{editor.labels?.[v] ?? (v || editor.implicit)}</option>)}
              {!!combinations.length && <optgroup label="常用组合 · 选后可展开调整">
                {combinations.map(v => <option key={v}>{v}</option>)}
              </optgroup>}
            </select>
            : editor.type === "number" ?
              <NumberControl id={id} label={name} value={value} unit={editor.unit} set={set} rule={editor.rule}/> :
              <><input id={id} aria-label={name} value={value} onChange={e => set(e.target.value)}/>
                <RoundControl value={value} set={set}/></>}
          {editor.type === "choice" && !editor.labels && <WordParts label={name} value={value} options={editor.options} set={set}/>}
          {editor.type === "number" && quote && <ExcerptButton draft numeric quote={quote} unit={editor.unit}
            value={value} label={name} apply={set}/>}
        </div>;
      })}
    </div>)}
  </details>;
}
