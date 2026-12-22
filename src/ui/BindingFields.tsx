import { useMemo, useState } from "react";
import { ArrowRight, Plus, Tags, X } from "lucide-react";
import { detachEntity, holders } from "../domain/entities";
import { scopeEntityIds } from "../domain/scopes";
import { newEntityNames } from "../domain/vocabulary";
import { key, type Entity, type ScopeRule } from "../domain/model";
import { markRuleTerms, type External, type RuleSet } from "../domain/rules";
import { templates } from "../domain/templates";
import { distinctAliases, matchEntities, referenceChoices, type Bindings } from "../domain/transfer";
import type { Editor } from "../useEditor";
import { focusAfterUpdate, IconButton } from "./common";
import { ReferenceSearch } from "./ReferenceSearch";
import { TermPicker } from "./TermPicker";

type Controls = {
  edit: Editor; rules: RuleSet; pick: Bindings; sourceId: string; field?: string; creating?: boolean;
  scopes?: ScopeRule[]; generic?: boolean;
  choose: (value: Bindings) => void; change: (data: RuleSet) => void;
};

export function EntityMapping({ source, edit, pick, count, choose, release, generic }: Pick<Controls, "edit" | "pick" | "choose" | "generic"> & {
  source: Entity; count: number; release?: () => void;
}) {
  const options = edit.project.entities?.filter(e => e.kind === source.kind) ?? [];
  const bound = pick.entities.get(source.id);
  const creating = !!bound && !options.some(e => e.id === bound.id);
  const available = newEntityNames(source.kind, options);
  function set(target?: Entity) {
    const entities = new Map(pick.entities);
    if (target) entities.set(source.id, target); else entities.delete(source.id);
    choose({ ...pick, entities });
  }
  return <div className="entity-map">
    <div className="row">
      <small>{source.kind}</small><b>{source.name}</b><small>{count} 处</small><span className="spacer"/>
      {!generic && release && <IconButton icon={X} label={"将「" + source.name + "」保留为固定文字"} onClick={release}/>}
    </div>
    <div className="row">
      <ArrowRight/>
      <select id={"rule-entity-" + source.id} aria-label={"绑定" + source.kind + "「" + source.name + "」"} value={creating ? "+" : bound?.id ?? ""}
        onChange={e => {
          const value = e.target.value;
          if (value.startsWith("new:")) set({ ...source, id: key(), name: value.slice(4) });
          else set(value === "+" ? { ...source, id: key() } : options.find(o => o.id === value));
        }}>
        <option value="">请选择目标{source.kind}</option>
        {!!options.length && <optgroup label="已在本副本建立">
          {options.map(e => <option value={e.id} key={e.id}>{e.name}</option>)}
        </optgroup>}
        <option value="+">新建{source.kind}</option>
        {!!available.length && <optgroup label={"用常用词新建" + source.kind}>
          {available.map(name => <option value={"new:" + name} key={name}>{name}</option>)}
        </optgroup>}
      </select>
      {creating && <input aria-label={"新建「" + source.name + "」的目标名称"} value={bound.name}
        placeholder="新名称" onChange={e => set({ ...bound, name: e.target.value })}/>}
    </div>
  </div>;
}

function ReferenceMapping({ input, edit, rules, pick, field, choose }: Controls & { input: External }) {
  const target = field ? edit.clause : undefined;
  const rows = useMemo(() => referenceChoices(rules, input, edit.index, target)
    .sort((a, b) => Number(b.m === edit.mechanic) - Number(a.m === edit.mechanic)), [rules, edit.index, edit.mechanic, input, target]);
  function set(id: string) {
    const references = new Map(pick.references);
    if (id) references.set(input.id, id); else references.delete(input.id);
    choose({ ...pick, references });
  }
  return <div className="source-map">
    <b>{input.name}</b>
    <small>{templates[input.kind].title} · {input.output}{input.alias && " · 「" + input.alias + "」"}</small>
    <div className="row">
      <select aria-label={"绑定外部条款「" + input.name + "」"} disabled={!rows.length}
        value={pick.references.get(input.id) ?? ""} onChange={e => set(e.target.value)}>
        <option value="">{rows.length ? "选择本副本条款" : "没有符合条件的条款"}</option>
        {rows.map(({ c, m, path, number }) => <option key={c.id} value={c.id}>
          {path}{number} {m.title} · {c.name}{c.values.alias && " · 「" + c.values.alias + "」"}
        </option>)}
      </select>
      <ReferenceSearch index={edit.index} rows={rows} choose={set} label={"外部来源「" + input.name + "」"}/>
    </div>
    {!rows.length && <small className="gold">返回选取时可连同同一机制的来源一起带入，或先在本副本建立相符的条款。
      {field === "value" && "读取命名结果时还须与当前引用条款一致。"}</small>}
  </div>;
}

