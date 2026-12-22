import { useState } from "react";
import { BookOpen, Check, Download, FileJson, FileText, Files, FolderArchive, LibraryBig, ListPlus, Plus } from "lucide-react";
import { candidate, markdown } from "../domain/export";
import { projectJSON } from "../domain/projectFile";
import type { Excerpt } from "../domain/materials";
import { kinds, locate, type Kind } from "../domain/model";
import { newClause, templates, transcribe } from "../domain/templates";
import { ConceptButton } from "./Concepts";
import { conceptReport } from "../domain/concepts/report";
import { projectStructure } from "../domain/concepts/resolve";
import { download } from "../storage";
import type { Editor } from "../useEditor";
import guide from "../../docs/FF14副本机制效果文本规范-v0.2.md?raw";
import manual from "../../docs/机制工坊-编写指南.md?raw";
import audit from "../../docs/机制工坊-通用实例与复核.md?raw";
import { focusAfterUpdate, Modal, symbols } from "./common";
import { MechanicTuning } from "./MechanicTuning";
import { CaseLab } from "./CaseLab";
import { EntityDialog } from "./EntityDialog";
import { ReuseDialog } from "./ReuseDialog";
import { ManuscriptImport } from "./ManuscriptImport";
import { FormEnd, Lesson, Library, ProjectForm, StructureForm } from "./ProjectDialogs";

function AddClause({ edit }: { edit: Editor }) {
  const [text, setText] = useState("");
  const [split, setSplit] = useState(false);
  const [code, setCode] = useState(false);
  const pasting = edit.dialog === "paste";
  const converting = edit.dialog === "transcribe";
  const parts = split && !code ? text.split(/\n(?=[①-⑳㉑-㉟㊱-㊿])/u) : [text];
  function insert(kind: Kind) {
    const list = pasting ? parts.map((part, i) => {
      const c = newClause("text", parts.length === 1 ? "原文" : `原文段落 ${i + 1}`);
      c.values.text = part;
      if (code) { c.name = "宏"; c.values.display = "宏与代码"; }
      return c;
    }) : [converting ? transcribe(edit.clause!, kind) : newClause(kind)];
    focusAfterUpdate("field-name", () => {
      const inserted = edit.change((p, f) => {
        const m = locate(p, f).mechanic!;
        const i = m.clauses.findIndex(c => c.id === f.clause);
        if (converting) m.clauses[i] = list[0];
        else m.clauses.splice(i + 1, 0, ...list);
        f.clause = list[0].id;
      });
      if (!inserted) return;
      edit.setPanel("属性");
      edit.open(null);
      if (matchMedia("(max-width: 1020px)").matches) edit.setDrawer("details");
    }, true);
  }
  const preset = kinds.find(kind => kind === edit.preset);
  if (preset) {
    const template = templates[preset];
    return <Modal title={"添加「" + template.title + "」"} mark={ListPlus} close={() => edit.open(null)}>
      <form onSubmit={e => { e.preventDefault(); insert(preset); }}>
        <div className="dialog-body form-stack">
          <p>在「{edit.clause?.name}」之后插入一条{template.title}，保留当前条款。</p>
          <small>{template.tip}</small>
          <div className="concept-chips">
            {template.fields.map(field => <span key={field.key}>{field.label}{field.unit && " · " + field.unit}</span>)}
          </div>
        </div>
        <FormEnd edit={edit} submit="插入句型"/>
      </form>
    </Modal>;
  }
  const title = pasting ? "粘贴原文" : converting ? "对照原文转写" : "添加条款";
  return <Modal title={title} mark={ListPlus} close={() => edit.open(null)} large={!pasting}>
    {pasting ? <form onSubmit={e => { e.preventDefault(); insert("text"); }}>
      <div className="dialog-body form-stack">
        <textarea data-focus aria-label="粘贴原文" required rows={9} value={text} placeholder="输入或粘贴一段效果文本…" onChange={e => setText(e.target.value)}/>
        <label className="checkbox"><input type="checkbox" checked={code} onChange={e => setCode(e.target.checked)}/>按宏与代码排版，保留连续空格和空行</label>
        {!code && <label className="checkbox"><input type="checkbox" checked={split} onChange={e => setSplit(e.target.checked)}/>按行首圈号拆分（保留原文编号）</label>}
        <small>将新增 {parts.length} 条。编辑器会另加显示编号，原文和手写引用不会自动改动。</small>
      </div>
      <FormEnd edit={edit} submit="插入原文"/>
    </form> : <div className="dialog-body">
      <div className="dialog-intro">{converting ? "选一个句型替换当前条款。原文留作对照，参数由你填写，条款编号和注记保留。" :
        "选择句型" + (edit.clause ? "，插入「" + edit.clause.name + "」之后" : "")}
        {!converting && <>
          <button className="link" onClick={() => edit.open("byPlace")}>按位置选人</button>
          <button className="link" onClick={() => edit.open("instances")}><LibraryBig/>从通用实例组合</button>
          <button className="link" onClick={() => edit.open("reuse")}>从其他副本沿用</button>
        </>}
      </div>
      <div className="template-picker">
        {kinds.filter(kind => !converting || kind !== "text").map(kind => {
          const Icon = symbols[kind];
          return <button key={kind} data-kind={kind} onClick={() => insert(kind)}>
            <Icon/><span><b>{templates[kind].title}</b><small>{templates[kind].tip}</small></span><Plus/>
          </button>;
        })}
      </div>
    </div>}
  </Modal>;
}

