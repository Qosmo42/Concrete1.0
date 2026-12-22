import { useMemo, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Copy, FileInput, FilePlus2, FolderOpen, GraduationCap, Trash2, Upload } from "lucide-react";
import { ScopeBuilder } from "./ScopeBuilder";
import { newScopeRule } from "../domain/scopes";
import { examples } from "../examples";
import { convertInstances, formalExamples, matchingInstances } from "../examples/formal";
import { duplicateMechanic, key, locate, move, newMechanic, newProject, type Project } from "../domain/model";
import { draftFor, readFile, recent, removeDraft, type Draft } from "../storage";
import type { Editor } from "../useEditor";
import { IconButton, Modal, dutyCode } from "./common";

export function Library({ edit }: { edit: Editor }) {
  const [store, setStore] = useState(recent);
  const matches = useMemo(() => matchingInstances(edit.project), [edit.project]);
  const [converting, select] = useState<Set<string>>();
  const [version, selectVersion] = useState("formal");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function load(draft: Draft) {
    if (draft.id === edit.id) { edit.open(null); return; }
    if (edit.stored) edit.switchDraft(draft);
    else edit.confirm({ title: "离开未保存的工程？", detail: "浏览器未能保存当前草稿。取消后可先下载工程文件。", accept: () => edit.switchDraft(draft) });
  }
  async function importFile(file: File) {
    setBusy(true);
    try {
      load(draftFor(await readFile(file)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法读取文件。");
    } finally {
      setBusy(false);
    }
  }
  function convert() {
    try {
      const converted = convertInstances(edit.project, converting!);
      if (!edit.change(p => Object.assign(p, converted))) return;
      edit.setNotice("已转换 " + converting!.size + " 组。正文与引用不变，可整批撤销。");
      edit.open(null);
    } catch (e) {
      setError((e as Error).message);
      select(undefined);
    }
  }
  return <Modal large title="工程与示例" mark={FolderOpen} close={() => edit.open(null)}>
    <div className="dialog-body library">
      <div className="row library-actions">
        <button className="accent" disabled={busy} onClick={() => edit.open("new")}><FilePlus2/>新建工程</button>
        <button className="outline-button" disabled={busy} onClick={() => edit.open("manuscript")}><FileInput/>导入机制稿</button>
        <label className="outline-button import-button"><Upload/>打开工程文件
          <input type="file" aria-label="打开工程文件" disabled={busy} accept=".json,application/json" onChange={e => {
            const file = e.target.files?.[0];
            if (file) void importFile(file);
            e.target.value = "";
          }}/>
        </label>
      </div>
      {!!matches.length && <div className="row convert-prompt">
        <span>当前工程有 {matches.length} 组与原始示例匹配，可改用通用参数。</span>
        <button className="link" disabled={busy} onClick={() => select(new Set(matches.map(m => m.id)))}>转换旧示例</button>
      </div>}
      {(error || store.error) && <p className="errors" role="alert">{error || store.error} 当前内容未更改。</p>}
      <div className="dialog-intro"><h3>从示例开始</h3>
        <select className="sample-version" aria-label="示例版本" value={version} onChange={e => selectVersion(e.target.value)}>
          <option value="formal">通用参数版</option><option value="original">原始示例</option>
        </select>
        <small>每次打开都会创建独立副本</small>
      </div>
      <div className="samples">
        {(version === "formal" ? formalExamples : examples).map(({ project, start, topic }) => <button key={project.duty} disabled={busy} onClick={() => load(draftFor(project, start))}>
          <span className="duty-badge">{dutyCode(project)}</span><span><b>{project.short}</b><small>{topic}</small></span><ChevronRight/>
        </button>)}
      </div>
      <div className="dialog-intro"><h3>本机草稿</h3><small>仅保存在当前浏览器，重要工程请下载备份</small></div>
      {store.drafts.map(d => <div className="row draft-row" key={d.id}>
        <button disabled={busy} onClick={() => load(d)}>
          <b className="clip">{d.project.short || "未命名"} · {d.project.name || "本地工程"}</b>
          <small>{new Date(d.modified).toLocaleString("zh-CN", { hour12: false })}</small>
        </button>
        {edit.id === d.id ? <span className="good">当前</span> :
          <IconButton icon={Trash2} label={"删除草稿 " + d.project.short} onClick={() => edit.confirm({
            title: "删除本机草稿？", detail: `「${d.project.short}」此副本将无法撤销，请确认已另存。`,
            accept: () => {
              try { removeDraft(d); setStore(recent()); }
              catch { setError("草稿已改动或无法删除，请刷新列表。"); }
            },
          })}/>}
      </div>)}
    </div>
    {converting && <Modal title="将当前工程中的示例拆成参数" close={() => select(undefined)}>
      <div className="dialog-body form-stack">
        <p>仅列出条款、总句和绑定与原始示例一致的组。转换会建立同类同名实体，已有的实体直接沿用。保留原稿、注记和判例。可一次撤销。</p>
        <button className="link" onClick={() => select(new Set(converting.size ? [] : matches.map(m => m.id)))}>
          {converting.size ? "全不选" : "全选"}
        </button>
        {matches.map(m => <label className="checkbox" key={m.id}>
          <input type="checkbox" checked={converting.has(m.id)} onChange={e => {
            const next = new Set(converting);
            if (e.target.checked) next.add(m.id); else next.delete(m.id);
            select(next);
          }}/>
          {m.title} · {m.clauses.length} 条{m.scope ? "及总句" : ""}
        </label>)}
      </div>
      <footer className="dialog-actions">
        <button data-focus onClick={() => select(undefined)}>取消</button>
        <button className="accent" disabled={!converting.size} onClick={convert}>转换选中 {converting.size} 组</button>
      </footer>
    </Modal>}
  </Modal>;
}

export function FormEnd({ edit, submit = "保存", children }: { edit: Editor; submit?: string; children?: React.ReactNode }) {
  return <footer className="dialog-actions">{children}<span className="spacer"/>
    <button type="button" onClick={() => edit.open(null)}>取消</button>
    <button className="accent" type="submit">{submit}</button>
  </footer>;
}

export function ProjectForm({ edit, imported, back }: { edit: Editor; imported?: Project; back?: () => void }) {
  const creating = edit.dialog === "new" || !!imported;
  const [p, set] = useState(() => imported ?? (creating ? newProject() : edit.project));
  const [title, setTitle] = useState("第一阶段");
  const [mechanic, setMechanic] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (creating) {
      const project = imported ? p : { ...p, phases: [{ ...p.phases[0], title, mechanics: [newMechanic(mechanic.trim() ? mechanic : "新机制")] }] };
      if (!edit.checkSize(project)) return;
      const start = () => edit.switchDraft(draftFor(project));
      if (!edit.stored) edit.confirm({ title: "离开未保存的工程？", detail: "当前草稿写入失败，请确认已另存。", accept: start });
      else start();
    } else {
      const { name, short, type, duty, source } = p;
      if (edit.change(proj => Object.assign(proj, { name, short, type, duty, source }))) edit.open(null);
    }
  }
  return <Modal title={creating ? "新建工程" : "工程设置"} close={() => edit.open(null)}>
    <form onSubmit={submit}>
      <div className="dialog-body form-stack">
        <label className="field">副本全名<input data-focus required value={p.name} onChange={e => set({ ...p, name: e.target.value })} placeholder="副本的完整名称"/></label>
        <div className="pair">
          <label className="field">副本简称<input required value={p.short} placeholder="霸王" onChange={e => set({ ...p, short: e.target.value })}/></label>
          <label className="field">副本 ID<input required value={p.duty} placeholder="m11s" maxLength={64}
            pattern="[a-z0-9]+(_[a-z0-9]+)*" title="小写字母、数字，可用下划线分段" onChange={e => set({ ...p, duty: e.target.value })}/></label>
        </div>
        <label className="field">副本类型<select value={p.type} onChange={e => set({ ...p, type: e.target.value as Project["type"] })}>
          <option value="raid">零式</option><option value="ultimate">绝境战</option><option value="trial">歼殛战</option>
        </select></label>
        {creating && !imported && <div className="pair">
          <label className="field">首个阶段<input required value={title} onChange={e => setTitle(e.target.value)}/></label>
          <label className="field">首个机制<input value={mechanic} placeholder="可留空，插入实例时命名" onChange={e => setMechanic(e.target.value)}/></label>
        </div>}
        <label className="field">工程依据<textarea rows={3} value={p.source} placeholder="资料版本与来源，每行一个链接" onChange={e => set({ ...p, source: e.target.value })}/></label>
      </div>
      <FormEnd edit={edit} submit={creating ? "开始编写" : "保存设置"}>
        {back && <button type="button" onClick={back}>返回原稿</button>}
      </FormEnd>
    </form>
  </Modal>;
}

export function StructureForm({ edit }: { edit: Editor }) {
  const { phase, mechanic, project, dialog } = edit;
  const adding = dialog === "addPhase" || dialog === "addMechanic";
  const isPhase = dialog === "phase" || dialog === "addPhase";
  const item = isPhase ? phase : mechanic;
  const [title, setTitle] = useState(adding ? "" : item?.title ?? "");
  const [parent, setParent] = useState(phase.id);
  const [scope, setScope] = useState(adding ? "" : item?.scope ?? "");
  const prior = adding ? [] : item?.scopeRules ?? [];
  const [conditions, setConditions] = useState(() => edit.preset ? [...prior, newScopeRule(edit.preset)] : prior);
  const [originalLabel, setLabel] = useState(adding ? "" : item?.originalLabel ?? "");
  const [source, setSource] = useState(adding ? "" : mechanic?.source ?? "");
  const at = isPhase ? project.phases.indexOf(phase) : phase.mechanics.findIndex(m => m.id === mechanic?.id);
  const size = isPhase ? project.phases.length : phase.mechanics.length;
  const name = isPhase ? "阶段" : "机制";
  const [position, setPosition] = useState(at);
  function save(e: FormEvent) {
    e.preventDefault();
    const saved = edit.change((p, f) => {
      const current = locate(p, f);
      if (isPhase) {
        if (adding) {
          f.phase = key();
          p.phases.push({ id: f.phase, title, scope, mechanics: [] });
        } else {
          current.phase.title = title;
          current.phase.scope = scope;
          if (current.phase.originalLabel !== undefined) current.phase.originalLabel = originalLabel;
          move(p.phases, at, position - at);
        }
      } else {
        const destination = p.phases.find(row => row.id === parent)!;
        const m = adding ? newMechanic(title) : current.mechanic!;
        Object.assign(m, { title, scope, source });
        if (m.originalLabel !== undefined) m.originalLabel = originalLabel;
        if (adding || parent !== current.phase.id) {
          if (!adding) current.phase.mechanics.splice(at, 1);
          destination.mechanics.push(m);
        } else move(current.phase.mechanics, at, position - at);
        f.phase = parent;
        f.mechanic = m.id;
      }
      const target = isPhase ? locate(p, f).phase : locate(p, f).mechanic!;
      if (conditions.length) target.scopeRules = structuredClone(conditions);
      else delete target.scopeRules;
    });
    if (!saved) return;
    edit.open(null);
    edit.setDrawer(null);
    edit.setMode("编写");
  }
  function copy() {
    const copied = edit.change((p, f) => {
      const m = duplicateMechanic(mechanic!);
      locate(p, f).phase.mechanics.splice(at + 1, 0, m);
      f.mechanic = m.id;
    });
    if (!copied) return;
    edit.open(null);
    edit.setMode("编写");
  }
  function remove() {
    edit.confirm({
      title: `删除${name}「${item?.title}」？`,
      detail: "下属内容也会被移除，外部引用将标为失效。可通过撤销恢复。",
      accept: () => {
        edit.change((p, f) => {
          if (isPhase) p.phases.splice(at, 1);
          else locate(p, f).phase.mechanics.splice(at, 1);
        });
        edit.open(null);
        edit.setMode("编写");
      },
    });
  }
  return <Modal title={(adding ? "新建" : "管理") + name} close={() => edit.open(null)}>
    <form onSubmit={save}>
      <div className="dialog-body form-stack">
        <label className="field">{name}名称<input data-focus={edit.preset ? undefined : true} required value={title} onChange={e => setTitle(e.target.value)}/></label>
        {!adding && item?.originalLabel !== undefined && <label className="field">原稿编号
          <input value={originalLabel} onChange={e => setLabel(e.target.value)}/></label>}
        <ScopeBuilder rows={conditions} change={setConditions} entities={project.entities} focusRow={edit.preset ? prior.length : undefined}/>
        <label className="field">适用范围（进入正文）<textarea value={scope} rows={2} onChange={e => setScope(e.target.value)}
          placeholder={conditions.length ? "选填，原文补充排在组合总句之前" : "可在上方组合总句，或在此保留原文"}/></label>
        {!isPhase && <>
          <label className="field">所属阶段<select value={parent} onChange={e => setParent(e.target.value)}>
            {project.phases.map((p, i) => <option key={p.id} value={p.id}>P{i + 1} · {p.title}</option>)}
          </select></label>

          <label className="field">机制依据（仅工程与审校稿）<textarea rows={2} value={source} onChange={e => setSource(e.target.value)}/></label>
        </>}
        {!adding && parent === phase.id && <div className="row order">
          排列顺序　{position + 1} / {size}<span className="spacer"/>
          <IconButton icon={ArrowUp} label="提前一位" disabled={!position} onClick={() => setPosition(position - 1)}/>
          <IconButton icon={ArrowDown} label="延后一位" disabled={position >= size - 1} onClick={() => setPosition(position + 1)}/>
        </div>}
      </div>
      <FormEnd edit={edit} submit={adding ? "创建" : "保存"}>
        {!adding && <>
          <IconButton icon={Trash2} className="danger" label={"删除" + name} disabled={isPhase && size === 1} onClick={remove}/>
          {!isPhase && <IconButton icon={Copy} label="复制整个机制" onClick={copy}/>}
        </>}
      </FormEnd>
    </form>
  </Modal>;
}

export function Lesson({ edit }: { edit: Editor }) {
  const m = edit.mechanic!;
  const [writing, setWriting] = useState(!m.question);
  const [reveal, setReveal] = useState(false);
  const [fields, set] = useState({ lesson: m.lesson, question: m.question, answer: m.answer });
  return <Modal mark={GraduationCap} title={"判读练习 · " + m.title} close={() => edit.open(null)}>
    {writing ? <form onSubmit={e => {
      e.preventDefault();
      if (edit.change((p, f) => Object.assign(locate(p, f).mechanic!, fields))) edit.open(null);
    }}>
      <div className="dialog-body form-stack">
        <label className="field">写法说明<textarea data-focus rows={3} value={fields.lesson} onChange={e => set({ ...fields, lesson: e.target.value })}/></label>
        <label className="field">给定现场<textarea rows={3} value={fields.question} onChange={e => set({ ...fields, question: e.target.value })}/></label>
        <label className="field">参考判读<textarea rows={3} value={fields.answer} onChange={e => set({ ...fields, answer: e.target.value })}/></label>
      </div><FormEnd edit={edit}/>
    </form> : <>
      <div className="dialog-body lesson-text">
        <h3>怎样写</h3><p>{m.lesson}</p>
        <h3>给定现场</h3><p>{m.question}</p>
        {reveal && <div className="tip">{m.answer || "尚未填写参考判读"}</div>}
        <small>判例由作者维护。修改条款后，请同步核对参考判读。</small>
      </div>
      <footer className="dialog-actions">
        <button onClick={() => setWriting(true)}>编辑判例</button><span className="spacer"/>
        <button className="accent" onClick={() => setReveal(!reveal)}>{reveal ? "收起判读" : "查看参考判读"}</button>
      </footer>
    </>}
  </Modal>;
}
