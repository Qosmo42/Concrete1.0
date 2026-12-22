import { useState } from "react";
import { FileInput, FileText, Upload } from "lucide-react";
import original from "../../docs/M11S-效果文本试写.md?raw";
import { parseManuscript } from "../domain/manuscript";
import { canStoreProject } from "../domain/projectFile";
import { fileLimit } from "../domain/checks";
import { caption, newProject, type Project } from "../domain/model";
import { readUtf8 } from "../storage";
import type { Editor } from "../useEditor";
import { Modal } from "./common";
import { ProjectForm } from "./ProjectDialogs";

const sample = "## P1 · 第一阶段\n### 01 · 机制名\n① **条款标题**　咏唱结束时，记录每名玩家的位置。";
const maxBytes = fileLimit / 4;

export function ManuscriptImport({ edit }: { edit: Editor }) {
  const [text, setText] = useState("");
  const [info, setInfo] = useState<ReturnType<typeof parseManuscript>>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState<Project>();
  function inspect(value: string) {
    setText(value);
    setError("");
    setInfo(undefined);
    if (!value.trim()) return;
    try {
      if (new TextEncoder().encode(value).length > maxBytes) throw Error("原稿超过 1 MiB，请拆分为多个文件。");
      setInfo(parseManuscript(value));
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法拆分原稿。");
    }
  }
  async function load(file: File) {
    setPending(true);
    try {
      inspect(await readUtf8(file, maxBytes));
    } catch (e) {
      setInfo(undefined);
      setError(e instanceof Error ? e.message : "原稿读取失败。");
    } finally {
      setPending(false);
    }
  }
  function next() {
    if (!info) return;
    const project = { ...newProject(), phases: info.phases, manuscript: text };
    if (text === original) {
      Object.assign(project, { duty: "m11s", name: "阿卡狄亚零式登天斗技场 重量级3", short: "霸王 · 原试写",
        source: "项目《M11S · 机制效果文本试写》，沿用原稿编号。资料和分歧见原稿末尾。" });
    }
    if (!canStoreProject(project)) {
      setError("拆分后的工程超过 4 MiB，请减少章节后重试。");
      return;
    }
    setDraft(project);
  }
  if (draft) return <ProjectForm edit={edit} imported={draft} back={() => setDraft(undefined)}/>;
  return <Modal title="导入机制稿" mark={FileInput} large close={() => edit.open(null)}>
    <div className="dialog-body form-stack">
      <p>按效果试写的 Markdown 标题和圈号建一份独立工程。每条先以原文保留，手写引用仍需人工复核。</p>
      <div className="row library-actions">
        <label className="outline-button import-button"><Upload/>选择 Markdown
          <input aria-label="选择 Markdown" type="file" disabled={pending} accept=".md,.txt,text/plain,text/markdown"
            onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = ""; }}/>
        </label>
        <button className="link" disabled={pending} onClick={() => inspect(original)}><FileText/>载入 M11S 原试写</button>
      </div>
      <label className="field">原稿 · UTF-8，最多 1 MiB
        <textarea data-focus spellCheck={false} disabled={pending} value={text} rows={7} placeholder={sample}
          onChange={e => inspect(e.target.value)}/>
      </label>
      {error && <p className="errors" role="alert">{error}</p>}
      {info ? <div className="manuscript-summary">
        <b>{info.phases.length} 个分节 · {info.mechanisms} 个机制 · {info.clauses} 条效果</b>
        {info.phases.map(p => <details key={p.id}><summary>{caption(p)} · {p.mechanics.length} 个机制{p.scope && " · 含阶段总句"}</summary>
          {p.mechanics.map(m => <p key={m.id}>{caption(m)} · {m.clauses.length} 条{m.scope && " · 含机制总句"}</p>)}
        </details>)}
        {!!info.ignored.length && <small>只留在原稿中　{info.ignored.join("、")}</small>}
      </div> : <pre className="manuscript-example">{sample}</pre>}
      <small>每个有机制的二级标题建为一个分节。保留整份输入供下载对照，不会把导言和附录放进候选包。宏请单独使用「粘贴原文」。</small>
    </div>
    <footer className="dialog-actions">
      <button onClick={() => edit.open("library")}>返回</button>
      <button className="accent" disabled={!info || pending || !!error} onClick={next}>确认分节，填写工程信息</button>
    </footer>
  </Modal>;
}
