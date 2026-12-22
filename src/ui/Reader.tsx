import { useEffect, useLayoutEffect, useRef, useState, useMemo, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, BookOpenText, Clipboard, FilePlus2, Grip, GripHorizontal, Highlighter,
  ListPlus, LocateFixed, Maximize2, Minimize2, Minus, MinusSquare, PanelTop, Pencil, Plus, Search, SquareArrowOutUpRight, Trash2, X } from "lucide-react";
import { attribution, excerptAt, mechanismLine, searchOffsets } from "../domain/materials";
import { propose } from "../domain/phrases";
import { key, locate, type Clause, type Material } from "../domain/model";
import { newClause } from "../domain/templates";
import type { Editor } from "../useEditor";
import { IconButton } from "./common";
import { ProposalDialog } from "./ProposalDialog";
import { ReaderText } from "./ReaderText";
import { MaterialForm } from "./MaterialForm";
import { clamp, prefsKey, type ReaderState } from "./useReader";

type Props = { edit: Editor; reader: ReaderState };

function ReaderDrag({ reader, kind }: { reader: ReaderState; kind: "height" | "size" | "move" }) {
  const { height, rect, maxHeight, update } = reader;
  const start = useRef<{ x: number; y: number; w: number; h: number; l: number; t: number }>(null);
  function shift(dx: number, dy: number, origin = { w: rect.width, h: kind === "height" ? height : rect.height, l: rect.left, t: rect.top }) {
    if (kind === "height") update({ height: clamp(origin.h + dy, 168, maxHeight) });
    if (kind === "move") update({ left: clamp(origin.l + dx, 8, innerWidth - origin.w - 8), top: clamp(origin.t + dy, 64, innerHeight - origin.h - 8) });
    if (kind === "size") update({ width: clamp(origin.w + dx, 380, innerWidth - origin.l - 8), floatHeight: clamp(origin.h + dy, 164, innerHeight - origin.t - 8) });
  }
  function down(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, w: rect.width, h: kind === "height" ? height : rect.height, l: rect.left, t: rect.top };
  }
  const label = kind === "height" ? "调整资料窗高度" : kind === "move" ? "移动资料窗" : "调整资料窗大小";
  return <button type="button" className={"reader-handle " + kind} title={label + " · 可拖动或使用方向键"} aria-label={label}
    onPointerDown={down} onLostPointerCapture={() => { start.current = null; }}
    onPointerMove={e => { const o = start.current; if (o && e.currentTarget.hasPointerCapture(e.pointerId)) shift(e.clientX - o.x, e.clientY - o.y, o); }}
    onKeyDown={e => {
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      const step = e.shiftKey ? 40 : 12;
      shift(e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
    }}>
    {kind === "height" ? <GripHorizontal/> : <Grip/>}
  </button>;
}

function QuoteActions({ edit, reader }: Props) {
  const { quote, setQuote } = reader;
  const [review, show] = useState(false);
  const proposals = useMemo(() => quote ? propose(quote) : [], [quote]);
  if (!quote) return null;
  function keep(asClause: boolean, suggested?: Clause[]) {
    if (!quote) return;
    const saved = edit.change((p, f) => {
      const { mechanic, clause } = locate(p, f);
      if (asClause && mechanic) {
        const rows = suggested
          ? suggested.map(c => ({ ...structuredClone(c), id: key() }))
          : [newClause("text", "原文摘录")];
        if (!suggested) rows[0].values.text = quote.text;
        for (const row of rows) row.evidence = attribution(quote);
        const i = mechanic.clauses.findIndex(row => row.id === f.clause);
        mechanic.clauses.splice(i + 1, 0, ...rows);
        f.clause = rows[0].id;
      } else if (clause) {
        clause.evidence = [clause.evidence, attribution(quote) + "\n" + quote.text].filter(Boolean).join("\n\n");
      }
    });
    if (!saved) return;
    reader.maximize(false);
    edit.setMode("编写");
    edit.setPanel(asClause ? "属性" : "注记");
    if (reader.small) edit.setDrawer("details");
    show(false);
    edit.setNotice(suggested ? `已插入 ${suggested.length} 条，请核对原文并补全缺项` : asClause ? "已插入原文条款" : "已摘录至条款依据");
    setQuote(undefined);
    window.getSelection()?.removeAllRanges();
  }
  return <div className="row excerpts">
    <span className="clip" title={quote.text.slice(0, 300)}>已选 {quote.text.length} 字</span>
    <span className="spacer"/>
    {!!proposals.length && <button className="extract-action" disabled={!edit.mechanic} onClick={() => show(true)}>
      <ListPlus/>提取参数
    </button>}
    {review && !!proposals.length && <ProposalDialog quote={quote} proposals={proposals} index={edit.index}
      close={() => show(false)} insert={rows => keep(true, rows)}/>}
    <button disabled={!edit.mechanic} onClick={() => edit.open("fromExcerpt")} title="按选文查找通用实例，不改动资料或条款"><Search/>查实例</button>
    <button disabled={!edit.clause} onClick={() => keep(false)}><Highlighter/>摘作依据</button>
    <button disabled={!edit.mechanic} onClick={() => keep(true)}><FilePlus2/>建原文条款</button>
    <IconButton label="清除选文" icon={X} onClick={() => { setQuote(undefined); window.getSelection()?.removeAllRanges(); }}/>
  </div>;
}

