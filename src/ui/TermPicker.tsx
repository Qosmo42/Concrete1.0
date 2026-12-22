import { useMemo, useState } from "react";
import { Check, Tags } from "lucide-react";
import { entityKinds, type Clause, type Entity, type EntityKind } from "../domain/model";
import { findTerms, type NamedTerm, type SelectedTerm } from "../domain/ruleTerms";

// 长条款可能有大量同名用词。只显示每处前后的局部文字，避免为每个位置复制整篇原文。
export function TermContext({ text, name, start }: { text: string; name: string; start: number }) {
  const end = start + name.length;
  const from = Math.max(start - 70, 0);
  return <span>{from > 0 && "…"}{text.slice(from, start)}<mark>{name}</mark>
    {text.slice(end, end + 70)}{text.length > end + 70 && "…"}</span>;
}

export function EntityKindSelect({ value, change }: { value: EntityKind; change: (kind: EntityKind) => void }) {
  return <select aria-label="实体类别" value={value} onChange={e => change(e.target.value as EntityKind)}>
    {entityKinds.map(k => <option key={k}>{k}</option>)}
  </select>;
}

type Props = {
  clauses: Clause[]; entities: Entity[]; initial?: Entity; seed?: SelectedTerm;
  accept: (term: NamedTerm, positions: Set<string>) => void;
};

export function TermPicker({ clauses, entities, initial, seed, accept }: Props) {
  const [word, setWord] = useState(initial?.name ?? seed?.term[1] ?? "");
  const [kind, setKind] = useState<EntityKind>(initial?.kind ?? seed?.term[0] ?? "角色");
  const [selection, setSelected] = useState<Set<string>>();
  const [issue, report] = useState("");
  const [limit, expand] = useState(100);
  const name = word.trim();
  const preferred = name === seed?.term[1] ? seed.position : undefined;
  const { matches, error, more } = useMemo(() => {
    try {
      const found = name ? findTerms(clauses, entities, [kind, name], limit + 1, preferred) : [];
      return { matches: found.slice(0, limit), more: found.length > limit };
    } catch (e) {
      return { matches: [], error: (e as Error).message };
    }
  }, [clauses, entities, kind, name, limit, preferred]);
  const selected = selection ?? new Set(preferred && matches[0]?.id === preferred ? [preferred] : []);
  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  }
  return <div className="term-picker">
    {!initial && <div className="row">
      <EntityKindSelect value={kind} change={k => { setKind(k); setSelected(undefined); report(""); }}/>
      <input data-focus={seed ? true : undefined} aria-label="要标记的用词" placeholder="输入要替换的原词" value={word}
        onChange={e => { setWord(e.target.value); setSelected(undefined); expand(100); report(""); }}/>
    </div>}
    <div className="row">
      <small>{error || (name ? `${more ? "显示前" : "找到"} ${matches.length} 处未绑定用词` : "勾选要一起替换的位置。")} 跳过原文、宏和命名结果。</small>
      <span className="spacer"/>
      {!!matches.length && <button type="button" className="link"
        onClick={() => setSelected(new Set(selected.size === matches.length ? [] : matches.map(m => m.id)))}>
        {selected.size === matches.length ? "全不选" : more ? "全选已显示项" : "全选位置"}
      </button>}
    </div>
    {matches.length > 0 && <>
      <div className="term-list">
        {matches.map(({ c, slot, id, start }) => <label key={id}>
          <input type="checkbox" checked={selected.has(id)} onChange={() => toggle(id)}/>
          <span><small>{c.name} · {slot.label}</small>
            <TermContext text={slot.text} name={name} start={start}/>
          </span>
        </label>)}
      </div>
      {more && <button type="button" className="link" onClick={() => expand(limit + 100)}>继续显示匹配位置</button>}
      {issue && <small role="alert" className="danger">{issue}</small>}
      <button type="button" className="outline-button" disabled={!selected.size} onClick={() => {
        try { accept([kind, name], selected); } catch (e) { report((e as Error).message); }
      }}>
        {initial ? <Check/> : <Tags/>}{initial ? "绑定" : "标为实体"} · {selected.size} 处
      </button>
    </>}
  </div>;
}
