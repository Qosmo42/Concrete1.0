import { useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, BookOpen, ChevronRight, CircleHelp, FileText, Link2, Settings2, X } from "lucide-react";
import { modes, locate, outputs, type Clause } from "../domain/model";
import { editMentions, setSingleEntity } from "../domain/entities";
import { bind, changeValue, linkable } from "../domain/bindings";
import { dependencies, isList } from "../domain/checks";
import { ConceptButton } from "./Concepts";
import { ReferenceDetails } from "./ReferenceDetails";
import { templates, timed, transcribe, type Field } from "../domain/templates";
import { renderClause } from "../domain/render";
import { ruleGroup } from "../domain/ruleGroups";
import { type Editor } from "../useEditor";
import { IconButton, Source } from "./common";
import { AreaSketch, CountProbe } from "./Probes";
import type { Excerpt } from "../domain/materials";
import { ExcerptButton } from "./ExcerptButton";
import { wordBank } from "../domain/vocabulary";
import { setExpression } from "../domain/parameters";
import { EditableField } from "./EditableField";
import { FieldReuse } from "./PatternPicker";
import { BoundEntities } from "./ParameterInputs";
import { NumberControl, RoundControl } from "./NumberControl";
import { ReferenceSearch } from "./ReferenceSearch";

export function Inspector({ edit, quote }: { edit: Editor; quote?: Excerpt }) {
  const { index, clause: c, project, panel, setPanel, mechanic } = edit;
  const scroll = useRef<HTMLDivElement>(null);
  const [insert, setInsert] = useState("");
  const caret = useRef(new Map<string, number>());
  useLayoutEffect(() => { scroll.current?.scrollTo(0, 0); }, [c?.id, panel]);
  if (!c) return <aside className="inspector empty-pane"><Settings2/><p>选中一条效果后，在这里调整参数。</p></aside>;
  const fields = templates[c.kind].fields;
  const group = ruleGroup(c.kind);
  const problems = edit.issues.filter(i => i.focus.clause === c.id && i.level === "阻塞");
  const t = c.time;
  const v = c.values;
  const target = index.get(c.id)!;
  const refs = [...index.values()].filter(x => x.c.id !== c.id && dependencies(x.c).includes(c.id));
  const sources = [...index.values()].filter(x => x.c !== c && x.c.values.alias?.trim())
    .sort((a, b) => Number(b.m === mechanic) - Number(a.m === mechanic));

  const context = { edit, quote, bank: wordBank(index, c, edit.sharedWords), sources };
  const timeField = t.mode === "指定时点" ? "at" : "qualifier";
  const clock: Field = timeField === "at" ? { key: "at", label: "触发时点" }
    : { key: "qualifier", label: "事件限定", optional: true };

  function modify(fn: (c: Clause) => void, group: string) {
    edit.change((p, f) => fn(locate(p, f).clause!), group && c!.id + group);
  }

  function refSelect(key: "timeRef" | "ref", label: string) {
    const value = key === "timeRef" ? t.ref : v.ref;
    const choose = (id: string) => modify(item => {
      if (key === "timeRef") item.time.ref = id;
      else item.values.ref = id;
    }, "");
    const requireStatus = key === "timeRef" && c!.parameters?.qualifier?.items.some(a => a.op === "linkedStatus");
    const eligible = [...index.values()].filter(x => x.c.id !== c!.id && (!requireStatus || x.c.kind === "status") &&
      (key === "timeRef" || c!.kind !== "count" || isList(x.c)));
    const sorted = eligible.sort((a, b) => Number(b.m === mechanic) - Number(a.m === mechanic));
    return <div className="field" key={key}><label htmlFor={"field-" + key}>{label}</label>
      <div className="row ref-select">
        <select id={"field-" + key} aria-invalid={problems.some(i => i.field === key)} value={value} onChange={e => choose(e.target.value)}>
          <option value="">选择条款</option>
          {value && !eligible.some(r => r.c.id === value) && <option value={value}>引用已失效</option>}
          {sorted.map(({ c, m, path, number }) =>
            <option key={c.id} value={c.id}>{m === mechanic ? "" : path + " " + m.title + " "}{number} {c.name}{c.values.alias && " · " + c.values.alias}</option>)}
        </select>
        <ReferenceSearch label={label} rows={sorted} index={index} choose={choose}/>
        {index.has(value) && <IconButton icon={ChevronRight} label="前往引用条款" onClick={() => edit.select(index.get(value)!.focus, true)}/>}
      </div>
      {requireStatus && <small>事件限定跟随所选条款的状态名与变化方式。</small>}
      {eligible.length === 0 && <small>先在其他条款中{key === "ref" && c!.kind === "count" ? "命名一份名单" : "定义要引用的事件"}。</small>}
    </div>;
  }

  function field(f: Field) {
    if (f.visible && !f.visible(v)) return null;
    if (f.key === "ref") return refSelect("ref", f.label);
    const bound = (source: Clause) => c!.bindings.some(b => b.field === f.key && b.token === source.values.alias);
    const choose = (id: string) => {
      const source = index.get(id);
      if (!source) return;
      modify(item => bind(item, f.key, source.c, caret.current.get(f.key), project.entities), "");
      setInsert("");
    };
    const common = {
      id: "field-" + f.key, value: v[f.key],
      "aria-invalid": problems.some(i => i.field === f.key),
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        changeText(e.target.value, !f.options),
      onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        if ("selectionStart" in e.target) caret.current.set(f.key, e.target.selectionStart ?? v[f.key].length);
      },
    };
    function changeText(text: string, typing = false, flatten = false, entity?: string) {
      edit.change((p, focus) => {
        const current = locate(p, focus).clause!;
        if (flatten) current.bindings = current.bindings.filter(b => b.field !== f.key);
        changeValue(p, current, f.key, text);
        if (!typing) setSingleEntity(current, f.key, entity);
      }, typing ? c!.id + f.key : "");
    }
    const link = sources.length > 0 && linkable(c!, f.key) && <button type="button" className="link"
      title="插入或绑定命名结果" aria-label={"引用结果到" + f.label}
      onClick={() => setInsert(insert === common.id ? "" : common.id)}><Link2/>引用</button>;
    return <EditableField key={f.key} field={f} value={v[f.key]} {...context} showText={insert === common.id}
      reference={link} apply={(s, flatten, entity) => changeText(s, false, flatten, entity)}>

      {f.options ? <select {...common}>{f.options.map(o => <option key={o}>{o}</option>)}</select> :
        f.unit ? <NumberControl id={common.id} label={f.label} value={v[f.key]} unit={f.unit}
          hint={f.hint} rule={f.key === "threshold" ? "natural" : "positive"} invalid={common["aria-invalid"]} set={changeText}/> :
        f.wide ? <textarea {...common} placeholder={f.hint} rows={3}/> :
          <input type="text" {...common} placeholder={f.hint}/>}
      {f.key === "counts" && <RoundControl value={v.counts} set={changeText}/>}
      {f.key === "alias" && v.alias.trim() && <label className="row output-type">结果类型
        <select value={c!.output} onChange={e => modify(item => { item.output = e.target.value as Clause["output"]; }, "")}>
          {outputs.map(o => <option key={o}>{o}</option>)}
        </select></label>}
      {insert === common.id && <div className="insert-ref">
        <div className="row ref-select">
          <select value="" aria-label="选择命名结果" onChange={e => choose(e.target.value)}>
            <option value="">插入或绑定结果…</option>
            {sources.map(row => <option key={row.c.id} value={row.c.id} disabled={bound(row.c)}>
              {row.m !== mechanic && row.path}{row.number} {row.c.values.alias} · {row.c.output}
            </option>)}
          </select>
          <ReferenceSearch label="命名结果" rows={sources} index={index} choose={choose} disabled={bound}/>
        </div>
        <small>在光标处插入。已有同名「结果」时绑定本栏所有同名项，随来源更名。</small>
      </div>}
      {c!.bindings.filter(b => b.field === f.key).map(b => {
        const from = index.get(b.source);
        return <div className="row bound" key={b.token}>
          <button className="link" disabled={!from} onClick={() => from && edit.select(from.focus, true)}>
            <Link2/>{from && from.m !== mechanic && from.path}{from ? from.number + " " + from.c.name : "来源失效"} · {b.token}
          </button>
          <IconButton icon={X} label={"解除绑定 " + b.token} onClick={() => modify(item => {
            item.bindings = item.bindings.filter(x => x.field !== f.key || x.token !== b.token);
          }, "")}/>
        </div>;
      })}
    </EditableField>;
  }

  return <aside className={"inspector" + (edit.drawer === "details" ? " shown" : "")} aria-label="条款编辑">
    <div className="panel-tabs">
      {(["属性", "注记"] as const).map(p =>
        <button key={p} className={panel === p ? "active" : ""} onClick={() => setPanel(p)} aria-pressed={panel === p}>
          {p === "属性" ? <Settings2/> : <FileText/>}条款{p}{p === "注记" && c.gap && <i className="flag"/>}
        </button>)}
      <IconButton className="close-drawer" icon={X} label="关闭属性" onClick={() => edit.setDrawer(null)}/>
    </div>
    {panel === "属性" && <div className="narrow-preview">{renderClause(c, index)}</div>}
    <div className="inspector-scroll" ref={scroll}>
      {panel === "属性" ? <>
        <section className="field-group">
          <div className="row group-heading"><b>条款信息</b><ConceptButton edit={edit}/><span className="spacer"/><span className="tiny-id">{target.number} {templates[c.kind].title}</span></div>
          <div className="field">
            <div className="row field-label">
              <label htmlFor="field-name">条款标题</label>
              <ExcerptButton edit={edit} quote={quote} label="条款标题" value={c.name}
                apply={text => modify(item => { setSingleEntity(item, "name"); item.name = text; }, "")}/>
            </div>
            <input id="field-name" value={c.name} onChange={e => modify(item => {
              editMentions(item, "name", item.name, e.target.value, project.entities);
              item.name = e.target.value;
            }, "name")}/>
            <BoundEntities edit={edit} marks={c.mentions?.filter(m => m.field === "name")}/>
          </div>
          <ReferenceDetails edit={edit} clause={c}/>
          {c.original !== undefined && <details open className="original">
            <summary>原文对照 · 仅工程与审校稿</summary>
            <p>{c.original}</p>
            <button className="link" onClick={() => edit.confirm({
              title: "还原为原文条款？",
              detail: "将移除当前句型参数，保留标题、注记与原文。已引用该命名结果的条款需要重新指定来源。可撤销。",
              accept: () => edit.change((p, f) => {
                const { mechanic, clause } = locate(p, f);
                const list = mechanic!.clauses;
                list[list.indexOf(clause!)] = transcribe(clause!, "text");
              }),
            })}>还原为原文条款</button>
          </details>}
          {timed(c.kind) && <>
            <div className="field">
              <div className="row field-label">
                <label htmlFor="field-timing">时序关系</label>
                <FieldReuse edit={edit} field={{ key: "timing", label: "时序关系" }}/>
              </div>
              <select id="field-timing" value={t.mode} onChange={e => modify(item => {
              item.time = { ...item.time, mode: e.target.value as Clause["time"]["mode"] };
              if (item.time.mode === "指定时点") item.time.ref = "";
            }, "")}>{modes.map(mode => <option key={mode}>{mode}</option>)}</select></div>
            {t.mode !== "指定时点" && refSelect("timeRef", "关联事件")}
            <EditableField {...context} field={clock} value={t[timeField]} key={timeField}
              apply={text => modify(item => {
                setExpression(item, timeField);
                setSingleEntity(item, timeField);
                item.time[timeField] = text;
              }, "")}>
              <input id={"field-" + timeField} value={t[timeField]} placeholder={timeField === "at" ? "如 咏唱结束时" : "如 的每次判定"}
                onChange={e => modify(item => {
                  editMentions(item, timeField, item.time[timeField], e.target.value, project.entities);
                  item.time[timeField] = e.target.value;
                }, "at")}/>
            </EditableField>
            {t.mode === "延迟" && <div className="field">
              <label htmlFor="field-seconds">延迟秒数</label>
              <NumberControl id="field-seconds" label="延迟秒数" value={t.seconds} unit="秒"
                set={(s, typing) => modify(item => { item.time.seconds = s; }, typing ? "seconds" : "")}/>
            </div>}
          </>}
        </section>
        <section className="field-group">
          <div className="row group-heading"><b>{templates[c.kind].title}参数</b>
            <span className="spacer"/><button className="link" title="查看规范提示" onClick={() => edit.open("help")}><CircleHelp/> 规范 {templates[c.kind].section}</button>
          </div>
          {group && <FieldReuse edit={edit} field={group} describe/>}
          {fields.map(field)}
          {c.kind === "text" && v.display === "普通条文" && v.text.trim() && <button className="outline-button"
            onClick={() => edit.open("transcribe")}><BookOpen/>对照原文转写</button>}
          {problems.length > 0 && <div className="errors">{problems.map((i, n) => <p key={n}><AlertTriangle/>{i.message}</p>)}</div>}
          {c.kind === "count" && <CountProbe key={c.id} clause={c} index={index}/>}
          {c.kind === "area" && <AreaSketch key={c.id} clause={c}/>}
          <div className="tip"><BookOpen/>{templates[c.kind].tip}</div>
        </section>
        {refs.length > 0 && <section className="field-group">
          <b className="group-heading">引用此条款</b>
          {refs.map(r => <button className="link" key={r.c.id} onClick={() => edit.select(r.focus, true)}>
            <Link2/>{r.m !== mechanic && r.m.title}{r.number} {r.c.name}</button>)}
        </section>}
      </> : <>
        <section className="field-group">
          <b className="group-heading">{target.number} {c.name}</b>
          <label className="field">条款依据<textarea id="field-evidence" rows={3} value={c.evidence} placeholder="来源、版本、时间点或证据说明"
            onChange={e => modify(item => { item.evidence = e.target.value; }, "evidence")}/></label>
          <label className="field">待核问题<textarea id="field-gap" rows={3} value={c.gap} placeholder="保留分歧，不把缺失当作随机或 0"
            onChange={e => modify(item => { item.gap = e.target.value; }, "gap")}/></label>
          <label className="field">影响范围<textarea rows={3} value={c.impact} placeholder="哪些结果无法判定，哪些仍可判定"
            onChange={e => modify(item => { item.impact = e.target.value; }, "impact")}/></label>
          <small>注记仅写入工程和审校稿，不进入候选包。</small>
        </section>
        <section className="field-group">
          <button className="link" onClick={() => edit.open("mechanic")}>机制依据 <ChevronRight/></button>
          <Source text={mechanic?.source || "未单独填写"}/>
          <button className="link" onClick={() => edit.open("project")}>工程依据 <ChevronRight/></button>
          <Source text={project.source || "未填写"}/>
        </section>
      </>}
    </div>
  </aside>;
}
