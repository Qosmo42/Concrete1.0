import { useState, type ReactNode } from "react";
import { WordParts } from "./WordParts";
import { PenLine } from "lucide-react";
import { locate } from "../domain/model";
import { fieldType, optionsFor } from "../domain/operations";
import { atomFor, setExpression, wordAtom } from "../domain/parameters";
import { vocabularyFor } from "../domain/vocabulary";
import type { Field } from "../domain/templates";
import { ExcerptButton } from "./ExcerptButton";
import { FieldReuse, PatternPicker } from "./PatternPicker";
import { ActionOptions, ExpressionEditor } from "./ExpressionEditor";
import { BoundEntities, WordOptions, type ParametersContext } from "./ParameterInputs";
import { focusAfterUpdate } from "./common";

type Props = ParametersContext & {
  field: Field; value: string; apply: (s: string, flatten?: boolean, entity?: string) => void;
  children: ReactNode; reference?: ReactNode; showText?: boolean;
};

export function EditableField({ field, value, apply, children, reference, showText, ...context }: Props) {
  const { edit, quote, bank } = context;
  const c = edit.clause!;
  const [typing, type] = useState(!!value);
  const { key, label, optional, options, unit, wide } = field;
  const expression = c.parameters?.[key];
  if (expression) return <ExpressionEditor {...context} expression={expression} previous={value}
    field={field} manual={s => { type(true); apply(s, true); }}/>;
  const words = vocabularyFor(c, key);
  const ids = optionsFor(c, key);
  const id = "field-" + key;
  const kind = fieldType(key);
  const offer = !!ids.length && !words && !value && !typing && !showText;
  function chooseWord(word: string) {
    const item = wordAtom(word, ids);
    if (!item) return apply(word);
    type(false);
    focusAfterUpdate(id, () => edit.change((p, focus) => setExpression(locate(p, focus).clause!, key, { items: [item] })));
  }
  const shortcut = words || ids.length ? <select className={offer ? "choose-op" : "common-words"}
    id={offer ? id : undefined} aria-label={key === "alias" ? "常用结果名" : label + "选项"}
    value="" onChange={e => {
      const selected = e.target.value;
      if (selected.startsWith("word:")) chooseWord(selected.slice(5));
      if (selected.startsWith("entity:")) {
        const entity = edit.project.entities?.find(e => e.id === selected.slice(7));
        if (entity) apply(entity.name, false, entity.id);
      }
      if (selected.startsWith("op:")) {
        const atom = atomFor(c, selected.slice(3), edit.index);
        type(false);
        focusAfterUpdate(id, () => edit.change((p, focus) => setExpression(locate(p, focus).clause!, key, { items: [atom] })));
      }
    }}>
    <option value="" disabled>{offer ? "选择" + kind + "…" : ids.length ? "选" + kind : "常用"}</option>
    {!!ids.length && <ActionOptions ids={ids} label={"组合" + kind}/>}
    {words && <WordOptions words={words} allowed={ids} bank={bank} entities={edit.project.entities}/>}
  </select> : null;
  return <div className="field" onFocusCapture={e => { if (e.target.matches("input,textarea") && !e.target.closest("dialog")) type(true); }}>
    <div className="row field-label">
      <label htmlFor={id}>{label}{optional && <small>选填</small>}</label>
      <span className="spacer"/>
      {!options && <ExcerptButton edit={edit} quote={quote} label={label} value={value}
        multiline={wide} numeric={!!unit} unit={unit} apply={apply}/>}
      {reference}
      {ids.length ? <PatternPicker field={field} edit={edit} quote={quote}/> : <FieldReuse field={field} edit={edit}/>}
      {offer ? <button type="button" className="link" aria-label={"手写" + label}
        onClick={() => focusAfterUpdate(id, () => type(true))}><PenLine/>手写</button> : shortcut}
    </div>
    {offer ? shortcut : children}
    {!offer && !c.mentions?.some(m => m.field === key) && !c.bindings.some(b => b.field === key) &&
      <WordParts label={label} value={value} options={options} words={words} allowed={ids} set={chooseWord}/>}
    <BoundEntities edit={edit} marks={c.mentions?.filter(m => m.field === key)}/>
  </div>;
}
