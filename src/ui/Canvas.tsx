import { useEffect, useRef, useState } from "react";
import {
  ArrowDown, ArrowUp, Check, Copy, Ellipsis, FileInput, GraduationCap, PenLine, Plus,
  Trash2, ListOrdered, ChevronDown, ChevronRight, ArrowRightLeft, Pencil, CircleAlert,
} from "lucide-react";
import { caption, key, locate, move, pad, type Clause } from "../domain/model";
import { scopeText } from "../domain/scopes";
import { dependencies } from "../domain/checks";
import { renderClause } from "../domain/render";
import { templates } from "../domain/templates";
import type { Editor } from "../useEditor";
import { IconButton, symbols, dutyCode } from "./common";
import { Sky } from "./Sky";
import { FlaskConical, LibraryBig, LocateFixed, SlidersHorizontal } from "lucide-react";
import { Timeline } from "./Probes";

function Actions({ edit, c, i }: { edit: Editor; c: Clause; i: number }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const { mechanic } = edit;
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!anchor.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  function shift(diff: number) {
    edit.change((p, f) => {
      move(locate(p, f).mechanic!.clauses, i, diff);
      f.clause = c.id;
    });
  }
  function copy() {
    edit.change((p, f) => {
      const duplicate = structuredClone(c);
      duplicate.id = key();
      duplicate.name += "（副本）";
      locate(p, f).mechanic!.clauses.splice(i + 1, 0, duplicate);
      f.clause = duplicate.id;
    });
    edit.setPanel("属性");
  }
  function remove() {
    const count = [...edit.index.values()].filter(r => dependencies(r.c).includes(c.id)).length;
    edit.confirm({
      title: `删除「${c.name}」？`, detail: count ? `另有 ${count} 条引用会失效。重新指定前将阻止导出候选包。` : "可以通过撤销恢复此条款。",
      accept: () => edit.change((p, f) => {
        const list = locate(p, f).mechanic!.clauses;
        list.splice(i, 1);
        if (f.clause === c.id) f.clause = list.at(Math.min(i, list.length - 1))?.id ?? "";
      }),
    });
  }
  return <div className="actions" ref={anchor} onClick={e => e.stopPropagation()}>
    <IconButton label="条款操作" icon={Ellipsis} aria-expanded={open} onClick={() => setOpen(!open)}/>
    {open && <div className={"menu" + ((anchor.current?.getBoundingClientRect().bottom ?? 0) > window.innerHeight - 235 ? " above" : "")}
      onClick={() => setOpen(false)}>
      <button disabled={!i} onClick={() => shift(-1)}><ArrowUp/>上移</button>
      <button disabled={i + 1 === mechanic?.clauses.length} onClick={() => shift(1)}><ArrowDown/>下移</button>
      <button onClick={copy}><Copy/>复制条款</button>
      <button onClick={() => { edit.select(edit.index.get(c.id)!.focus); edit.open("templates"); }}><Plus/>在下方插入</button>
      <button className="danger" onClick={remove}><Trash2/>删除条款</button>
    </div>}
  </div>;
}

function revealSelected(canvas: HTMLElement, center = false) {
  const selected = canvas.querySelector<HTMLElement>(".clause.chosen");
  if (!selected) return;
  const box = canvas.getBoundingClientRect();
  const inset = parseFloat(getComputedStyle(canvas).scrollPaddingTop) || 0;
  const { top, height } = selected.getBoundingClientRect();
  const below = top > box.bottom - 96;
  if (!center && !below && top >= box.top + inset) return;
  const fits = height <= box.height - inset;
  selected.scrollIntoView({ block: fits && (center || below) ? "center" : "start" });
}

