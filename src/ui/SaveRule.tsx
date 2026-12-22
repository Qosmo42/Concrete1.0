import { useMemo, useState } from "react";
import { Bookmark, Download } from "lucide-react";
import { nameSlots, neutralSelection } from "../instances/variant";
import { renderClause } from "../domain/render";
import { displayIndex } from "../domain/ruleSearch";
import { ruleContext, ruleProject, type RuleSet } from "../domain/rules";
import { ruleJSON, saveRule } from "../ruleLibrary";
import { download } from "../storage";
import { Modal } from "./common";

function VariantPreview({ rules, local }: { rules: RuleSet; local?: boolean }) {
  const project = ruleProject(rules);
  const index = displayIndex(project, true);
  return <section className="variant-preview">
    <p>{local ? "已绑定的实体名、结果名和标题换成通用占位，词表选项与判例保留。" : "保留下面的实体占位和参数。目标副本的改名及绑定不会写入实例。"}保存不会应用调整或改动工程。</p>
    {rules.context && <p className="rule-context">{ruleContext(rules)}</p>}
    {rules.external.length > 0 && <p className="gold">仍有 {rules.external.length} 个组外来源，取用时需指定目标条款。</p>}
    {project.phases[0].mechanics[0].clauses.map(c => <div key={c.id} className="sample-clause">
      <b>{index.get(c.id)!.number} {c.name}{c.gap && <small className="gold">　待核</small>}</b>
      <p className="rule-text">{renderClause(c, index)}</p>
    </div>)}
  </section>;
}

export function SaveRule({ rules, close, done, variant }: { variant?: boolean; rules: RuleSet; close: () => void; done: (info: string) => void }) {
  const [alternate, convert] = useState<RuleSet>();
  const [originalLabel, remember] = useState(rules.label);
  const [label, name] = useState(rules.label);
  const [names, slots] = useState<Record<string, string>>({});
  const [error, report] = useState("");
  const base = alternate ?? rules;
  const { preview, issue } = useMemo(() => {
    try { return { preview: Object.keys(names).length ? nameSlots(base, names) : base }; }
    catch (e) { return { issue: (e as Error).message }; }
  }, [base, names]);
  function toggle() {
    report("");
    if (alternate) {
      convert(undefined); name(originalLabel); slots({});
      return;
    }
    try {
      const next = neutralSelection(rules);
      remember(label); convert(next); name(next.label);
    } catch (e) { report((e as Error).message); }
  }
  const disabled = !label.trim() || !preview;
  function submit(file: boolean) {
    try {
      if (!preview) return;
      const data = { ...preview, label: label.trim() };
      const safeName = Array.from(data.label.replace(/[<>:"/\\|?*\u0000-\u001F]/gu, "-")).slice(0, 75).join("");
      if (file) download("MMW-" + safeName + ".mmw.rules.json", ruleJSON(data));
      else saveRule(data);
      done(file ? "已请求下载独立规则文件。" : "已添加到本机收藏。可在其他副本的复用库中取用。");
    } catch (e) { report((e as Error).message); }
  }
  const title = variant || alternate ? "另存为通用实例" : rules.instance ? "保存通用实例" : "保存来源规则";
  return <Modal title={title} mark={Bookmark} close={close}>
    <div className="dialog-body form-stack">
      <label className="field">规则名称<input data-focus value={label} onChange={e => name(e.target.value)}/></label>
      {!rules.instance && !rules.field && <button className="link" onClick={toggle}>
        {alternate ? "返回保存来源规则" : "将选中条款另存为通用实例"}
      </button>}
      {base.instance && !!base.entities.length && <details className="slot-names">
        <summary>调整实体占位名 · {base.entities.length} 项</summary>
        <small>按用途命名，便于在其他副本选择。留用默认名称也可以。</small>
        {base.entities.map(e => <label className="field" key={e.id}>{e.kind} · {e.name}
          <input aria-label={"占位名 · " + e.kind + " · " + e.name}
            value={Object.hasOwn(names, e.id) ? names[e.id] : e.name}
            onChange={event => { slots({ ...names, [e.id]: event.target.value }); report(""); }}/>
        </label>)}
        {!!Object.keys(names).length && <button className="link" onClick={() => slots({})}>还原占位名</button>}
      </details>}
      {issue && <p role="alert" className="danger">{issue}</p>}
      {base.instance ? preview && <VariantPreview rules={preview} local={!!alternate || variant}/> : <>
        <p>保存{rules.field ? `选中字段及 ${rules.clauses.length - 1} 条随附来源` : `选中的 ${rules.clauses.length} 条效果`}、
          {rules.entities.length} 个实体占位及 {rules.cases.length} 个人数判例。
          规则中的{rules.context && "适用范围、"}固定文字、原文条款、宏和引用名会保留。请确认内容可用于其他副本。</p>
        {rules.context && <p className="rule-context">{ruleContext(rules)}</p>}
      </>}
      <small>保留本次调整的参数和标记位置，不含对照资料、原稿备份、注记或目标副本的绑定与改名。收藏仅限本机当前浏览器，换设备请下载规则。</small>
      {error && <p role="alert" className="danger">{error}</p>}
    </div>
    <div className="dialog-actions">
      <button className="quiet" disabled={disabled} onClick={() => submit(true)}><Download/>下载规则</button>
      <button className="accent" disabled={disabled} onClick={() => submit(false)}><Bookmark/>保存到收藏</button>
    </div>
  </Modal>;
}