export function BindingFields(props: Controls) {
  const { rules, edit, pick, choose, change } = props;
  const [tagging, setTagging] = useState(false);
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const c of rules.clauses) for (const holder of holders(c)) {
      for (const m of holder.mentions ?? []) result.set(m.entity, (result.get(m.entity) ?? 0) + 1);
    }
    for (const id of scopeEntityIds(props.scopes)) result.set(id, (result.get(id) ?? 0) + 1);
    return result;
  }, [rules, props.scopes]);
  const scopeIds = new Set([...scopeEntityIds(rules.context?.phaseRules), ...scopeEntityIds(rules.context?.mechanicRules), ...scopeEntityIds(props.scopes)]);
  const active = rules.entities.filter(e => counts.has(e.id));
  const named = rules.clauses.filter(c => c.values.alias);
  const remaining = active.filter(e => !pick.entities.has(e.id)).length;
  const recent = edit.rules.recall(props.sourceId, active, pick.entities, edit.project.entities);
  return <>
    {(!props.generic || !!active.length) && <section className="entity-mappings">
      <div className="row">
        <h3>实体绑定</h3><small>{active.length - remaining} / {active.length}</small><span className="spacer"/>
        {!!remaining && <button className="link" title="只处理未选项。已有的同类同名实体直接选用，其余按来源名称新建。"
          onClick={() => choose({ ...pick, entities: matchEntities(active, edit.project, pick.entities) })}>
          按原名匹配或新建
        </button>}
      </div>
      {recent && <button className="link" title="只填入上次从此来源写入、仍在本副本目录中的实体，不改变已选项。"
        onClick={() => choose({ ...pick, entities: new Map([...pick.entities, ...recent]) })}>
        沿用上次绑定 · {recent.size} 项
      </button>}
      {props.generic && <small>可直接使用下列名称，或改选本副本已有实体。同一实体的各处引用会同步更新。</small>}
      {!active.length && <small>没有预设实体。可在下方标记正文中的专名。</small>}
      {active.map(source => <EntityMapping {...props} key={source.id} source={source} count={counts.get(source.id) ?? 0}
        release={scopeIds.has(source.id) ? undefined : () => {
          const next = structuredClone(rules);
          for (const c of next.clauses) detachEntity(c, source.id);
          next.entities = next.entities.filter(e => e.id !== source.id);
          const entities = new Map(pick.entities);
          entities.delete(source.id);
          choose({ ...pick, entities }); change(next);
        }}/>)}
      {!props.generic && <button className="link" aria-expanded={tagging} onClick={() => setTagging(!tagging)}>
        {tagging ? <X/> : <Tags/>}{tagging ? "收起匹配" : "把其他用词标为实体"}
      </button>}
      {tagging && <TermPicker clauses={rules.clauses} entities={rules.entities} accept={(term, positions) => {
        const { data, entity } = markRuleTerms(rules, term, positions);
        focusAfterUpdate("rule-entity-" + entity.id, () => { change(data); setTagging(false); });
      }}/>}
    </section>}
    {!!rules.external.length && <section>
      <h3>外部引用 · {rules.external.length}</h3>
      {rules.external.map(input => <ReferenceMapping {...props} input={input} key={input.id}/>)}
    </section>}
    {!!named.length && <section>
      <div className="row"><h3>结果命名</h3><span className="spacer"/>
        <button className="link" onClick={() => choose({
          ...pick, aliases: distinctAliases(named, props.creating ? [] : edit.mechanic!.clauses, pick.aliases),
        })}><Plus/>给重名项加序号</button>
      </div>
      {named.map(c => <label className="alias-map" key={c.id}><span>{c.name}</span>
        <input aria-label={"结果名「" + c.values.alias + "」"} value={pick.aliases.get(c.id) ?? c.values.alias}
          onChange={e => choose({ ...pick, aliases: new Map(pick.aliases).set(c.id, e.target.value) })}/>
      </label>)}
    </section>}
    {!!rules.cases.length && <section><label className="checkbox">
      <input type="checkbox" checked={pick.withCases} onChange={e => choose({ ...pick, withCases: e.target.checked })}/>
      带入 {rules.cases.length} 个人数判例并重新试算
    </label></section>}
  </>;
}
