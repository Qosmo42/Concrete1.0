import { useState } from "react";
import { CheckCircle2, ChevronRight, Clipboard, ListChecks, PenLine, ShieldCheck } from "lucide-react";
import { documentView, markdown } from "../domain/export";
import { pad, type Focus } from "../domain/model";
import type { Editor } from "../useEditor";
import { focusAfterUpdate } from "./common";

export function Preview({ edit }: { edit: Editor }) {
  const { project } = edit;
  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown(project));
      edit.setNotice("已复制全文 Markdown");
    } catch {
      edit.setWarning("浏览器未允许复制，请从导出菜单下载 Markdown。");
    }
  }
  return <main className="reading">
    <article>
      <div className="row read-heading"><b>候选包正文预览</b><span className="spacer"/>
        <button className="outline-button" onClick={copy}><Clipboard/>复制全文</button></div>
      <h1>{project.name} · 机制效果</h1>
      {documentView(project).map((p, pi) => <section key={p.phase}>
        <h2>P{pi + 1}　{p.title}</h2>
        {p.scope && <p>{p.scope}</p>}
        {p.mechanics.map((m, mi) => <div key={m.mechanic}>
          <h3><span>{pad(mi + 1)}</span> {m.title}</h3>
          {m.scope && <p>{m.scope}</p>}
          {m.clauses.map(c => <button className="preview-line" title="返回此条编写" key={c.clause}
            onClick={() => edit.select({ phase: p.phase, mechanic: m.mechanic, clause: c.clause }, true)}>
            <span>{c.number} <strong>{c.name}</strong>　{c.code ? <code>{c.body}</code> : c.body}</span><PenLine/>
          </button>)}
        </div>)}
      </section>)}
    </article>
  </main>;
}

const levels = ["阻塞", "待核", "提示"] as const;
export function Review({ edit }: { edit: Editor }) {
  const [filter, setFilter] = useState("全部");
  function navigate(pos: Partial<Focus>, field?: string) {
    const select = () => edit.select(pos, !!pos.clause, ["gap", "evidence"].includes(field ?? "") ? "注记" : "属性");
    if (pos.clause && field) return focusAfterUpdate("field-" + field, select);
    select();
    if (!pos.phase) edit.open("project");
    else if (!pos.mechanic) edit.open("phase");
    else if (field === "cases") edit.open("cases");
    else if (!pos.clause) edit.open("mechanic");
  }
  return <main className="reading">
    <article>
      <div className="row read-heading"><ListChecks/><b>本地审校</b><span className="spacer"/>
        <button className="outline-button" onClick={() => edit.open("export")}>导出审校稿</button>
      </div>
      <h1>检查工程</h1>
      <p>已检查 {edit.index.size} 条效果的结构、参数与引用。来源和语义需要人工复核，待核项不会自动改写。</p>
      <div className="filters">
        {["全部", ...levels].map(k => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{k}
          <strong>{edit.issues.filter(i => i.level === k || k === "全部").length}</strong>
        </button>)}
      </div>
      {!edit.issues.some(i => i.level === filter || filter === "全部") &&
        <div className="empty-pane"><CheckCircle2/>本页没有问题</div>}
      {levels.filter(k => filter === "全部" || filter === k).map(k =>
        edit.issues.filter(i => i.level === k).map(({ message, focus, field }, i) => {
          const p = edit.project.phases.find(p => p.id === focus.phase);
          const m = p?.mechanics.find(m => m.id === focus.mechanic);
          const row = edit.index.get(focus.clause ?? "");
          return <button className="issue" key={k + i} onClick={() => navigate(focus, field)}>
            <span className={k === "阻塞" ? "danger" : k === "待核" ? "gold" : "muted"}>{k}</span>
            <span><b>{m?.title ?? p?.title ?? "工程设置"} {row?.number} {row?.c.name}</b>
              <span>{message}</span>{field === "gap" && row?.c.impact && <small>影响　{row.c.impact}</small>}</span>
            <ChevronRight/>
          </button>;
        }))}
      <div className="tip"><ShieldCheck/>人工读一次边界现场，分别检查指令与位移、命中与扣血、同批与后批、未知与空集合。</div>
    </article>
  </main>;
}
