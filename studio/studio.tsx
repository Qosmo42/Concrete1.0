import { useRef, useState, useEffect, useDeferredValue, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  FileText,
  FilePlus2,
  PanelLeft,
  PanelRight,
  FolderOpen,
  Moon,
  Sun,
  Columns2,
  Code2,
  Eye,
  ChevronRight,
  Layers3,
  Plus,
  Minus,
  Languages,
  LoaderCircle,
  X,
  History,
  FileDown,
  Search,
  ScanLine,
} from "lucide-react";
import { type FileTab, type Engines, call, discard, download, openFile } from "./api";
import { sample, render } from "./markdown";
import "./studio.css";
import { Palette } from "./palette";
import { Inspector } from "./inspector";

type View = "source" | "split" | "preview";
type Task = (en: string, zh: string) => string;
const initial: FileTab = {
  id: crypto.randomUUID(),
  key: "",
  text: sample,
  ext: ".md",
  name: "Sampling.md",
};
import { PdfSheet } from "./widgets";
function App() {
  const [zh, lang] = useState(navigator.language.startsWith("zh")),
    [dark, theme] = useState(false);
  const t: Task = (en, cn) => (zh ? cn : en);
  const [tabs, setTabs] = useState([initial]),
    [active, select] = useState(0),
    doc = tabs[active] || initial;
  const [view, setView] = useState<View>(innerWidth < 820 ? "preview" : "split");
  const [left, rail] = useState(innerWidth > 1080),
    [right, panel] = useState(innerWidth > 1080);
  const [zoom, scale] = useState(100),
    [busy, working] = useState(""),
    [error, fail] = useState("");
  const [engines, env] = useState<Engines>();
  useEffect(() => {
    call<Engines>("engines", {})
      .then(env)
      .catch((e) => fail(e.message));
  }, []);
  const [history, log] = useState<string[]>([]);
  const [search, find] = useState(false);
  const [current, mark] = useState(0);
  useEffect(() => {
    const mq = matchMedia("(max-width:1080px)");
    const resize = () => {
      rail(!mq.matches);
      panel(!mq.matches);
      if (innerWidth < 820) setView("preview");
    };
    mq.addEventListener("change", resize);
    return () => mq.removeEventListener("change", resize);
  }, []);
  const [drag, over] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    editor = useRef<HTMLTextAreaElement>(null),
    canvas = useRef<HTMLDivElement>(null);
  const source = useDeferredValue(doc.text || "");
  const markdown = doc.ext === ".md",
    pdf = doc.ext === ".pdf",
    word = doc.ext === ".docx";
  const activeView = markdown ? view : doc.ext === ".tex" ? "source" : "preview";
  const parsed = useMemo(() => render(markdown ? source : ""), [source, markdown]);
  const headings = markdown
    ? parsed.headings
    : pdf
      ? Array.from({ length: doc.info?.page_count || 0 }, (_, i) => ({
          text: t("Page ", "第 ") + (i + 1) + t("", " 页"),
          line: i + 1,
          level: 1,
        }))
      : (doc.info?.blocks || [])
          .filter((r) => r.level)
          .map((r) => ({ text: r.text, level: r.level!, line: r.paragraph }));
  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = doc.name + " · DocxFoundry";
  }, [zh, doc.name]);
  useEffect(() => {
    document.querySelector(".tab.selected")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
  useEffect(() => {
    mark(0);
    canvas.current?.scrollTo(0, 0);
  }, [doc.id]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (tabs.some((f) => f.modified)) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "k") {
          e.preventDefault();
          find(true);
        }
        if (e.key === "o") {
          e.preventDefault();
          input.current?.click();
        }
        if (e.key === "s" && doc.text !== undefined) {
          e.preventDefault();
          save();
        }
      }
      if (e.key === "Escape") {
        find(false);
        over(false);
        if (innerWidth <= 1080) {
          rail(false);
          panel(false);
        }
      }
    };
    window.addEventListener("keydown", press);
    window.addEventListener("beforeunload", before);
    return () => {
      window.removeEventListener("keydown", press);
      window.removeEventListener("beforeunload", before);
    };
  });
  function change(fields: Partial<FileTab>) {
    setTabs((prev) => prev.map((tab, i) => (i === active ? { ...tab, ...fields } : tab)));
  }
  function save() {
    download(new Blob([doc.text || ""], { type: "text/plain;charset=utf-8" }), doc.name);
    change({ modified: false });
  }
  function add(files: FileTab[]) {
    if (files[0]?.ext === ".md" && innerWidth < 820) setView("preview");
    setTabs((prev) => [...prev, ...files]);
    select(tabs.length);
    if (innerWidth <= 1080) rail(false);
  }
  function close(i: number) {
    if (busy) return;
    const f = tabs[i];
    if (f.modified && !confirm(t("Discard unsaved changes?", "放弃未保存的修改？"))) return;
    discard(f.key);
    setTabs(
      tabs.length === 1
        ? [{ ...initial, id: crypto.randomUUID(), name: "Untitled.md", text: "" }]
        : tabs.filter((_, j) => i !== j),
    );
    select(Math.max(0, active - (i <= active ? 1 : 0)));
  }
  async function run(name: string, fn: () => Promise<void>) {
    if (busy) return;
    working(name);
    fail("");
    try {
      await fn();
      log((prev) => [name, ...prev]);
    } catch (e) {
      fail(String(e instanceof Error ? e.message : e));
    } finally {
      working("");
    }
  }
  function open(files: File[]) {
    if (!files.length) return;
    void run(t("Open", "打开") + " · " + files.map((f) => f.name).join(", "), async () => {
      const results = await Promise.allSettled(files.map(openFile));
      const opened: FileTab[] = [],
        errors: string[] = [];
      results.forEach((r, i) => {
        if (r.status === "fulfilled") opened.push(r.value);
        else errors.push(files[i].name + " · " + r.reason.message);
      });
      if (opened.length) add(opened);
      if (errors.length) throw Error(errors.join("\n"));
    });
  }
  function jump(line: number) {
    mark(line);
    document.getElementById("section-" + line)?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (editor.current) {
      const el = editor.current,
        lines = el.value.split("\n");
      const pos = lines.slice(0, line).reduce((p, s) => p + s.length + 1, 0);
      el.focus();
      el.setSelectionRange(pos, pos);
      el.scrollTop = Math.max(0, (el.scrollHeight * line) / lines.length - 24);
    }
    if (innerWidth <= 1080) rail(false);
  }
  const actions = !search
    ? []
    : [
        { label: t("Open a local file", "打开文件"), run: () => input.current?.click() },
        {
          label: t("Toggle export panel", "切换导出面板"),
          run: () => {
            panel(!right);
            if (innerWidth <= 1080) rail(false);
          },
        },
        { label: t("Toggle theme", "切换主题"), run: () => theme(!dark) },
        ...(doc.text !== undefined ? [{ label: t("Save source", "保存源文件"), run: save }] : []),
        ...(markdown
          ? (["source", "split", "preview"] as const).map((v, i) => ({
              label: t(["Source", "Split view", "Preview"][i], ["源文件", "分栏", "预览"][i]),
              run: () => setView(v),
            }))
          : []),
        ...headings.map((h) => ({ label: h.text, run: () => jump(h.line) })),
        ...tabs.map((tab, i) => ({ label: tab.name, run: () => select(i) })),
      ];
  return (
    <div
      className={"app" + (dark ? " dark" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        over(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) over(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        over(false);
        open(Array.from(e.dataTransfer.files));
      }}
    >
      <header>
        <div className="logo">
          <Layers3 />
          DocxFoundry <span>STUDIO</span>
        </div>
        <button onClick={() => input.current?.click()} title="Ctrl+O">
          <FolderOpen />
          <b>{t("Open", "打开")}</b>
        </button>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept=".md,.tex,.docx,.pdf"
          onChange={(e) => {
            open(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
        <button
          disabled={!!busy}
          title={t("New manuscript", "新建文稿")}
          onClick={() => {
            add([
              {
                name: "Untitled-" + tabs.length + ".md",
                ext: ".md",
                id: crypto.randomUUID(),
                key: "",
                text: "",
              },
            ]);
            setView(innerWidth < 820 ? "source" : "split");
          }}
        >
          <FilePlus2 />
          <b>{t("New", "新建")}</b>
        </button>
        <div className="grow" />
        <button className="find" title="Ctrl+K" onClick={() => find(true)}>
          <Search />
          Ctrl K
        </button>
        <button onClick={() => lang(!zh)}>
          <Languages />
          {zh ? "EN" : "ZH"}
        </button>
        <button title={t("Theme", "主题")} onClick={() => theme(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </button>
        {doc.text !== undefined && (
          <button className="save" title="Ctrl+S" onClick={save}>
            <FileDown />
            <b>
              {t("Save", "保存")} {doc.ext.slice(1).toUpperCase()}
            </b>
          </button>
        )}
      </header>
      <div className="tools">
        <button
          className={left ? "active" : ""}
          title={t("Outline", "大纲")}
          onClick={() => {
            rail(!left);
            if (innerWidth <= 1080) panel(false);
          }}
        >
          <PanelLeft />
        </button>
        <div className="tabs">
          {tabs.map((f, i) => (
            <div className={"tab " + (i === active ? "selected" : "")} key={f.id}>
              <button onClick={() => select(i)}>
                <FileText />
                {f.modified ? "• " : ""}
                {f.name}
              </button>
              <button title={t("Close", "关闭")} onClick={() => close(i)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
        {markdown && (
          <div className="group">
            {(
              [
                ["source", Code2, t("Source", "源码")],
                ["split", Columns2, t("Split", "分栏")],
                ["preview", Eye, t("Preview", "预览")],
              ] as const
            ).map(([v, Icon, label]) => (
              <button
                key={v}
                className={view === v ? "active" : ""}
                title={label}
                onClick={() => {
                  setView(v);
                  if (innerWidth <= 1080) {
                    panel(false);
                    rail(false);
                  }
                }}
              >
                <Icon />
                <b>{label}</b>
              </button>
            ))}
          </div>
        )}
        <button
          title={t("Inspector", "检查器")}
          className={right ? "active" : ""}
          onClick={() => {
            panel(!right);
            if (innerWidth <= 1080) rail(false);
          }}
        >
          <PanelRight />
        </button>
      </div>
      <main>
        {left && (
          <aside className="rail">
            <h4>
              <BookOpen />
              {t("Outline", "文稿大纲")}
              <small>{headings.length}</small>
            </h4>
            <nav>
              {headings.map((h) => (
                <button
                  key={h.line}
                  className={current === h.line ? "active" : ""}
                  style={{ paddingLeft: 10 + Math.max(0, h.level - 1) * 12 }}
                  title={h.text}
                  onClick={() => jump(h.line)}
                >
                  <ChevronRight />
                  {h.text}
                </button>
              ))}
            </nav>
            {word && (
              <>
                <h4>
                  <ScanLine />
                  {t("Objects", "文档对象")}
                </h4>
                {Object.entries(doc.info?.objects || {})
                  .filter(([, n]) => n)
                  .map(([name, n]) => (
                    <p key={name}>
                      {name} · {n}
                    </p>
                  ))}
              </>
            )}
            <div className="railbottom">
              <h4>
                <History />
                {t("Activity", "操作记录")}
              </h4>
              {history.length ? (
                history.map((h, i) => <p key={i}>{h}</p>)
              ) : (
                <p>{t("Drop a manuscript here or open a local file.", "拖入文稿或打开本地文件。")}</p>
              )}
            </div>
          </aside>
        )}
        <div className={"workspace " + activeView}>
          {activeView !== "preview" && (
            <section className="sourcePane">
              <div className="bar">
                <Code2 />
                {doc.ext === ".tex" ? "LaTeX" : "Markdown"}
                <span>UTF-8</span>
              </div>
              <textarea
                key={doc.id}
                ref={editor}
                aria-label="Source"
                spellCheck={false}
                value={doc.text}
                placeholder={t("# Start writing", "# 开始写作")}
                onChange={(e) => change({ text: e.target.value, modified: true })}
              />
            </section>
          )}
          {activeView !== "source" && (
            <section className="previewPane">
              <div className="bar">
                <Eye />
                {word ? t("Reading view", "正文视图") : t("Preview", "预览")}
                <span />
                <button title="−" onClick={() => scale(Math.max(50, zoom - 10))}>
                  <Minus />
                </button>
                <button onClick={() => scale(100)}>{zoom}%</button>
                <button title="+" onClick={() => scale(Math.min(250, zoom + 10))}>
                  <Plus />
                </button>
              </div>
              <div className="canvas" ref={canvas}>
                <div className="paper" style={{ zoom: zoom / 100 }}>
                  {markdown ? (
                    <article dangerouslySetInnerHTML={{ __html: parsed.html }} />
                  ) : pdf ? (
                    headings.map((h) => <PdfSheet key={doc.key + h.line} id={doc.key} page={h.line} />)
                  ) : (
                    <article>
                      {doc.info?.blocks?.map((b) =>
                        b.level ? (
                          <h2 key={b.paragraph} id={"section-" + b.paragraph}>
                            {b.text}
                          </h2>
                        ) : (
                          <p key={b.paragraph}>{b.text}</p>
                        ),
                      )}
                    </article>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
        {tabs.map((file, i) => (
          <Inspector
            engines={engines}
            key={file.id}
            visible={right && i === active}
            busy={busy}
            doc={file}
            t={t}
            zh={zh}
            run={run}
            fail={fail}
            jump={jump}
          />
        ))}
      </main>
      {search && <Palette actions={actions} close={() => find(false)} t={t} />}
      {error && (
        <div role="alert">
          {error}
          <button onClick={() => fail("")}>
            <X />
          </button>
        </div>
      )}
      <footer>
        {busy ? (
          <>
            <LoaderCircle className="spin" />
            {busy}
          </>
        ) : (
          <>
            <i />
            {t("Local session", "本地会话")}
          </>
        )}
        <span />
        {doc.text !== undefined
          ? doc.text.length + " " + t("characters", "字符")
          : pdf
            ? headings.length + " " + t("pages", "页")
            : t("Document structure", "文稿结构")}
        <b>
          {t("Headings", "标题")} · {headings.length}
        </b>
      </footer>
      {drag && (
        <div className="drop">
          <FolderOpen />
          {t("Drop to open", "松开以打开文件")}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
