import { scopeUses } from "../domain/scopes";
import { useMemo, useState } from "react";
import { Boxes, ChevronRight, Plus, Trash2, Unlink2 } from "lucide-react";
import { entityKinds, indexProject, type Entity, type EntityKind, type Project } from "../domain/model";
import { addEntity, detachEntity, holders, removeEntity, renameEntity, usesOf } from "../domain/entities";
import { tagTerm } from "../domain/ruleTerms";
import { acceptSuggestions, suggestEntities } from "../examples/suggestEntities";
import { EntitySuggestions } from "./EntitySuggestions";
import type { Editor } from "../useEditor";
import { dutyCode, IconButton, Modal } from "./common";
import { EntityKindSelect, TermPicker } from "./TermPicker";

export function EntityDialog({ edit }: { edit: Editor }) {
  const entities = edit.project.entities ?? [];
  const [kind, setKind] = useState<EntityKind>("角色");
  const [name, setName] = useState("");
  const [find, search] = useState("");
  const [selected, select] = useState(edit.entityFocus);
  const [show, review] = useState(false);
  const suggestions = useMemo(() => suggestEntities(edit.project), [edit.project]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const { c } of edit.index.values()) {
      const ids = new Set(holders(c).flatMap(h => h.mentions?.map(m => m.entity) ?? []));
      for (const id of ids) result.set(id, (result.get(id) ?? 0) + 1);
    }
    return result;
  }, [edit.index]);
  const rows = entities.filter(e => (e.kind + e.name).toLowerCase().includes(find.trim().toLowerCase()))
    .sort((a, b) => entityKinds.indexOf(a.kind) - entityKinds.indexOf(b.kind));
  const active = rows.find(e => e.id === selected) ?? rows[0];
  const update = (action: (p: Project) => void, info: string) => {
    setMessage("");
    setError("");
    try {
      if (!edit.change(action)) return false;
      setMessage(info);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  return <Modal title="本副本实体" mark={Boxes} close={() => edit.open(null)} large>
    <div className="entity-top">
      <p><b>{dutyCode(edit.project)} · {entities.length} 个实体</b>　只有明确绑定的位置会随实体改名。原文、宏、结果名与资料保持原样。</p>
      <form className="row" onSubmit={e => {
        e.preventDefault();
        let id = "";
        if (update(p => { id = addEntity(p, kind, name).id; }, "已添加，在属性选项或下方查找用词即可绑定。")) {
          setName(""); search(""); select(id);
        }
      }}>
        <EntityKindSelect value={kind} change={setKind}/>
        <input data-focus value={name} aria-label="新实体名称" placeholder="新实体名称" onChange={e => setName(e.target.value)}/>
        <button className="accent" disabled={!name.trim()}><Plus/>添加实体</button>
      </form>
      {!!suggestions.length && <button className="link suggest-entities" onClick={() => review(true)}>
        <Boxes/>从现有条款整理实体　{suggestions.length} 个名称
      </button>}
      {(error || message) && <small className={error ? "danger" : "good"} role="status">{error || message}</small>}
    </div>
    {!!entities.length && <div className="entity-columns">
      <div className="entity-index">
        <input type="search" aria-label="查找本副本实体" placeholder="按类别或名称查找" value={find} onChange={e => search(e.target.value)}/>
        <div className="rule-list">
          {rows.map(e => <button key={e.id} aria-pressed={active?.id === e.id} onClick={() => {
            select(e.id); setMessage(""); setError("");
          }}>
            <small>{e.kind}</small><span className="clip">{e.name}</span><span className="spacer"/>
            <small>{counts.get(e.id) ?? 0} 条</small>
          </button>)}
        </div>
      </div>
      {active ? <EntitySheet edit={edit} key={active.id + ":" + active.name} entity={active} update={update}/>
        : <p className="dialog-body">没有匹配的实体。</p>}
    </div>}
    {show && <EntitySuggestions items={suggestions} close={() => review(false)} accept={positions => {
      update(p => acceptSuggestions(p, suggestions, positions), `已绑定 ${positions.size} 处，原句未变。`);
      search(""); review(false);
    }}/>}
  </Modal>;
}

function EntitySheet({ edit, entity, update }: {
  edit: Editor; entity: Entity; update: (action: (p: Project) => void, info: string) => boolean;
}) {
  const [name, rename] = useState(entity.name);
  const [finding, toggle] = useState(false);
  const { id } = entity;
  const used = usesOf(edit.project, id);
  const contexts = scopeUses(edit.project, id);
  const clauses = useMemo(() => [...edit.index.values()].map(row => row.c), [edit.index]);
  return <div className="entity-sheet">
    <div className="row"><h3>{entity.name}</h3><small>{entity.kind}</small><span className="spacer"/>
      <IconButton label="删除未使用实体" icon={Trash2} disabled={!!used.length || !!contexts.length}
        onClick={() => update(p => removeEntity(p, id), "已删除，关闭后可撤销。")}/>
    </div>
    <form className="row" onSubmit={e => {
      e.preventDefault();
      update(p => renameEntity(p, id, name), `已同步更名，影响 ${used.length} 条。`);
    }}>
      <input aria-label="更改实体名称" value={name} onChange={e => rename(e.target.value)}/>
      <button className="outline-button" disabled={!name.trim() || name.trim() === entity.name}>同步改名</button>
    </form>
    <button className="link" aria-expanded={finding} onClick={() => toggle(!finding)}>
      {finding ? "收起用词匹配" : "查找并绑定同名用词"}
    </button>
    {finding && <TermPicker initial={entity} entities={edit.project.entities!} clauses={clauses} accept={(term, positions) => {
      const success = update(p => {
        const count = tagTerm([...indexProject(p).values()].map(r => r.c), p.entities!, term, positions);
        if (count !== positions.size) throw Error("用词位置已变化，请重新查找。");
      }, `已绑定 ${positions.size} 处用词。`);
      if (success) toggle(false);
    }}/>}
    <small>绑定了 {used.length} 条，包含暂时停用的手写内容。解除后保留文字。</small>
    {contexts.map(item => <small key={item.id} className="good">适用范围 · {item.title}（可在总句内改选）</small>)}
    {used.map(row => <div className="row entity-use" key={row.c.id}>
      <button className="link" onClick={() => edit.select(row.focus, true)}>
        <ChevronRight/>{row.path}{row.number} {row.m.title} · {row.c.name}
      </button><span className="spacer"/>
      <IconButton icon={Unlink2} label={"解除本条绑定 " + row.c.name}
        onClick={() => update(p => detachEntity(indexProject(p).get(row.c.id)!.c, id), "已解除这条绑定，文字未变。")}/>
    </div>)}
  </div>;
}
