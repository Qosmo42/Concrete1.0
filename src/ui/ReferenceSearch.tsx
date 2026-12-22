import { useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { caption, type Clause, type Index, type IndexedClause } from "../domain/model";
import { renderClause } from "../domain/render";
import { IconButton, Modal } from "./common";

type Props = {
  label: string;
  index: Index;
  rows: IndexedClause[];
  choose: (id: string) => void;
  disabled?: (clause: Clause) => boolean;
};

export function ReferenceSearch({ label, index, rows, choose, disabled }: Props) {
  const [query, setQuery] = useState<string | null>(null);
  if (rows.length < 6) return null;
  const tokens = query?.toLowerCase().trim().split(/\s+/u) ?? [];
  const results = query === null ? [] : rows.flatMap(row => {
    if (disabled?.(row.c)) return [];
    const text = renderClause(row.c, index);
    const context = [row.path + row.number, caption(row.p), caption(row.m)].join(" · ");
    const search = [context, row.c.name, row.c.values.alias, text].join(" ").toLowerCase();
    return tokens.every(t => search.includes(t)) ? [{ row, text, context }] : [];
  });
  function pick(id: string) {
    setQuery(null);
    choose(id);
  }
  return <>
    <IconButton icon={Search} label={"搜索" + label} onClick={() => setQuery("")}/>
    {query !== null && <Modal title={"搜索" + label} mark={Search} close={() => setQuery(null)} large>
      <div className="ref-query">
        <input data-focus aria-label="检索来源" value={query} placeholder="输入编号、机制、条款、结果名或正文，用空格组合"
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && results.length === 1) pick(results[0].row.c.id);
          }}/>
        <small aria-live="polite">{results.length} 个来源　{results.length === 1 ? "回车选用" : "优先显示当前机制"}</small>
      </div>
      <div className="dialog-body ref-results" key={query}>
        {results.map(({ row: { c }, text, context }) => <button key={c.id} onClick={() => pick(c.id)}>
          <small>{context}</small>
          <b>{c.name}{c.values.alias && " · 「" + c.values.alias + "」"}</b>
          <span>{text}</span><ChevronRight/>
        </button>)}
        {!results.length && <p>没有匹配项。请减少关键词，或检查来源是否满足所需的结果类型。</p>}
      </div>
    </Modal>}
  </>;
}
