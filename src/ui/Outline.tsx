import { useEffect, useRef, useState } from "react";
import { BookOpen, Boxes, ChevronDown, ChevronsUpDown, Ellipsis, FolderOpen, ListPlus, Plus, Search, Settings, X } from "lucide-react";
import { caption, pad } from "../domain/model";
import { scopeText } from "../domain/scopes";
import { renderClause } from "../domain/render";
import type { Editor } from "../useEditor";
import { IconButton, dutyCode } from "./common";

export function Outline({ edit }: { edit: Editor }) {
  const { project, focus, index } = edit;
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState(() => new Set(
    project.phases.filter(p => p.id !== focus.phase && p.mechanics.length > 6).map(p => p.id),
  ));
  const active = useRef<HTMLButtonElement>(null);
  const query = search.trim().toLowerCase();
  const visible = project.phases.map(p => p.mechanics.map((m, i) => {
    const c = query && m.clauses.find(c => (c.name + " " + renderClause(c, index) + " " + c.gap).toLowerCase().includes(query));
    if (query && !c && ![caption(m), scopeText(m, project.entities), caption(p), scopeText(p, project.entities)].join(" ").toLowerCase().includes(query)) return null;
    return { m, i, clause: c ? c.id : undefined };
  }).filter(x => !!x));

  useEffect(() => {
    setCollapsed(prev => { const next = new Set(prev); next.delete(focus.phase); return next; });
  }, [focus.phase, focus.mechanic]);
  useEffect(() => {
    const el = active.current;
    if (el && el.closest("nav")!.clientHeight > 0) el.scrollIntoView({ block: "nearest" });
  }, [focus.mechanic, collapsed, edit.drawer]);
  function toggle(id: string) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id); else next.add(id);
    setCollapsed(next);
  }

  return <aside className={"outline" + (edit.drawer === "outline" ? " shown" : "")} aria-label="工程目录">
    <div className="switcher">
      <button onClick={() => edit.open("library")} title="打开工程与示例">
        <span className="duty-badge">{dutyCode(project)}</span>
        <span className="clip">{project.short || project.name || "未命名工程"}</span>
        <ChevronsUpDown/>
      </button>
      <IconButton icon={Settings} label="工程设置" onClick={() => edit.open("project")}/>
      <IconButton icon={X} label="收起目录" className="close-drawer" onClick={() => edit.setDrawer(null)}/>
    </div>
    <div className="search">
      <Search/><input id="search" placeholder="搜索机制或条款" aria-label="搜索机制或条款" value={search}
        onKeyDown={e => { if (e.key === "Escape") { setSearch(""); e.currentTarget.blur(); } }}
        onChange={e => setSearch(e.target.value)}/>
      {search ? <IconButton icon={X} label="清除搜索" onClick={() => setSearch("")}/> : <kbd>/</kbd>}
    </div>
    <div className="row outline-title"><span>机制目录</span><span className="spacer"/>
      <IconButton icon={ListPlus} label="新建阶段" onClick={() => edit.open("addPhase")}/>
    </div>
    <nav className="tree">
      {project.phases.map((p, pi) => {
        const expanded = !!query || !collapsed.has(p.id);
        if (query && !visible[pi].length) return null;
        return <div className="stage" key={p.id}>
          <div className="row">
            <button className="stage-toggle" aria-expanded={expanded} onClick={() => toggle(p.id)}>
              <ChevronDown/><span>P{pi + 1}</span><b className="clip" title={caption(p)}>{caption(p) || "未命名阶段"}</b>
              {!expanded && <small>{p.mechanics.length}</small>}
            </button>
            <IconButton icon={Ellipsis} label={`管理阶段 P${pi + 1}`} onClick={() => {
              if (focus.phase !== p.id) edit.select({ phase: p.id });
              edit.open("phase");
            }}/>
          </div>
          {expanded && visible[pi].map(({ m, i, clause }) => {
            const isActive = m.id === focus.mechanic;
            const issues = edit.issues.filter(item => item.focus.mechanic === m.id);
            const error = issues.some(i => i.level === "阻塞");
            const gap = issues.some(i => i.level === "待核");
            return <button key={m.id} ref={isActive ? active : undefined} className="tree-leaf"
              aria-current={isActive} title={caption(m)} onClick={() => {
                edit.select({ phase: p.id, mechanic: m.id, clause });
                if (query) setSearch("");
              }}>
              <span>{pad(i + 1)}</span><span className="clip">{caption(m) || "未命名机制"}</span>
              {(error || gap) && <i title={error ? "有阻塞项" : "含待核注记"} className={error ? "flag bad" : "flag"}/>}
            </button>;
          })}
          {!p.mechanics.length && <button className="inline-add" onClick={() => {
            edit.select({ phase: p.id }); edit.open("addMechanic");
          }}><Plus/>新建机制</button>}
        </div>;
      })}
      {query && !visible.flat().length && <div className="no-results">没有匹配项</div>}
    </nav>
    <footer>
      <button className="entity-entry" onClick={() => edit.openEntities()}>
        <Boxes/>本副本实体<span className="spacer"/><small>{project.entities?.length ?? 0}</small>
      </button>
      <button className="outline-new" onClick={() => edit.open("addMechanic")}><Plus/>新建机制</button>
      <div className="row">
        <button onClick={() => edit.open("library")}><FolderOpen/>工程与示例</button>
        <button onClick={() => edit.open("help")}><BookOpen/>写作指南</button>
      </div>
    </footer>
  </aside>;
}
