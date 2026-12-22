import { useState, type ReactNode } from "react";
import { WordParts } from "./WordParts";
import { ChevronDown, Link2 } from "lucide-react";
import type { Argument, Atom, Entity, EntityKind, IndexedClause, Mention } from "../domain/model";
import { entityTypes } from "../domain/entities";
import type { Excerpt } from "../domain/materials";
import { inputsFor, type Parameter } from "../domain/operations";
import { newEntityNames, type Vocabulary, type WordBank } from "../domain/vocabulary";
import { argumentProblem, wordAtom } from "../domain/parameters";
import { combinationFor, hasQualifier, isCombinedWord } from "../domain/wordCombinations";
import type { Editor } from "../useEditor";
import { ExcerptButton } from "./ExcerptButton";
import { NumberControl } from "./NumberControl";
import { ReferenceSearch } from "./ReferenceSearch";
import { focusAfterUpdate, IconButton } from "./common";

export type ParametersContext = { edit: Editor; bank: WordBank; quote?: Excerpt; sources: IndexedClause[] };

export function WordOptions({ bank, words, entities = [], allowed, baseOnly }: {
  bank: WordBank; words: Vocabulary; entities?: Entity[]; allowed: string[]; baseOnly?: boolean;
}) {
  const { common, project, saved } = bank(words);
  const matches = entities.filter(e => entityTypes(words).includes(e.kind));
  const simple = (s: string) => !isCombinedWord(s) && (!baseOnly || !hasQualifier(s));
  const combinations = [...common, ...project, ...saved].filter(s => combinationFor(s, allowed));
  const option = (s: string) => <option key={s} value={"word:" + s}>{s}</option>;
  return <>
    {!!matches.length && <optgroup label="绑定本副本实体">
      {matches.map(e => <option key={e.id} value={"entity:" + e.id}>{e.name} · {e.kind}</option>)}
    </optgroup>}
    <optgroup label="常用">{common.filter(simple).map(option)}</optgroup>
    {combinations.length > 0 && <optgroup label="常用组合 · 选后可展开调整">{combinations.map(option)}</optgroup>}
    {project.some(simple) && <optgroup label="本工程用过">{project.filter(simple).map(option)}</optgroup>}
    {saved.some(simple) && <optgroup label="收藏中的用词">{saved.filter(simple).map(option)}</optgroup>}
  </>;
}

type Props = ParametersContext & {
  id: string; label: string; spec: Parameter; value: Argument; excerptUnit?: string;
  compose?: ReactNode;
  create: (kind: EntityKind, name: string) => void;
  expand: (input: Atom) => void;
  mentions?: Mention[]; set: (arg: Argument, typing?: boolean, entity?: string) => void;
};

