import { useEffect, useState, type FormEvent } from "react";
import { BookOpenText, FolderOpen } from "lucide-react";
import { checkMaterial } from "../domain/materials";
import { key, type Material } from "../domain/model";
import { fileLimit } from "../domain/checks";
import { readUtf8 } from "../storage";
import type { Editor } from "../useEditor";
import { Modal } from "./common";

export function MaterialForm({ edit, existing, initial, close, show }: {
  edit: Editor; existing?: Material; initial?: File; close: () => void; show: (id: string) => void;
}) {
  const [name, setName] = useState(existing?.title ?? "");
  const [text, setText] = useState(existing?.text ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setBusy(true);
    try {
      const content = await readUtf8(file, fileLimit / 4);
      if (content.includes("\0") || !content.trim()) throw Error("资料为空或无法作为纯文本读取，请使用非空 UTF-8 文本。");
      setName(file.name);
      setText(content);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "资料无法读取。");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { if (initial) void load(initial); }, [initial]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const material = { id: existing?.id ?? key(), title: name.trim() || "资料 " + ((edit.project.materials?.length ?? 0) + 1), text };
    try { checkMaterial(edit.project, material); }
    catch (e) { setError(e instanceof Error ? e.message : "资料无效。"); return; }
    const saved = edit.change(p => {
      const list = p.materials ??= [];
      const index = list.findIndex(m => m.id === material.id);
      if (index === -1) list.push(material);
      else list[index] = material;
    });
    if (!saved) return;
    show(material.id);
    close();
  }
  return <Modal title={existing ? "编辑对照资料" : "添加对照资料"} mark={BookOpenText} close={close} large>
    <form onSubmit={submit}>
      <div className="dialog-body form-stack">
        <div className="row library-actions">
          <label className="outline-button import-button"><FolderOpen/>打开本地文本
            <input type="file" aria-label="打开本地文本" accept=".txt,.md,.markdown,.csv,.log,text/plain,text/markdown" disabled={busy}
              onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = ""; }}/>
          </label>
          <small>UTF-8，单份不超过 1 MiB，保留原始空白</small>
        </div>

        <label className="field">资料名称<input value={name} disabled={busy} onChange={e => setName(e.target.value)} placeholder="例如　首轮记录、技能说明"/></label>
        <label className="field">资料正文<textarea data-focus spellCheck={false} value={text} disabled={busy} rows={10} required
          placeholder="直接粘贴笔记、攻略或日志。无需标题和圈号，不会拆分或改写条款。" onChange={e => setText(e.target.value)}/></label>
        <small>资料保存在本地草稿和可编辑工程内，分享前可在「导出」中另存去掉对照资料的工程。主动摘录的内容会保留。</small>
        {error && <p className="errors" role="alert">{error}</p>}
      </div>
      <footer className="dialog-actions"><button type="button" onClick={close}>取消</button>
        <button type="submit" disabled={busy || !text.trim()} className="accent">{existing ? "保存资料" : "加入对照窗"}</button>
      </footer>
    </form>
  </Modal>;
}
