import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bookmark, Check, SlidersHorizontal } from "lucide-react";
import { holders } from "../domain/entities";
import { indexProject } from "../domain/model";
import { relations } from "../domain/relations";
import { renderClause } from "../domain/render";
import { adjustments } from "../domain/ruleParameters";
import { scopeEntityIds, scopeText } from "../domain/scopes";
import { emptyBindings, retargetMechanic } from "../domain/transfer";
import type { Editor } from "../useEditor";
import { EntityMapping } from "./BindingFields";
import { RuleTuning, TuneLink } from "./RuleTuning";
import { ScopeBuilder } from "./ScopeBuilder";
import { Modal } from "./common";
import { SaveRule } from "./SaveRule";
import { neutralVariant } from "../instances/variant";
import type { RuleSet } from "../domain/rules";

export function MechanicTuning({ edit }: { edit: Editor }) {
  const { project, focus } = edit;
  const original = edit.mechanic!;
  const [draft, change] = useState(original);
  const [pick, choose] = useState(() => ({ ...emptyBindings(), entities: new Map(project.entities?.map(e => [e.id, e])) }));
  const top = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [accepted, accept] = useState(false);
  const [saving, save] = useState<RuleSet>();
  const [notice, report] = useState("");
  const counts = new Map<string, number>();
  const count = (id: string) => counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const id of scopeEntityIds(draft.scopeRules)) count(id);
  for (const c of draft.clauses) for (const holder of holders(c)) for (const mark of holder.mentions ?? []) count(mark.entity);
  const active = project.entities?.filter(e => counts.has(e.id)) ?? [];
  const canTune = useMemo(() => new Set(adjustments(original, true).map(group => group.i)), [original]);
  const { result, error } = useMemo(() => {
    try { return { result: retargetMechanic(project, focus, draft, pick.entities) }; }
    catch (e) { return { error: (e as Error).message }; }
  }, [project, focus, draft, pick]);
  const next = result?.project ?? project;
  const mechanic = result?.mechanic ?? original;
  const index = useMemo(() => indexProject(next), [next]);
  const scope = scopeText(mechanic, next.entities);
  const differences = result?.issues.filter(issue => issue.field === "cases") ?? [];
  const warnings = relations(mechanic.clauses, mechanic.scopeRules);
  const errors = result?.issues.filter(issue => issue.level === "阻塞") ?? [];
  const close = () => edit.open(null);
  function keep() {
    if (!result) return;
    try {
      save(neutralVariant(result.project, result.mechanic));
    } catch (error) {
      edit.confirm({ title: "暂时无法另存为通用实例", detail: (error as Error).message });
    }
  }
  function apply() {
    if (!result || errors.length || (differences.length && !accepted)) return;
    if (!edit.change(p => Object.assign(p, result.project))) return;
    edit.setNotice("已调整当前机制，原实例和其他机制的实体绑定未变。可一次撤销。");
    close();
  }
  return <Modal title="调整本机制" mark={SlidersHorizontal} close={close} large className="reuse-dialog local-tuning">
    <div className="reuse-steps">
      <span className="clip">{original.title}</span><span className="spacer"/>
      <small>仅修改本机制的 {original.clauses.length} 条款和总句</small>
    </div>
    <div className="binding-columns" ref={top}>
      <div className="binding-fields">
        <section>
          <ScopeBuilder rows={draft.scopeRules ?? []} entities={project.entities} preview={false} change={rows => {
            const next = { ...draft };
            if (rows.length) next.scopeRules = rows;
            else delete next.scopeRules;
            change(next); accept(false);
          }}/>
        </section>
        {!!active.length && <details className="local-entities">
          <summary>改绑本机制实体 · {active.length} 项</summary>
          <small>可改用已有实体或新建。其他机制和阶段总句继续使用原来的实体。</small>
          {active.map(e => <EntityMapping key={e.id} edit={edit} pick={pick} count={counts.get(e.id)!} source={e} generic
            choose={next => { choose(next); accept(false); }}/>)}
        </details>}
        <RuleTuning rules={draft} initial={original} scopes={draft.scopeRules} change={m => { change(m); accept(false); }} expanded current/>
      </div>
      <div className="binding-preview" ref={preview}>
        <button className="link jump-binding" onClick={() => top.current?.scrollTo(0, 0)}><ArrowUp/>返回参数</button>
        <h3>{result ? "调整预览" : "当前正文"}</h3>
        {scope && <p className="rule-context">{scope}</p>}
        {mechanic.clauses.map((c, i) => {
          const body = renderClause(c, index);
          const changed = body !== renderClause(original.clauses[i], edit.index);
          return <div className="sample-clause" key={c.id}>
            <div className="row step-heading">
              <b>{index.get(c.id)!.number} {c.name} {changed && <small className="good">已改</small>}</b>
              <span className="spacer"/>
              {canTune.has(i) && <TuneLink i={i} label={c.name}/>}
            </div>
            <p className="rule-text">{body}</p>
          </div>;
        })}
        <small>选“应用调整”写入草稿。更换动作、增删条件或修改个别实体，请在条款的参数属性中操作。</small>
      </div>
    </div>
    <div className="binding-status">
      <button className="link jump-binding" onClick={() => preview.current?.scrollIntoView({ block: "start" })}>
        <ArrowDown/>查看调整预览
      </button>
      {notice && <p className="good" role="status">{notice}</p>}
      {error && <p className="gold" role="status">{error}</p>}
      {result?.issues.map(({ message }, i) => <p key={i} className="gold">{message}</p>)}
      {warnings.map(({ message, clause }, i) => <p key={i} className="gold">{index.get(clause)?.number} {message} 可在对应条款的参数中调整。</p>)}
      {result && !result.issues.length && !warnings.length && <small className="good">引用与字段检查通过。新增 {result.added} 个实体。</small>}
      {!!differences.length && <label className="checkbox">
        <input type="checkbox" checked={accepted} onChange={e => accept(e.target.checked)}/>已核对差异，保留原判例预期
      </label>}
    </div>
    <footer className="dialog-actions">
      <button className="link" onClick={keep} disabled={!result || !!errors.length || !!differences.length && !accepted}>
        <Bookmark/>另存为通用实例
      </button>
      <span className="spacer"/>
      <button className="quiet" onClick={close}>取消</button>
      <button className="accent" disabled={!result || !!errors.length || !!differences.length && !accepted} onClick={apply}>
        <Check/>应用调整
      </button>
    </footer>
    {saving && <SaveRule rules={saving} variant close={() => save(undefined)} done={info => {
      save(undefined); edit.refreshShelf(); report(info);
    }}/>}
  </Modal>;
}
