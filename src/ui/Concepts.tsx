import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, ListTree, Search } from "lucide-react";
import { locate } from "../domain/model";
import { joinsFor } from "../domain/parameters";
import { applyEntry, targets, type Target } from "../domain/concepts/apply";
import { inventory, type InventoryEntry } from "../domain/concepts/inventory";
import { scopeText } from "../domain/scopes";
import { clauseStructure, elements, scopeStructure, wordElement, type Element } from "../domain/concepts/resolve";
import { renderClause } from "../domain/render";
import type { Editor } from "../useEditor";
import { focusAfterUpdate, Modal } from "./common";

function Usage({ row, edit, close }: { row: InventoryEntry; edit: Editor; close: () => void }) {
  function prepare(destination: "templates" | "phase" | "mechanic") {
    close();
    edit.open(destination, row.id);
  }
  if (row.kind === "句型") return <div className="row concept-usage">
    <button type="button" className="outline-button" onClick={() => prepare("templates")}>预览并添加句型</button>
    <small>插在当前条款之后</small>
  </div>;
  if (row.kind === "总句操作") return <div className="row concept-usage">
    <button type="button" className="outline-button" onClick={() => prepare("mechanic")}>带入机制条件</button>
    <button type="button" className="outline-button" onClick={() => prepare("phase")}>带入阶段条件</button>
    <small>编辑后保存，保留原有条件</small>
  </div>;
  const c = edit.clause!;
  const slots = targets(c, row);
  if (!slots.length) return <p><small>当前条款没有能直接使用它的栏位。</small></p>;
  function choose(slot: Target, append: boolean) {
    const suffix = append ? "-" + c.parameters![slot.key].items.length : "";
    focusAfterUpdate("field-" + slot.control + suffix, () => {
      if (edit.change((p, focus) => applyEntry(p, locate(p, focus).clause!, row, slot, append))) {
        if (matchMedia("(max-width: 1020px)").matches) edit.setDrawer("details");
        close();
      }
    });
  }
  return <div className="row concept-usage">
    {slots.map(slot => <div className="row" key={slot.control}>
      <button type="button" className="outline-button" onClick={() => choose(slot, false)}>
        {slot.filled ? "替换" : "用作"}{slot.label}
      </button>
      {!slot.inner && c.parameters?.[slot.key] && joinsFor(slot.key).length > 0 &&
        <button type="button" className="link" onClick={() => choose(slot, true)}>追加到{slot.label}</button>}
    </div>)}
    <small>可调整，可撤销</small>
  </div>;
}

function Chips({ parts }: { parts: Element[] }) {
  return <div className="concept-chips">
    {parts.map((part, i) => <span key={i}><small>{part.role}</small>{part.value}</span>)}
  </div>;
}

function Definition({ row }: { row: InventoryEntry }) {
  if (row.kind !== "词条" || !row.composed) return <p>{row.explanation}</p>;
  const { parts = [] } = wordElement("", row.name);
  return <div className="word-breakdown">
    {row.preset && <small>可展开为「{row.preset}」</small>}
    {parts.map((part, i) => <div className="word-part" key={i}>
      <div><small>{part.role}</small> {part.value}</div>
      {part.parts && <Chips parts={[...elements(part.parts)].filter(n => !n.parts?.length)}/>}
    </div>)}
  </div>;
}

function Entry({ row, edit, close }: { row: InventoryEntry; edit?: Editor; close: () => void }) {
  const [open, show] = useState(false);
  return <details onToggle={e => show(e.currentTarget.open)}>
    <summary><strong>{row.name}</strong><small>{row.kind} · {row.group}</small></summary>
    {open && <>
      <Definition row={row}/>
      {edit && <Usage row={row} edit={edit} close={close}/>}
      <small>{row.section && "v0.2 第 " + row.section + " 节　"}{row.kind === "词条" ? "出现于" : "参数"}　{row.sources.join("、") || "无"}</small>
    </>}
  </details>;
}

function TermIndex({ edit, close }: { edit?: Editor; close: () => void }) {
  const entries = useMemo(inventory, []);
  const [query, search] = useState("");
  const [kind, choose] = useState("");
  const [limit, more] = useState(40);
  const words = query.trim().toLowerCase().split(/\s+/u);
  const needle = query.trim().toLowerCase();
  const rank = (e: InventoryEntry) => {
    if (e.name.toLowerCase() === needle || e.id.toLowerCase() === needle) return 0;
    return words.every(w => e.name.toLowerCase().includes(w) || e.id.toLowerCase().includes(w)) ? 1 : 2;
  };
  const results = entries.filter(e => (!kind || kind === e.kind) && words.every(w =>
    [e.name, e.group, e.id, e.explanation, e.preset ?? "", ...e.sources, ...(e.keywords ?? [])].some(s => s.toLowerCase().includes(w))));
  if (needle) results.sort((a, b) => rank(a) - rank(b));
  return <>
    <div className="concept-search">
      <div className="row"><Search/>
        <input data-focus aria-label="查找词条或操作" placeholder="查词条、参数、操作或来源" value={query}
          onChange={e => { search(e.target.value); more(40); }}/>
        <select aria-label="筛选概念类别" value={kind} onChange={e => { choose(e.target.value); more(40); }}>
          <option value="">全部类别</option>
          {[...new Set(entries.map(e => e.kind))].map(k => <option key={k}>{k}</option>)}
        </select>
      </div>
      <small aria-live="polite">{results.length} 项 · {edit ? "展开后可引用到条款、预览句型或带入总句。" : "展开查看来源，在对应栏的句式库中选用操作。"}</small>
    </div>
    <div className="dialog-body concept-index" key={kind + query}>
      {results.slice(0, limit).map(row => <Entry key={row.kind + "-" + row.id} row={row} edit={edit} close={close}/>)}
      {limit < results.length && <button type="button" className="outline-button" onClick={() => more(limit + 40)}>显示更多</button>}
      {!results.length && <p>未找到对应的词条或操作。可以减少关键词或切换类别。</p>}
    </div>
  </>;
}

