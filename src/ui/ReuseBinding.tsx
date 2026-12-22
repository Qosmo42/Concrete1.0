import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Bookmark, Check, TriangleAlert } from "lucide-react";
import { renderClause } from "../domain/render";
import { byPlace } from "../instances/basic";
import type { Excerpt } from "../domain/materials";
import { ExcerptPreview } from "./ExcerptPreview";
import { fixedText } from "../domain/ruleTerms";
import { ruleGroup } from "../domain/ruleGroups";
import { displayIndex, selectedField } from "../domain/ruleSearch";
import { currentRules, ruleContext, ruleProject, type RuleSet } from "../domain/rules";
import { templates, type Field } from "../domain/templates";
import { distinctAliases, emptyBindings, matchEntities, prepareTransfer, readSource, transferEntities, type Prepared } from "../domain/transfer";
import type { Editor } from "../useEditor";
import { scopeText } from "../domain/scopes";
import { ScopeBuilder } from "./ScopeBuilder";
import { BindingFields } from "./BindingFields";
import { FixedReview } from "./FixedReview";
import { relations } from "../domain/relations";
import { adjustments } from "../domain/ruleParameters";
import { RuleTuning, TuneLink } from "./RuleTuning";
import { AreaSketch, CountProbe, Timeline } from "./Probes";
import { focusAfterUpdate } from "./common";

type Props = {
  edit: Editor; initial: RuleSet; generic?: boolean; quote?: Excerpt; from?: string; field?: Field; sourceId: string;
  close: () => void; back: () => void; save: (rules: RuleSet) => void;
};

function Preview({ rules, ready, from }: { rules: RuleSet; ready?: Prepared; from?: string }) {
  const project = useMemo(() => ready?.project ?? ruleProject(rules), [ready, rules]);
  const index = useMemo(() => displayIndex(project, !ready), [project, ready]);
  const canTune = useMemo(() => new Set(adjustments(rules, true).map(group => group.i)), [rules]);
  const rows = ready?.clauses ?? project.phases[0].mechanics[0].clauses;
  const destination = ready && index.get(ready.focus.clause)?.m;
  const scope = destination && scopeText(destination, project.entities);
  const target = ready && from && index.get(ready.focus.clause)?.c;
  const grouped = target && ruleGroup(target.kind)?.key === from;
  return <>
    <div className="row">
      <h3>{ready ? "写入预览" : "来源内容"}</h3><span className="spacer"/>
      <small>{ready ? `新增 ${ready.added} 个实体` : "绑定完成后显示目标正文"}</small>
    </div>
    {scope && <p className="rule-context">{scope}</p>}
    {rows.map((c, i) => {
      const field = !ready && !i && from;
      const step = ready && from ? (i + 1) % rows.length : i;
      return <div className="sample-clause" key={i}>
        <div className="row step-heading">
        <b>{ready && index.get(c.id)?.number} {c.name || templates[c.kind].title}
          {ready && from && ready.focus.clause === c.id && <small className="good">　替换本栏</small>}
          {c.gap && <small className="gold">　待核</small>}
        </b>
        {canTune.has(step) && <><span className="spacer"/><TuneLink i={step} label={c.name || templates[c.kind].title}/></>}
        </div>
        <p className="rule-text">{field ? selectedField(c, field, index) : renderClause(c, index)}</p>
      </div>;
    })}
    {grouped && target.kind === "area" && <>
      {["扇形", "直线"].includes(target.values.shape) && !target.values.direction.trim() && !target.parameters?.direction &&
        <small className="gold">本条尚无朝向，写入后请补齐。示意图朝向正上方。</small>}
      <AreaSketch clause={target}/>
    </>}
    {grouped && target.kind === "repeat" && <Timeline clause={target}/>}
    {grouped && target.kind === "count" && <CountProbe clause={target} index={index}/>}
  </>;
}