function Export({ edit }: { edit: Editor }) {
  const { filename, project } = edit;
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const blocked = edit.issues.filter(i => i.level === "阻塞").length;
  const gaps = edit.issues.filter(i => i.level === "待核").length;
  function save(name: string, body: () => string | Uint8Array) {
    try {
      download(filename + name, body());
      edit.setNotice("已请求下载 " + filename + name);
      edit.open(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成文件失败。");
    }
  }
  return <Modal title="保存与导出" mark={Download} close={() => edit.open(null)}>
    <div className="dialog-body exports">
      <button onClick={() => { edit.saveFile(); edit.open(null); }}><FileJson/><span><b>可编辑工程 · JSON</b><small>包含对照资料、原稿、参数、引用和注记，分享前请核对</small></span><Download/></button>
      {!!project.materials?.length && <button onClick={() => save(".share.mmw.json",
        () => projectJSON({ ...project, materials: undefined }))}>
        <FileJson/><span><b>另存工程 · 移除对照资料</b><small>仅去掉手动添加的 {project.materials.length} 份资料。导入整稿、选文和注记仍保留</small></span><Download/>
      </button>}
      <button onClick={() => save(".md", () => markdown(project))}><FileText/><span><b>机制正文 · Markdown</b><small>与全文预览相同的条款，不含编辑注记</small></span><Download/></button>
      <button onClick={() => save(".review.md", () => markdown(project, true))}><Files/><span><b>审校稿 · Markdown</b><small>附来源、待核问题、影响范围与参考判读</small></span><Download/></button>
      <button onClick={() => save(".structure.json", () => JSON.stringify(projectStructure(project), null, 2))}>
        <FileJson/><span><b>基础组成 · JSON</b><small>核对操作、词条、实体和结果 ID。含原文条款，仅供审查，不能作为工程导入</small></span><Download/></button>
      {project.manuscript !== undefined && <button onClick={() => save(".original.md", () => project.manuscript!)}>
        <BookOpen/><span><b>导入时的完整原稿</b><small>含未拆分的导言与附录，不含后续编辑</small></span><Download/></button>}
      <div className="package">
        <h3><FolderArchive/>站点候选包 · ZIP</h3>
        <p>含 strategy.json、guide.css 和空 assets 目录。仅生成本地文本包，未提交审核或发布。</p>
        {blocked > 0 ? <button className="danger" onClick={() => { edit.setMode("审校"); edit.open(null); }}>先修正 {blocked} 个阻塞项 →</button> :
          gaps > 0 && <label className="checkbox"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)}/>
            已了解有 {gaps} 个待核项，注记需另附审校稿</label>}
        <button className="accent" disabled={!!blocked || (!!gaps && !accepted)} onClick={() => save("-candidate.zip", () => candidate(project))}>
          <Download/>导出候选包</button>
      </div>
      {error && <p className="errors">{error}</p>}
    </div>
  </Modal>;
}

const sections = guide.split(/\r?\n(?=## \d)/).slice(1).map(block => {
  const [title, ...lines] = block.split(/\r?\n/);
  return { title: title.slice(3), body: lines.join("\n") };
});