function ReaderPaper({ edit, reader, item }: Props & { item: Material }) {
  const { view, update, full, setQuote, temporary, setTemporary } = reader;
  const body = useMemo(() => item.text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), [item.text]);
  const [searching, search] = useState(false);
  const [query, setQuery] = useState("");
  const [which, setWhich] = useState(0);
  const offsets = useMemo(() => searchOffsets(body, query), [body, query]);
  const active = Math.min(which, Math.max(0, offsets.length - 1));
  const match = offsets[active];
  const paper = useRef<HTMLPreElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const progress = useRef<number | undefined>(undefined);
  const key = prefsKey(edit.id) + ":pos:" + item.id;
  const [revision, jump] = useState(0);
  const [percent, report] = useState(0);
  const [following, follow] = useState(false);

  function moveToMechanic() {
    const title = edit.mechanic?.title.trim();
    const pos = title && mechanismLine(body, title);
    if (!title || typeof pos !== "number") {
      edit.setNotice("资料中未找到当前机制名");
      return;
    }
    setQuery(title);
    setWhich(searchOffsets(body, title).indexOf(pos));
    jump(n => n + 1);
  }
  function changeQuery(s: string) {
    follow(false);
    setQuery(s);
    setWhich(0);
  }
  function move(step: number) {
    if (!offsets.length) return;
    setWhich((active + step + offsets.length) % offsets.length);
    jump(n => n + 1);
  }
  useEffect(() => {
    if (following && reader.open) moveToMechanic();
  }, [reader.open, following, edit.mechanic?.id]);
  useLayoutEffect(() => {
    const sheet = paper.current;
    if (progress.current === undefined) {
      try { progress.current = clamp(Number(localStorage.getItem(key)) || 0, 0, 1); }
      catch { progress.current = 0; setTemporary(true); }
    }
    if (!sheet || !reader.open) return;
    sheet.scrollTop = progress.current * (sheet.scrollHeight - sheet.clientHeight);
  }, [reader.open, full, reader.floating, view.zoom, key, setTemporary]);
  useLayoutEffect(() => {
    const sheet = paper.current;
    const mark = sheet?.querySelector("mark");
    if (!reader.open || !sheet || !mark) return;
    sheet.scrollTop += mark.getBoundingClientRect().top - sheet.getBoundingClientRect().top - 10;
  }, [body, match, query, revision]);
  useLayoutEffect(() => { if (searching) searchBox.current?.focus(); }, [searching]);

  function onScroll() {
    const sheet = paper.current;
    if (!reader.open || !sheet?.clientHeight) return;
    const ratio = sheet.scrollTop / Math.max(sheet.scrollHeight - sheet.clientHeight, 1);
    progress.current = ratio;
    report(Math.round(ratio * 100));
    if (temporary) return;
    try { localStorage.setItem(key, String(ratio)); }
    catch { setTemporary(true); }
  }

  useEffect(() => {
    if (!reader.open) return;
    const capture = () => {
      const sel = window.getSelection();
      if (!sel?.rangeCount || sel.isCollapsed || !paper.current) return;
      const range = sel.getRangeAt(0);
      if (!paper.current.contains(range.commonAncestorContainer)) return;
      const prefix = document.createRange();
      prefix.selectNodeContents(paper.current);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length;
      setQuote(excerptAt(item, body, start, start + range.toString().length));
    };
    document.addEventListener("selectionchange", capture);
    return () => document.removeEventListener("selectionchange", capture);
  }, [reader.open, body, item.id, item.title, setQuote]);

  const adjust = (delta: number) => update({ zoom: delta === 0 ? 100 : clamp(view.zoom + delta, 75, 200) });
  useEffect(() => {
    const node = paper.current;
    if (!node || !reader.open) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.deltaY) return;
      e.preventDefault();
      adjust(e.deltaY < 0 ? 5 : -5);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [view.zoom, reader.open]);
  return <>
    <div className="row reader-controls">
      {searching ? <>
        <input id="reading-query" maxLength={512} ref={searchBox} aria-label="查找资料" value={query} placeholder="在当前资料中查找"
          onChange={e => changeQuery(e.target.value)}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
            if (e.key === "Escape") { e.stopPropagation(); search(false); changeQuery(""); }
          }}/>
        <span aria-live="polite">{offsets.length ? active + 1 : 0} / {offsets.length}</span>
        <IconButton label="上一个匹配" icon={ArrowUp} disabled={!offsets.length} onClick={() => move(-1)}/>
        <IconButton label="下一个匹配" icon={ArrowDown} disabled={!offsets.length} onClick={() => move(1)}/>
        <IconButton label="结束查找" icon={X} onClick={() => { search(false); changeQuery(""); }}/>
      </> : <>
        <IconButton label="查找资料内容" icon={Search} onClick={() => search(true)}/>
        <button disabled={!edit.mechanic} onClick={moveToMechanic} aria-label="定位本机制" title="查找当前机制名"><LocateFixed/>本机制</button>
        <label className="follow"><input type="checkbox" checked={following} onChange={e => follow(e.target.checked)}/>跟随</label>
        <span className="spacer"/>
        <small className="reader-hint">选中文字可填入属性或摘作依据</small>
        <small title="阅读进度" className="progress">{percent}%</small>
        <IconButton label="缩小资料字号" icon={Minus} disabled={view.zoom <= 75} onClick={() => adjust(-5)}/>
        <button className="zoom-value" aria-label={"恢复资料字号 · " + view.zoom + "%"} title="恢复资料字号 · Ctrl + 滚轮可缩放正文" onClick={() => adjust(0)}>{view.zoom}%</button>
        <IconButton label="放大资料字号" icon={Plus} disabled={view.zoom >= 200} onClick={() => adjust(5)}/>
      </>}
    </div>
    <pre className="reader-paper" tabIndex={0} aria-label="对照资料正文" role="region" ref={paper}
      onScroll={onScroll}
      onKeyDown={e => {
        if (!e.ctrlKey && !e.metaKey) return;
        if (["+", "=", "-", "0"].includes(e.key)) {
          e.preventDefault();
          adjust(e.key === "0" ? 0 : e.key === "-" ? -5 : 5);
        }
        if (e.key.toLowerCase() === "f") {
          e.preventDefault(); search(true); searchBox.current?.focus();
        }
      }}>
      <ReaderText body={body} match={match} length={query.length}/>
    </pre>
    <QuoteActions reader={reader} edit={edit}/>
  </>;
}

