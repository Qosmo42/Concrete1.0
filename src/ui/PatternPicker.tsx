import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, LibraryBig, Search, X } from "lucide-react";
import { matchPatterns, patternsFor, type Pattern } from "../domain/catalog";
import { locate } from "../domain/model";
import type { Excerpt } from "../domain/materials";
import { ExcerptPreview } from "./ExcerptPreview";
import { ReuseDialog } from "./ReuseDialog";
import { setExpression } from "../domain/parameters";
import type { Field } from "../domain/templates";
import type { Editor } from "../useEditor";
import { focusAfterUpdate, IconButton, Modal } from "./common";

type Props = { edit: Editor; field: Field; quote?: Excerpt };

export function FieldReuse({ edit, field, describe }: Props & { describe?: boolean }) {
  const [open, show] = useState(false);
  if (["text", "display", "alias", "ref"].includes(field.key)) return null;
  const label = "跨副本沿用" + field.label;
  return <>
    <button type="button" className="link catalog-link" title={label} aria-label={label} onClick={() => show(true)}>
      <LibraryBig/>沿用{describe && field.label}
    </button>
    {open && createPortal(<ReuseDialog edit={edit} field={field} close={() => show(false)}/>, document.body)}
  </>;
}

export function PatternPicker({ edit, field, quote }: Props) {
  const [open, show] = useState(false);
  return <>
    <button type="button" className="link catalog-link" aria-label={"浏览" + field.label + "句式库"}
      onClick={() => show(true)}><LibraryBig/>句式库</button>
    {open && createPortal(<PickerDialog edit={edit} field={field} quote={quote} close={() => show(false)}/>, document.body)}
  </>;
}

function PickerDialog({ edit, field, quote, close }: Props & { close: () => void }) {
  const [query, search] = useState("");
  const [group, filter] = useState("");
  const [cross, setCross] = useState(false);
  const c = edit.clause!;
  const items = useMemo(() => patternsFor(c, field.key, edit.index), [c, field.key, edit.index]);
  const groups = [...new Set(items.map(item => item.group))];
  const reuse = items.filter(item => item.origin).length;
  const results = matchPatterns(items, group, query);
  function choose(item: Pattern) {
    focusAfterUpdate("field-" + field.key, () => {
      const saved = edit.change((p, focus) => setExpression(locate(p, focus).clause!, field.key, item.expression));
      if (saved) close();
    });
  }
  if (cross) return <ReuseDialog edit={edit} field={field} close={close} returnToCatalog={() => setCross(false)}/>;
  return <Modal title={"句式库 · " + field.label} mark={LibraryBig} close={close} large>
    <div className="catalog-head">
      <div className="row">
        <Search/>
        <input data-focus aria-label="查找句式" value={query} placeholder="查找动作、参数或机制，例如「扇形 距离」"
          onChange={e => search(e.target.value)} onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && results.length === 1) choose(results[0]);
          }}/>
        {query && <IconButton icon={X} label="清空句式搜索" onClick={() => search("")}/>}
        <button className="outline-button" onClick={() => setCross(true)}><LibraryBig/>跨副本</button>
      </div>
      {groups.length > 1 && <div className="row catalog-filters">
        {["", ...groups].map(g => <button key={g} className={g === "本工程" ? "reuse" : ""}
          aria-pressed={group === g} onClick={() => filter(g)}>
          {g || "全部"}{g === "本工程" && <span>{reuse}</span>}
        </button>)}
      </div>}
      <ExcerptPreview quote={quote}/>
      <small aria-live="polite">{results.length} 项　{c.parameters?.[field.key] ? "选用后替换本栏全部参数，支持撤销。" : "点选后填入本栏，可继续修改。"}
        {!!reuse && "沿用本工程的参数时，引用仍指向原结果。"}</small>
    </div>
    <div className="dialog-body catalog-grid" key={group + query}>
      {results.map(item => <button type="button" key={item.key} onClick={() => choose(item)}>
        <b>{item.title}<ChevronRight/></b>
        <span>{item.preview}</span>
        <small className="pattern-structure">{item.structure}</small>
        {item.origin && <small>沿用　{item.origin}</small>}
      </button>)}
      {!results.length && <p>没有匹配的句式。请切换到全部或减少关键词。</p>}
    </div>
  </Modal>;
}