function Help({ edit }: { edit: Editor }) {
  const [section, setSection] = useState(edit.clause ? +templates[edit.clause.kind].section[0] - 1 : 0);
  return <Modal title="写作指南 · v0.2" mark={BookOpen} close={() => edit.open(null)} large>
    <div className="dialog-body guide">
      <div className="row">
        <h3>从一条判定开始</h3><span className="spacer"/><ConceptButton edit={edit} catalog/>
        <button className="link" onClick={() => download("机制工坊-编写指南.md", manual)}><Download/>下载完整指南</button>
        <button className="link" onClick={() => download("机制工坊-通用实例与复核.md", audit)}><Download/>下载逐项复核表</button>
        <button className="link" onClick={() => download("机制工坊-基础概念审查.md", conceptReport())}><Download/>下载基础概念审查表</button>
      </div>
      <ol>
        <li>在「工程与示例」挑选副本或新建工程。每个机制都可以打开「判读练习」。</li>
        <li>添加条款，选定时点与动作。先给名单命名，再用人数判定引用它。把站位和分工留给解法。</li>
        <li>用「添加条款 → 按位置选人」分开选择对象、地点和玩家。打开「查看引用与 ID」核对对应关系。实际站位要在指定时点选取，预先分配的人选直接引用已有名单。</li>
        <li>在属性面板点「基础组成」展开当前条款。点「编辑」跳回具体参数。「适用条件」可查看和编辑阶段与机制总句。「词条与操作」可检索后替换整栏或只换其中一项。</li>
        <li>点「拆开调整」单独改一个分量。「展开人数」可把有人、无人等写法换成可修改的比较关系与门槛。「拆成两个动作」可分别修改两项效果。</li>
        <li>普通笔记从顶部「资料对照」添加。选中文字点「查实例」对照原句并按单位取数，也可取用原词或摘作依据。拖动下沿调节高度。已分条的稿件也可通过「导入机制稿」载入。</li>
        <li>点「句式库」预览参数句。下拉框的「常用组合」选中后可以逐项调整，点「组合」可以加限定。选「本工程」可沿用已有参数。已有手写内容可用「原输入」恢复。</li>
        <li>在「通用实例」按机制行为挑选整组，或在「句式库 → 跨副本」只取一栏。绑定本副本实体后可改动时序、条件、数值和效果。插入后用「整组调整」改参数或只给当前机制换实体，再用「另存为通用实例」保存自己的版本。</li>
        <li>检查全文与待核项。用可编辑工程备份，给他人复核时另附审校稿。</li>
      </ol>
      <p><kbd>Alt R</kbd> 展开或收起资料　<kbd>/</kbd> 搜索　<kbd>Ctrl S</kbd> 下载工程　<kbd>Ctrl Z</kbd> 撤销　<kbd>Ctrl Shift Z</kbd> 重做</p>
      <div className="row"><h3>规范原文</h3><select aria-label="规范章节" value={section} onChange={e => setSection(+e.target.value)}>
        {sections.map((s, i) => <option value={i} key={i}>{s.title}</option>)}
      </select></div>
      <div className="reference" role="region" aria-label="规范正文" tabIndex={0} key={section}>
        {sections[section]?.body.split(/\n\s*\n/).map((block, i) => {
          if (block.startsWith("### ")) return <h4 key={i}>{block.slice(4)}</h4>;
          if (block.startsWith("|")) return <table key={i}><tbody>
            {block.split("\n").filter(l => l.includes("|") && !l.startsWith("| ---")).map((line, j) =>
              <tr key={j}>{line.split("|").slice(1, -1).map((cell, k) => <td key={k}>{cell.trim()}</td>)}</tr>)}
          </tbody></table>;
          return <p key={i}>{block.replaceAll("**", "").replace(/^> ?/gm, "").replace(/~~~(text)?/g, "")}</p>;
        })}
      </div>
    </div>
  </Modal>;
}

export function Dialogs({ edit, excerpt }: { edit: Editor; excerpt?: Excerpt }) {
  let dialog;
  switch (edit.dialog) {
    case "library": dialog = <Library edit={edit}/>; break;
    case "entities": dialog = <EntityDialog edit={edit}/>; break;
    case "tuning": dialog = <MechanicTuning edit={edit}/>; break;
    case "byPlace": case "fromExcerpt": case "instances": case "reuse":
      dialog = <ReuseDialog edit={edit} excerpt={edit.dialog === "fromExcerpt" ? excerpt : undefined} close={() => edit.open(null)}/>;
      break;
    case "project": case "new": dialog = <ProjectForm edit={edit}/>; break;
    case "addPhase": case "addMechanic": case "phase": case "mechanic": dialog = <StructureForm edit={edit}/>; break;
    case "templates": case "paste": case "transcribe": dialog = <AddClause edit={edit}/>; break;
    case "manuscript": dialog = <ManuscriptImport edit={edit}/>; break;
    case "export": dialog = <Export edit={edit}/>; break;
    case "lesson": dialog = <Lesson edit={edit}/>; break;
    case "cases": dialog = <CaseLab edit={edit}/>; break;
    case "help": dialog = <Help edit={edit}/>; break;
  }
  const ask = edit.confirmation;
  return <>{dialog}
    {ask && <Modal title={ask.title} close={() => edit.confirm(undefined)}>
      <div className="dialog-body">{ask.detail}</div>
      <footer className="dialog-actions">
        <button data-focus onClick={() => edit.confirm(undefined)}>{ask.accept ? "取消" : "返回编辑"}</button>
        {ask.accept && <button className="accent" onClick={() => { edit.confirm(undefined); ask.accept?.(); }}><Check/>确认</button>}
      </footer>
    </Modal>}
  </>;
}