export function Reader({ edit, reader }: Props) {
  const { choices, source, update, full, floating, maximize, small } = reader;
  const [form, setForm] = useState<{ existing?: Material; initial?: File }>();
  const personal = source && !source.id.startsWith("#");
  function remove() {
    if (!source || !personal) return;
    edit.confirm({ title: "移除对照资料？", detail: `仅从当前工程移除「${source.title}」。已摘录的文字会保留，可撤销。`,
      accept: () => edit.change(p => { p.materials = p.materials?.filter(item => item.id !== source.id); }),
    });
  }
  async function downloadCopy() {
    if (!source) return;
    try {
      await navigator.clipboard.writeText(source.text);
      edit.setNotice("已复制资料全文");
    } catch {
      edit.setNotice("复制失败，可在资料窗选择文字后按 Ctrl+C");
    }
  }
  return <section aria-label="资料对照窗" className={"reader " + (full ? "maximized" : floating ? "floating" : "docked")}
    hidden={!reader.open} style={floating ? reader.rect : undefined}
    onDragOver={e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
    onDrop={e => {
      e.preventDefault();
      if (e.dataTransfer.files.length > 1) { edit.setNotice("请每次拖入一份资料"); return; }
      if (e.dataTransfer.files[0]) setForm({ initial: e.dataTransfer.files[0] });
    }}>
    <div className="row reader-title">
      {floating ? <ReaderDrag reader={reader} kind="move"/> : <BookOpenText/>}
      {source ? <select aria-label="选择对照资料" value={source.id} onChange={e => update({ source: e.target.value })}>
        {choices.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
      </select> : <b>对照资料</b>}
      {reader.temporary && <span className="gold" title="当前阅读位置仅在本次打开期间保留">临时</span>}
      <span className="spacer"/>
      <button className="add-material" aria-label="添加对照资料" title="粘贴或打开文本" onClick={() => setForm({})}>
        <Plus/><span>添加对照资料</span>
      </button>
      {personal && <IconButton label="编辑对照资料" icon={Pencil} onClick={() => setForm({ existing: source })}/>}
      {personal && <IconButton label="移除对照资料" icon={Trash2} onClick={remove}/>}
      {source && <IconButton label="复制资料全文" className="copy-reading" icon={Clipboard} onClick={downloadCopy}/>}
      {!small && !full && <IconButton label={floating ? "停靠资料窗" : "浮动资料窗"} icon={floating ? PanelTop : SquareArrowOutUpRight}
        onClick={() => update({ floating: !floating })}/>}
      <IconButton label={full ? "还原资料窗" : "最大化资料窗"} icon={full ? Minimize2 : Maximize2} onClick={() => maximize(!full)}/>
      <IconButton label="最小化资料窗" icon={MinusSquare} onClick={reader.toggle}/>
    </div>
    {source ? <ReaderPaper key={source.id} edit={edit} reader={reader} item={source}/> :
      <div className="reader-empty">
        <button className="accent soft" onClick={() => setForm({})}><Plus/>粘贴或打开文本</button>
        <small>也可拖入 TXT 或 Markdown。选择文字可填入参数或摘作依据。</small>
      </div>}
    {!full && <ReaderDrag reader={reader} kind={floating ? "size" : "height"}/>}
    {form && <MaterialForm {...form} edit={edit} close={() => setForm(undefined)} show={id => update({ source: id })}/>}
  </section>;
}
