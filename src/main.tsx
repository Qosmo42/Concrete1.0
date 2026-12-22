import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertTriangle, BookOpenText, CheckCheck, Download, Eye, ListChecks, Menu, PenLine, Redo2,
  Save, Undo2, X,
} from "lucide-react";
import { useEditor, type Editor, type Mode } from "./useEditor";
import { Canvas } from "./ui/Canvas";
import { Inspector } from "./ui/Inspector";
import { LegacyParameters } from "./ui/LegacyParameters";
import { Reader } from "./ui/Reader";
import { useReader } from "./ui/useReader";
import { Outline } from "./ui/Outline";
import { Preview, Review } from "./ui/Review";
import { Dialogs } from "./ui/Tools";
import { focusAfterUpdate, IconButton, Logo } from "./ui/common";
import "./styles/base.css";
import "./styles/editor.css";
import "./styles/dialogs.css";
import "./styles/responsive.css";
import "./styles/reader.css";
import "./styles/parameters.css";
import "./styles/reuse.css";
import "./styles/instances.css";
import "./styles/concepts.css";

const tabs = { "编写": PenLine, "全文预览": Eye, "审校": ListChecks };
function App() {
  const edit = useEditor();
  return <Workbench key={edit.id} edit={edit}/>;
}

function Workbench({ edit }: { edit: Editor }) {
  const reader = useReader(edit);
  const count = edit.issues.filter(i => i.level !== "提示").length;
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (edit.dialog || edit.confirmation || e.isComposing || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest("dialog")) return;
      const control = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (e.altKey && !control && key === "r") {
        e.preventDefault();
        reader.toggle();
        return;
      }
      if (key === "escape" && reader.full) {
        reader.maximize(false);
        return;
      }
      if (control && key === "s") {
        e.preventDefault();
        edit.saveFile();
      }
      if (control && (key === "z" || key === "y")) {
        if (document.activeElement?.matches("#search, .reader input")) return;
        e.preventDefault();
        edit.travel(key === "y" || e.shiftKey ? "future" : "past");
      }
      if (e.target instanceof HTMLElement && e.target.matches("input, textarea, select")) return;
      if (key === "escape") edit.setDrawer(null);
      if (key === "/" && !control && !reader.full) {
        e.preventDefault();
        focusAfterUpdate("search", () => {
          if (matchMedia("(max-width: 760px)").matches) edit.setDrawer("outline");
        });
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });

  return <div style={reader.style} className={"app" + (reader.docked ? " reading-docked" : reader.full ? " reading-full" : "")}>
    <header className="topbar" inert={reader.full}>
      <div className="brand">
        <IconButton label="打开目录" icon={Menu} onClick={() => edit.setDrawer("outline")}/>
        <Logo/><span>机制工坊</span><button className="version" onClick={() => edit.open("help")}>v0.2</button>
      </div>
      <nav className="tabs" aria-label="工作模式">
        {(Object.keys(tabs) as Mode[]).map(tab => {
          const Icon = tabs[tab];
          return <button key={tab} aria-pressed={edit.mode === tab} onClick={() => { edit.setMode(tab); edit.setDrawer(null); }}>
            <Icon/>{tab}{tab === "审校" && !!count && <span>{count}</span>}
          </button>;
        })}
      </nav>
      <div className="top-actions">
        <button className="read-toggle" aria-label="资料对照" aria-pressed={reader.open} aria-keyshortcuts="Alt+R"
          title={(reader.open ? "最小化" : "展开") + "资料窗 (Alt+R)"} onClick={reader.toggle}>
          <BookOpenText/><span>资料对照</span>
        </button>
        <span className={edit.stored ? "save-state" : "save-state danger"}>{edit.stored ? <CheckCheck/> : <AlertTriangle/>}{edit.stored ? "本地已保存" : "未保存"}</span>
        <IconButton icon={Undo2} label="撤销 (Ctrl+Z)" disabled={!edit.undo} onClick={() => edit.travel("past")}/>
        <IconButton icon={Redo2} label="重做 (Ctrl+Shift+Z)" disabled={!edit.redo} onClick={() => edit.travel("future")}/>
        <div className="divider"/>
        <IconButton icon={Save} label="下载工程 (Ctrl+S)" onClick={edit.saveFile}/>
        <button className="accent export" onClick={() => edit.open("export")}><Download/>导出</button>
      </div>
    </header>
    {edit.warning && <div className="warning" role="alert">{edit.warning}<IconButton icon={X} label="关闭提示" onClick={() => edit.setWarning("")}/></div>}
    <LegacyParameters edit={edit}/>
    <div className="workspace">
      {edit.drawer && <button className={"backdrop " + edit.drawer} onClick={() => edit.setDrawer(null)} aria-label="关闭侧栏"/>}
      <Outline edit={edit}/>
      <Reader reader={reader} edit={edit}/>
      {edit.mode === "编写" ? <>
        <Canvas edit={edit}/><Inspector key={edit.focus.clause} edit={edit} quote={reader.quote}/>
      </> : edit.mode === "全文预览" ? <Preview edit={edit}/> : <Review edit={edit}/>}
    </div>
    <Dialogs edit={edit} excerpt={reader.quote}/>
    <div role="status" className={edit.notice ? "notice visible" : "notice"}>{edit.notice}</div>
  </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