function Term({ edit, bank, sources, id, spec, value, label, set, create, expand, invalid, mentions }: Props & { invalid: boolean }) {
  const [typing, enter] = useState(false);
  if (spec.type !== "term") return null;
  const named = typeof value === "object";
  const eligible = sources.filter(row => spec.accepts.includes(row.c.output) &&
    (spec.binding !== "source" || row.c.id === edit.clause?.values.ref));
  const entity = edit.project.entities?.find(e => e.id === mentions?.[0]?.entity && e.name === value && entityTypes(spec.words).includes(e.kind));
  const kept = !named && !entity && (isCombinedWord(value) || (spec.baseOnly && hasQualifier(value)));
  const selected = named ? "ref:" + value.ref : entity ? "entity:" + entity.id : kept ? "keep" : value ? "word:" + value : "";
  const allowed = inputsFor(spec);
  const from = named ? edit.index.get(value.ref) : undefined;
  const words = bank(spec.words);
  const kinds = entityTypes(spec.words);
  const single = !spec.binding && kinds.length === 1 ? kinds[0] : undefined;
  const available = single ? newEntityNames(single, edit.project.entities) : [];
  function pick(input: string) {
    if (!input && spec.type === "term" && spec.implicit) return set("");
    if (input === "type") {
      focusAfterUpdate(id, () => enter(true), true);
    } else if (input.startsWith("entity:")) {
      const chosen = edit.project.entities?.find(e => e.id === input.slice(7));
      if (chosen) set(chosen.name, false, chosen.id);
    } else if (input.startsWith("new:") && single && available.includes(input.slice(4))) {
      create(single, input.slice(4));
    } else if (input.startsWith("ref:")) {
      set({ ref: input.slice(4) });
    } else if (input.startsWith("word:")) {
      const word = input.slice(5);
      const nested = wordAtom(word, allowed);
      if (nested) expand(nested); else set(word);
    }
  }
  return <>
    <div className="row parameter-term">
      {typing ? <>
        <input id={id} aria-label={label} aria-invalid={invalid} value={named ? "" : value}
          placeholder={"手写" + spec.label} onChange={e => set(e.target.value, true)}
          onKeyDown={e => {
            if (!e.nativeEvent.isComposing && ["Escape", "Enter"].includes(e.key)) {
              e.preventDefault();
              focusAfterUpdate(id, () => enter(false));
            }
          }}/>
        <IconButton label={"从列表选择" + label} icon={ChevronDown} onClick={() => enter(false)}/>
      </> : <>
        <select id={id} aria-label={label} aria-invalid={invalid} value={selected} onChange={e => pick(e.target.value)}
          className={named || entity ? "has-reference" : ""}>
          <option value="" disabled={!spec.implicit}>{spec.implicit ?? "请选择"}</option>
          {!spec.binding && <option value="type">手写名称…</option>}
          {named && !eligible.some(row => row.c.id === value.ref) && <option value={selected}>引用不可用</option>}
          {kept && <option value="keep">{value} · 原文</option>}
          {!kept && !named && !entity && value && !words.common.includes(value) && !words.project.includes(value) && !words.saved.includes(value) && <option value={selected}>{value}</option>}
          {eligible.length > 0 && <optgroup label="绑定命名结果">
            {eligible.map(row => <option key={row.c.id} value={"ref:" + row.c.id}>
              {row.m === edit.mechanic ? "" : row.path}{row.number} {row.c.values.alias}
            </option>)}
          </optgroup>}
          {single && !!available.length && <optgroup label={"新建并绑定" + single}>
            {available.map(name => <option key={name} value={"new:" + name}>{name} · 新建{single}</option>)}
          </optgroup>}
          {!spec.binding && <WordOptions bank={bank} allowed={allowed} baseOnly={spec.baseOnly} words={spec.words} entities={edit.project.entities}/>}
        </select>
        <ReferenceSearch label={label + "来源"} index={edit.index} rows={eligible} choose={ref => set({ ref })}/>
      </>}
    </div>
    {!named && !spec.binding && !typing && !mentions?.length && <WordParts label={label} value={value}
      set={word => pick("word:" + word)} words={spec.words} allowed={allowed} baseOnly={spec.baseOnly}/>}
    <BoundEntities edit={edit} marks={mentions}/>
    {spec.binding && !eligible.length && <small>{spec.binding === "source" ? "先选择带命名结果的引用条款。" : "先在其他条款命名一份名单。"}</small>}
    {from && <button type="button" className="link bound-arg" onClick={() => edit.select(from.focus, true)}>
      <Link2/>{from.m !== edit.mechanic && from.path}{from.number} {from.c.name}
    </button>}
  </>;
}

export function BoundEntities({ edit, marks }: { edit: Editor; marks?: Mention[] }) {
  if (!marks?.length) return null;
  const ids = new Set(marks.map(m => m.entity));
  return <div className="entity-tags">{edit.project.entities?.filter(e => ids.has(e.id)).map(entity =>
    <button type="button" className="link entity-link" key={entity.id} title={"查看本副本" + entity.kind + "及其绑定"}
      aria-label={`查看${entity.kind}「${entity.name}」的绑定`} onClick={() => edit.openEntities(entity.id)}>
      <Link2/>{entity.name}
    </button>)}</div>;
}

export function ParameterInput(props: Props) {
  const { edit, quote, id, label, spec, value, set } = props;
  const problem = argumentProblem(spec, value, edit.index) ?? edit.issues.find(i => i.level === "阻塞" &&
    i.focus.clause === edit.focus.clause && i.field && "field-" + i.field === id)?.message;
  const take = spec.type === "choice" || (spec.type === "term" && spec.binding) ? undefined : quote;
  return <div className={"parameter " + spec.type}>
    <div className="row field-label">
      <label htmlFor={id}>{spec.label}</label>
      {props.compose}
      <ExcerptButton edit={edit} quote={take} label={label} value={typeof value === "string" ? value : "绑定结果"}
        apply={s => set(s)} numeric={spec.type === "number"} unit={spec.type === "number" ? spec.unit || props.excerptUnit : undefined}/>
    </div>
    {spec.type === "term" ? <Term {...props} invalid={!!problem}/> : spec.type === "choice" ?
      <select id={id} aria-label={label} value={String(value)} onChange={e => set(e.target.value)}>
        {spec.options.map(opt => <option key={opt} value={opt}>{spec.labels?.[opt] ?? opt}</option>)}
      </select> :
      <NumberControl id={id} label={label} value={String(value)} rule={spec.rule} unit={spec.unit}
        hint={spec.optional && !spec.initial ? "未指定" : undefined} set={set} invalid={!!problem}/>}
    {spec.type === "choice" && !spec.labels && <WordParts label={label} value={String(value)} set={set} options={spec.options}/>}
    {props.mentions?.[0]?.short && <button className="link bound-arg" type="button"
      onClick={() => set(value, false, props.mentions![0].entity)}>简称「{props.mentions[0].short}」 · 改用全名</button>}
    {problem && <small className="danger">{problem}</small>}
  </div>;
}