export function ReuseBinding({ edit, initial, from, field, sourceId, close, back, save, quote, generic = false }: Props) {
  const [draft, update] = useState(initial);
  const rules = useMemo(() => currentRules(draft), [draft]);
  const [pick, choose] = useState(() => {
    const defaults = emptyBindings();
    if (generic) {
      const last = edit.rules.recall(sourceId, initial.entities, defaults.entities, edit.project.entities);
      defaults.entities = matchEntities(initial.entities, edit.project, last ?? new Map());
      defaults.aliases = distinctAliases(initial.clauses, edit.mechanic?.clauses ?? [], defaults.aliases);
    }
    return defaults;
  });
  const [creating, create] = useState(false);
  const [title, name] = useState(initial.label);
  const context = [rules.context?.phase, rules.context?.mechanic].filter(Boolean).join("\n");
  const [conditions, setConditions] = useState(() => [...(initial.context?.phaseRules ?? []), ...(initial.context?.mechanicRules ?? [])]);
  const [adopt, copy] = useState(!field && conditions.length > 0 && !context);
  const [scope, write] = useState(context);
  const [renameEmpty, rename] = useState(generic && !field && !edit.mechanic?.clauses.length && edit.mechanic?.title === "新机制");
  const scopes = adopt ? conditions : undefined;
  const preview = useRef<HTMLDivElement>(null);
  const [acknowledged, accept] = useState(false);
  const heading = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const { ready, error } = useMemo(() => {
    try {
      const dest = {
        project: edit.project, focus: edit.focus, field: field?.key,
        create: creating ? title : undefined, appendScope: adopt ? scope : undefined, scopeRules: scopes,
        nameEmpty: !creating && renameEmpty ? title : undefined,
      };
      return { ready: prepareTransfer(rules, dest, pick, from) };
    } catch (e) { return { error: (e as Error).message }; }
  }, [rules, edit.project, edit.focus, field, pick, from, creating, title, adopt, scope, scopes, renameEmpty]);
  const fixed = useMemo(() => fixedText(rules.clauses, rules.entities), [rules]);
  const extra = from ? rules.clauses.length - 1 : 0;
  const read = from === "value" && readSource(rules.clauses[0]);
  const group = ruleGroup(rules.clauses[0].kind);
  const grouped = group && group.key === from;
  const mismatch = !!ready?.caseIssues.length;
  const warnings = relations(rules.clauses, scopes);
  const needCheck = fixed.length > 0 || !!context || mismatch;
  const hasScope = !!context || !!initial.context?.phaseRules || !!initial.context?.mechanicRules;
  const canCompose = !field && !!initial.instance;
  const showConditions = canCompose ? adopt || !hasScope && !conditions.length :
    !field && adopt && !!(initial.context?.phaseRules || initial.context?.mechanicRules);
  function switchDestination(next: boolean) {
    if (generic) {
      const existing = edit.mechanic?.clauses ?? [];
      const previous = distinctAliases(initial.clauses, creating ? [] : existing, new Map());
      const suggested = distinctAliases(initial.clauses, next ? [] : existing, new Map());
      const aliases = new Map(pick.aliases);
      for (const [id, value] of suggested) {
        if (previous.get(id) === aliases.get(id)) aliases.set(id, value);
      }
      choose({ ...pick, aliases });
    }
    accept(false);
    create(next);
  }
  function saveVariant() {
    if (!adopt) {
      if (!initial.instance || !rules.context) return save(rules);
      const variant = { ...rules, entities: transferEntities(rules) };
      delete variant.context;
      return save(variant);
    }
    if (!conditions.length && !initial.context?.mechanicRules && !initial.context?.phaseRules) return save(rules);
    const variant = structuredClone(rules);
    const phaseCount = rules.context?.phaseRules?.length ?? 0;
    const previous = rules.context?.phaseRules;
    const keepPhase = !!phaseCount && JSON.stringify(conditions.slice(0, phaseCount)) === JSON.stringify(previous);
    const rest = conditions.slice(keepPhase ? phaseCount : 0);
    variant.context = {
      phase: rules.context?.phase ?? "", mechanic: rules.context?.mechanic ?? "",
      ...(keepPhase ? { phaseRules: previous } : {}), ...(rest.length ? { mechanicRules: rest } : {}),
    };
    if (!ruleContext(variant)) delete variant.context;
    variant.entities = transferEntities(variant, conditions);
    save(variant);
  }
  const confirm = !!ready && (!needCheck || acknowledged);
  const button = grouped ? "替换" + group.label : field ? "替换本栏" : creating ? "新建并插入" : `插入 ${rules.clauses.length} 条`;
  function revise(data: RuleSet) {
    update(data);
    accept(false);
  }
  function apply() {
    if (!confirm || !ready) return;
    const commit = () => {
      if (!edit.change((p, f) => {
        Object.assign(p, ready.project);
        Object.assign(f, ready.focus);
      })) return;
      edit.rules.remember(sourceId, transferEntities(rules, scopes), pick.entities);
      edit.setMode("编写"); edit.setPanel("属性");
      if (!field) edit.setDrawer(null);
      close();
      edit.setNotice((field ? "已替换「" + field.label + "」" : creating ? "已在当前阶段新建机制" : "已" + button) +
        (extra ? `，并带入 ${extra} 条来源` : "") + "，可一次撤销。");
    };
    if (field) focusAfterUpdate("field-" + (grouped ? group.anchor : field.key), commit);
    else commit();
  }
  const basic = sourceId === byPlace.id;
  const bindings = !grouped && <BindingFields generic={generic} scopes={scopes} edit={edit} pick={pick} choose={choose} rules={rules}
    sourceId={sourceId} field={field?.key} creating={creating} change={revise}/>;
  return <>
    <ExcerptPreview quote={quote}/>
    <div className="binding-columns" ref={heading} tabIndex={-1}>
      <div className="binding-fields">
        {basic && <section className="basic-help">
          <h3>对象、位置、玩家</h3>
          <p>{byPlace.summary}</p>
          <small>三个词条各自绑定。后续条款引用生成的名单，即可沿用这次选取的玩家身份。</small>
        </section>}
        {basic && bindings}
        {grouped && <section>
          <h3>{group.label}</h3><small>{group.detail}</small>
          {edit.clause && <p className="previous-parameters">原值　{selectedField(edit.clause, group.key, edit.index)}</p>}
        </section>}
        {!field && <section className="write-target">
          <label className="row">写入位置
            <select aria-label="写入位置" value={creating ? "new" : "current"} onChange={e => switchDestination(e.target.value === "new")}>
              <option value="current">当前机制 · {edit.mechanic?.title}</option>
              <option value="new">在同阶段新建机制</option>
            </select>
          </label>
          {generic && !field && !creating && edit.mechanic?.title === "新机制" && !edit.mechanic.clauses.length &&
            <label className="checkbox"><input type="checkbox" checked={renameEmpty} onChange={e => rename(e.target.checked)}/>
              以「{title}」命名空机制
            </label>}
          {creating && <input aria-label="新机制名称" value={title} onChange={e => name(e.target.value)}/>}
        </section>}
        {(hasScope || canCompose) && <section className="scope-import">
          {hasScope && <h3>来源适用范围</h3>}
          {hasScope && (!adopt || context) && <p className="rule-context">{ruleContext(rules)}</p>}
          {!field && (hasScope || !!conditions.length) && <label className="checkbox"><input type="checkbox" checked={adopt}
            onChange={e => { copy(e.target.checked); accept(false); }}/>
            {creating ? "用作新机制总句" : "追加在现有机制总句之后"}
          </label>}
          {adopt && !!context && <label className="field">核对总句中的固定用词
            <textarea aria-label="带入的机制总句" rows={3} value={scope} onChange={e => write(e.target.value)}/>
          </label>}
          {showConditions &&
            <ScopeBuilder rows={conditions} quote={quote} entities={rules.entities} preview={false} change={rows => {
              setConditions(rows); accept(false);
              if (canCompose) copy(!!rows.length || hasScope);
            }}/>}
          {canCompose && !adopt && (hasScope || !!conditions.length) && <small>此次写入和保存的变体都不含总句。</small>}
        </section>}
        {!basic && bindings}
        <RuleTuning rules={draft} initial={initial} quote={quote} change={revise} scopes={scopes} expanded={grouped || generic}/>
      </div>
      <div className="binding-preview" ref={preview}>
        <button className="link jump-binding" onClick={() => heading.current?.scrollTo(0, 0)}><ArrowUp/>返回绑定</button>
        <Preview ready={ready} rules={rules} from={from}/>
        {rules.pending.length > 0 && <small className="gold">{rules.pending.length} 条有待核标记。来源注记留在原工程。</small>}
        <FixedReview items={fixed} rules={rules} change={revise}/>
        {!!extra && <p className="gold">将在当前条款前插入 {extra} 条来源，原条款编号随之更新。</p>}
        {!!read && <p className="gold">读取内容与引用条款会一起指向所选来源。</p>}
        <small>{generic ? "插入后可独立改动条款、调整动作顺序和重新绑定。请按本副本资料核实时序和数值。" : "只有已绑定的用词与引用随目标改变。请按目标副本核对时序、数值和固定文字，再补充依据。"}</small>
      </div>
    </div>
    <div className="binding-status">
      <button className="link jump-binding" onClick={() => preview.current?.scrollIntoView({ block: "start" })}>
        <ArrowDown/>{ready ? "查看写入预览" : "查看来源内容"}
      </button>
      {error && <p className="gold row" role="status"><TriangleAlert/>{error}</p>}
      {ready?.caseIssues.map((message, i) => <p key={i} className="gold">{message}</p>)}
      {needCheck && <label className="checkbox">
        <input type="checkbox" checked={acknowledged} onChange={e => accept(e.target.checked)}/>
        {fixed.length || context ? <>已核对固定文字{context && "及适用范围"}{mismatch && "和判例差异"}，保留未绑定的原词、编号和宏</> : "已核对人数判例差异，保留原预期供后续检查"}
      </label>}
      {warnings.map(({ message }, i) => <p key={i} className="gold">{message} 可在对应条款的参数中调整。</p>)}
      {!error && !needCheck && !warnings.length && <small className="good">引用与字段检查通过，可在插入后继续调整。</small>}
    </div>
    <footer className="dialog-actions">
      <button className="quiet" onClick={back}><ArrowLeft/>重新选取</button>
      <button className="link" onClick={saveVariant}><Bookmark/>{initial.instance ? "保存实例变体" : "保存来源规则"}</button>
      <span className="spacer"/>
      <button className="accent" disabled={!confirm} onClick={apply}><Check/>{button}</button>
    </footer>
  </>;
}