export function Canvas({ edit }: { edit: Editor }) {
  const { project, phase, mechanic, clause, index, focus } = edit;
  const ref = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const locateSelection = () => ref.current && revealSelected(ref.current, true);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.scrollTop = 0;
  }, [mechanic?.id]);
  useEffect(() => {
    const canvas = ref.current;
    if (!clause || !canvas) return;
    const reveal = () => revealSelected(canvas);
    reveal();
    const changed = new ResizeObserver(reveal);
    changed.observe(canvas);
    return () => changed.disconnect();
  }, [clause?.id]);
  if (!mechanic) return <main className="empty-pane"><ListOrdered/><p>{phase.title} 还没有机制</p>
    <button className="accent" onClick={() => edit.open("addMechanic")}><Plus/>新建机制</button></main>;
  const phaseScope = scopeText(phase, project.entities);
  const scope = scopeText(mechanic, project.entities);
  const issues = edit.issues.filter(i => i.focus.mechanic === mechanic.id);
  const blocked = issues.some(i => i.level === "阻塞");
  const gaps = issues.some(i => i.level === "待核");
  return <main className="writing">
    <div className="workpage writing-head">
      <div className="crumbs">
        <button onClick={() => edit.open("library")}>{dutyCode(project)}</button><ChevronRight/>
        <button onClick={() => edit.open("phase")} className="clip">P{project.phases.indexOf(phase) + 1} · {caption(phase)}</button><ChevronRight/>
        <span>机制 {pad(phase.mechanics.indexOf(mechanic) + 1)}{mechanic.originalLabel && " · 原 " + mechanic.originalLabel}</span>
        <span className="spacer"/>
        {clause && <IconButton className="locate-selection" icon={LocateFixed} label="定位选中条款" onClick={locateSelection}/>}
        <button className="quiet reuse-entry" aria-label="跨副本复用" title="跨副本复用" onClick={() => edit.open("reuse")}><LibraryBig/><span>跨副本复用</span></button>
        <button className="quiet" aria-label="粘贴原文" title="粘贴原文" onClick={() => edit.open("paste")}><FileInput/><span>粘贴原文</span></button>
        <button className="accent soft" onClick={() => edit.open("templates")}><Plus/>添加条款</button>
      </div>
    </div>
    <div ref={ref} className="canvas">
      <div className="workpage">
        <section className="hero">
          <Sky/>
          <div className="hero-info">
            <div className="hero-kicker"><span/> {project.type === "ultimate" ? "绝境战" : project.type === "raid" ? "零式" : "歼殛战"}　/　{project.short}</div>
            <h1><button title="编辑机制信息" onClick={() => edit.open("mechanic")}>{mechanic.title || "未命名机制"}<Pencil/></button></h1>
            <div className="hero-meta"><span>{mechanic.clauses.length} 条效果</span><i/>
              <button className={blocked ? "danger" : gaps ? "gold" : "good"} onClick={() => edit.setMode("审校")}>
                {blocked || gaps ? <CircleAlert/> : <Check/>}{blocked ? "需要修正" : gaps ? "含待核项" : "结构通过"}
              </button>
            </div>
          </div>
          <IconButton icon={Ellipsis} label="管理机制" onClick={() => edit.open("mechanic")}/>
        </section>
        {phaseScope && <p className="scope"><b>本阶段　</b>{phaseScope}</p>}
        {scope && <p className="scope">{scope} {mechanic.scopeRules && <button className="link" onClick={() => edit.open("mechanic")}><Pencil/>调整总句</button>}</p>}
        <div className="toolbar">
          <h2>效果条款</h2>
          <IconButton icon={compact ? ChevronRight : ChevronDown} label={compact ? "展开正文" : "折叠正文"} onClick={() => setCompact(!compact)}/>
          <div className="spacer"/>
          {mechanic.clauses.some(c => c.kind !== "text") && <button className="lesson" onClick={() => edit.open("tuning")}><SlidersHorizontal/>整组调整</button>}
          <button className="lesson instance-entry" onClick={() => edit.open("instances")}><LibraryBig/>通用实例</button>
          {(mechanic.cases.length > 0 || mechanic.clauses.some(c => c.kind === "count")) &&
            <button className="lesson lab-link" onClick={() => edit.open("cases")}><FlaskConical/>人数试算</button>}
          <button className="lesson" onClick={() => edit.open("lesson")}><GraduationCap/>{mechanic.question ? "判读练习" : "添加判例"}</button>
        </div>
        <div className="clause-list">
          {mechanic.clauses.map((c, i) => {
            const chosen = clause?.id === c.id;
            const Symbol = symbols[c.kind];
            const problems = issues.filter(issue => issue.focus.clause === c.id);
            const hasError = problems.some(issue => issue.level === "阻塞");
            const issue = hasError || problems.some(issue => issue.level === "待核");
            const pos = { ...focus, clause: c.id };
            return <article className={`clause${chosen ? " chosen" : ""}`} key={c.id} data-kind={c.kind}
              onClick={() => edit.select(pos, true)}>
              <div className="clause-index">{pad(i + 1)}</div>
              <div className="clause-main">
                <div className="row">
                  <span className="kind"><Symbol/>{templates[c.kind].title}</span>
                  <button className="clause-name" aria-pressed={chosen} onClick={e => {
                    e.stopPropagation(); edit.select(pos, true);
                  }}>{c.name || "未命名条款"}</button>
                  {issue && <button title="查看条款问题" className={hasError ? "danger" : "gold"} onClick={e => {
                    e.stopPropagation(); edit.select(pos, true, hasError ? "属性" : "注记");
                  }}><CircleAlert/></button>}
                  <span className="spacer"/>
                  {chosen && <PenLine className="editing"/>}
                  <Actions edit={edit} i={i} c={c}/>
                </div>
                {(!compact || chosen) && <p className="clause-body">{renderClause(c, index)}</p>}
                {chosen && c.kind === "repeat" && <Timeline clause={c}/>}
              </div>
            </article>;
          })}
        </div>
        {!mechanic.clauses.length && <button className="blank" onClick={() => edit.open("templates")}>
          <Plus/>从第一条效果开始
        </button>}
        <div className="canvas-note"><ArrowRightLeft/>编号用于引用，实际结算顺序由触发时点决定。</div>
      </div>
    </div>
  </main>;
}