function Branch({ node, go }: { node: Element; go?: (field: string) => void }) {
  const id = node.entity ?? node.ref;
  const field = node.field;
  const text = node.value || "待填";
  return <li className="concept-item" data-kind={node.kind}>
    <div className="concept-line">
      {node.role && <span>{node.role}</span>}
      <b>{text}{node.unit && " " + node.unit}</b>
      {node.kind !== "操作" && node.kind !== "基础词" && <small>{node.kind}</small>}
      {node.fromStep && <small>第 {node.fromStep} 项</small>}
      {node.short && <small>文中简写为「{node.short}」</small>}
      {id && <code>{id}</code>}
      {field && go && <button className="link" type="button" aria-label={"编辑" + (node.role || text) + " · " + field}
        onClick={() => go(field)}><ArrowUpRight/>编辑</button>}
    </div>
    {!!node.parts?.length && (node.kind === "组合" ?
      <Chips parts={[...elements(node.parts)].filter(part => !part.parts?.length)}/> : <ul className={node.parts.every(p => !p.field && p.kind === "操作") ? "operator-list" : ""}>
      {node.parts.map((part, i) => <Branch node={part} go={go} key={i}/>)}
    </ul>)}
  </li>;
}

function Structure({ edit, close }: { edit: Editor; close: () => void }) {
  const c = edit.clause!;
  const steps = clauseStructure(c, edit.index, edit.project.entities);
  const go = (field: string) => focusAfterUpdate("field-" + field, () => {
    if (matchMedia("(max-width: 1020px)").matches) edit.setDrawer("details");
    close();
  });
  return <div className="dialog-body concept-tree">
    <p className="concept-preview">{renderClause(c, edit.index)}</p>
    <small>点「编辑」定位到对应参数。已绑定的实体和结果显示 ID，未拆分的手写内容保留原文。</small>
    <ul>{steps.map((node, i) => <Branch node={node} go={go} key={i}/>)}</ul>
  </div>;
}

function ScopeStructure({ edit, close }: { edit: Editor; close: () => void }) {
  const { phase, mechanic, project } = edit;
  return <div className="dialog-body concept-tree">
    {([phase, mechanic!] as const).map((item, i) => {
      const level = i ? "机制" : "阶段";
      const text = scopeText(item, project.entities);
      return <section key={item.id} className="concept-scope">
        <div className="row">
          <strong>{level} · {item.title}</strong>
          <button className="link" type="button" onClick={() => { close(); edit.open(i ? "mechanic" : "phase"); }}>
            <ArrowUpRight/>编辑{level}条件
          </button>
        </div>
        {text ? <p className="concept-preview">{text}</p> : <small>本{level}未限定适用条件。</small>}
        {item.scope && <small>保留的原文可在{level}条件中修改。</small>}
        {!!item.scopeRules?.length && <ul>{item.scopeRules.map((rule, j) =>
          <Branch key={j} node={scopeStructure(rule, project.entities)}/>)}</ul>}
      </section>;
    })}
  </div>;
}

const tabs = ["当前条款", "适用条件", "词条与操作"] as const;

export function ConceptButton({ edit, catalog = false }: { edit: Editor; catalog?: boolean }) {
  const [open, show] = useState(false);
  const [tab, select] = useState<typeof tabs[number]>(catalog ? "词条与操作" : "当前条款");
  const close = () => show(false);
  return <>
    <button type="button" className="link concept-button" onClick={() => { select(catalog ? "词条与操作" : "当前条款"); show(true); }}>
      <ListTree/>{catalog ? "词条与操作" : "基础组成"}
    </button>
    {open && createPortal(<Modal title="基础组成" mark={ListTree} large close={close} className="concept-modal">
      {!catalog && <div className="row catalog-filters concept-tabs">
        {tabs.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => select(name)}>{name}</button>)}
      </div>}
      {tab === "词条与操作" ? <TermIndex edit={catalog ? undefined : edit} close={close}/> :
        tab === "适用条件" ? <ScopeStructure edit={edit} close={close}/> : <Structure edit={edit} close={close}/>}
    </Modal>, document.body)}
  </>;
}
