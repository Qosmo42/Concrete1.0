import { useId } from "react";
import { ChevronUp, ListFilter, X } from "lucide-react";
import { WordParts } from "./WordParts";
import { move, type Entity, type ScopeRule } from "../domain/model";
import { entityTypes } from "../domain/entityTypes";
import { newScopeRule, renderScope, scopePatterns, scopeProblems } from "../domain/scopes";
import { combineScope, scopeInputs, setScopeValue } from "../domain/scopeInputs";
import { operations } from "../domain/operations";
import { combinationFor, wordChoices } from "../domain/wordCombinations";
import { vocab } from "../domain/vocabulary";
import { NumberControl } from "./NumberControl";
import type { Excerpt } from "../domain/materials";
import { ExcerptButton } from "./ExcerptButton";
import { focusAfterUpdate, IconButton } from "./common";
import { explicitCount } from "../domain/headcounts";
import { activeParameter } from "../domain/parameters";

type Props = {
  rows: ScopeRule[]; entities?: Entity[]; change: (rows: ScopeRule[]) => void;
  title?: string; preview?: boolean; quote?: Excerpt; focusRow?: number;
};

function Options() {
  return Object.entries(scopePatterns).map(([id, spec]) => <option key={id} value={id}>{spec.name}</option>);
}

export function ScopeBuilder({ rows, entities = [], change, title = "适用条件", preview = true, quote, focusRow }: Props) {
  const prefix = useId();
  const update = (fn: (copy: ScopeRule[]) => void) => {
    const copy = structuredClone(rows);
    fn(copy);
    change(copy);
  };
  return <div className="scope-builder">
    <div className="row scope-heading">
      <ListFilter/><b>{title}</b><span className="spacer"/>
      <select aria-label={"添加" + title} value="" onChange={e => change([...rows, newScopeRule(e.target.value)])}>
        <option value="" disabled>＋ 组合总句</option>
        <Options/>
      </select>
    </div>
    {rows.map((row, i) => {
      const position = title + " " + (i + 1);
      const issues = scopeProblems([row]);
      return <div className="scope-part" key={i + row.op}>
        <div className="row">
          <select data-focus={i === focusRow || undefined} aria-label={position + " · 类型"} value={row.op}
            onChange={e => update(list => { list[i] = newScopeRule(e.target.value); })}><Options/></select>
          {i > 0 && <IconButton icon={ChevronUp} label={"上移" + position} onClick={() => update(list => move(list, i, -1))}/>}
          <IconButton icon={X} label={"移除" + position} onClick={() => update(list => list.splice(i, 1))}/>
        </div>
        <ScopeFields prefix={prefix + i} position={position} row={row} entities={entities} issues={issues} quote={quote}
          writeRow={apply => update(list => apply(list[i]))}/>
        {issues.map(message => <small key={message} className="danger">{message}</small>)}
      </div>;
    })}
    {preview && !!rows.length && <p className="scope-result">{renderScope(rows, entities)}</p>}
  </div>;
}

type ScopeFieldsProps = {
  row: ScopeRule; entities: Entity[]; prefix: string; position: string; issues: string[];
  writeRow: (edit: (item: ScopeRule) => void) => void; quote?: Excerpt; nested?: boolean;
};

function ScopeFields({ row, nested, entities, prefix, position, issues, writeRow, quote }: ScopeFieldsProps) {
  const { fields } = (nested ? operations : scopePatterns)[row.op];
  return <div className="scope-inputs">
    {Object.entries(fields).map(([k, spec]) => {
      if (!activeParameter(row, spec)) return null;
      const label = position + " · " + spec.label;
      const id = prefix + "-" + k;
      const value = row.args[k] ?? spec.initial, child = row.inputs?.[k];
      const limit = explicitCount(fields, k, String(value));
      const allowed = scopeInputs(spec);
      const write = (next: ScopeRule["args"][string]) => writeRow(item => setScopeValue(item, k, next));
      const options = spec.type === "choice" ? spec.options : spec.type === "term" ?
        wordChoices(vocab[spec.words], allowed, typeof value === "string" ? value : undefined, spec.baseOnly) : [];
      const targets = spec.type === "term" ? entities.filter(e => entityTypes(spec.words).includes(e.kind)) : [];
      function select(next: string) {
        if (next.startsWith("entity:")) return write({ entity: next.slice(7) });
        const choice = combinationFor(next, allowed);
        if (!choice && !next.startsWith("op:")) return write(next);
        writeRow(item => combineScope(item, k, spec, choice?.op ?? next.slice(3), entities, choice?.args));
      }
      return <div key={k} className={child ? "scope-nested" : undefined}>
        <label htmlFor={id}>{spec.label}</label>
        {spec.type === "number" ? <NumberControl value={String(value)} set={write} id={id} label={label} rule={spec.rule}
          unit={spec.unit} invalid={issues.some(issue => issue.includes("「" + spec.label + "」"))}/> :
          <select id={id} aria-label={label} value={child ? "op:" + child.op : typeof value === "string" ? value : "entity:" + value.entity}
            onChange={e => select(e.target.value)}>
            {value === "" && <option value="">请选择{spec.label}</option>}
            {child && <option value="op:">改用单个词条或实体</option>}
            {targets.length > 0 && <optgroup label="绑定实体">{targets.map(e =>
              <option key={e.id} value={"entity:" + e.id}>{e.name} · {e.kind}</option>)}</optgroup>}
            {!!allowed.length && <optgroup label="组合">
              {allowed.map(op => <option value={"op:" + op} key={op}>{operations[op].name}</option>)}
            </optgroup>}
            {options.map(option => <option key={option}>{option}</option>)}
          </select>}
        {child ? <ScopeFields nested row={child} entities={entities} prefix={id} position={label} issues={issues} quote={quote}
          writeRow={apply => writeRow(item => apply(item.inputs![k]))}/> :
          typeof value === "string" && spec.type !== "number" && <WordParts label={label} value={value}
            set={select} options={options} words={spec.type === "term" ? spec.words : undefined}/>}
        {limit && <button type="button" className="link" aria-label={"展开人数 · " + label}
          onClick={() => focusAfterUpdate(prefix + "-threshold", () => writeRow(item => Object.assign(item.args, limit)), true)}>
          展开人数
        </button>}
        {typeof value === "object" && value.short && <button className="link" type="button" onClick={() => write({ entity: value.entity })}>
          简称「{value.short}」 · 改用全名
        </button>}
        {spec.type === "number" && quote && <ExcerptButton draft numeric quote={quote} unit={spec.unit}
          value={String(value)} label={label} apply={write}/>}
      </div>;
    })}
  </div>;
}
