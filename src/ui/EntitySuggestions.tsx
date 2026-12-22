import { useState } from "react";
import { Boxes, Check } from "lucide-react";
import type { EntitySuggestion } from "../examples/suggestEntities";
import { Modal } from "./common";
import { TermContext } from "./TermPicker";

export function EntitySuggestions({ items, close, accept }: {
  items: EntitySuggestion[]; close: () => void; accept: (selected: Set<string>) => void;
}) {
  const ids = items.flatMap(item => item.matches.map(m => m.id));
  const [selected, choose] = useState(() => new Set(ids));
  function toggle(group: string[]) {
    const next = new Set(selected);
    const remove = group.every(id => selected.has(id));
    for (const id of group) {
      if (remove) next.delete(id); else next.add(id);
    }
    choose(next);
  }
  return <Modal title="从现有条款整理实体" mark={Boxes} close={close} large>
    <div className="entity-top">
      <p>从示例中未改动的条款和明确命名的参数提取。展开查看每个位置，取消不应联动的用词。确认后只加绑定，原句保持不变。</p>
      <div className="row"><small>{items.length} 个名称 · {ids.length} 处候选</small><span className="spacer"/>
        <button className="link" onClick={() => toggle(ids)}>{selected.size === ids.length ? "全不选" : "全选位置"}</button>
      </div>
    </div>
    <div className="dialog-body suggestions-list">
      {items.map(({ entity, matches }) => {
        const group = matches.map(m => m.id);
        const n = group.filter(id => selected.has(id)).length;
        return <div className="suggestion" key={entity.id}>
          <input type="checkbox" aria-label={"整组绑定" + entity.kind + "「" + entity.name + "」"}
            checked={n === group.length} ref={el => { if (el) el.indeterminate = n > 0 && n < group.length; }}
            onChange={() => toggle(group)}/>
          <details>
            <summary>{entity.name} <small>　{entity.kind} · {n} / {group.length}</small></summary>
            <div className="term-list">
              {matches.map(m => <label key={m.id}>
                <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle([m.id])}/>
                <span><small>{m.where}</small><TermContext text={m.text} name={entity.name} start={m.start}/></span>
              </label>)}
            </div>
          </details>
        </div>;
      })}
    </div>
    <footer className="dialog-actions">
      <button type="button" onClick={close}>取消</button>
      <button type="button" className="accent" disabled={!selected.size} onClick={() => accept(selected)}>
        <Check/>绑定选中 {selected.size} 处
      </button>
    </footer>
  </Modal>;
}
