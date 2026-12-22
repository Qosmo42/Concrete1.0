import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bookmark, FileInput, LibraryBig, Search, Trash2, X } from "lucide-react";
import { key, type Clause } from "../domain/model";
import type { Excerpt } from "../domain/materials";
import { availableTargets, commonTerms, fileSource, ruleHits, searchRules, type RuleHit, type RuleSource } from "../domain/ruleSearch";
import { collectRules, ruleContext, ruleProject, type RuleSet } from "../domain/rules";
import { templates, type Field } from "../domain/templates";
import { families, instanceRules, instances } from "../instances";
import { byPlace } from "../instances/basic";
import { tips } from "../instances/tips";
import { profiles } from "../examples/profiles";
import { indexReadings, matchingReadings, type Reading } from "../examples/review";
import reportText from "../../docs/机制工坊-通用实例与复核.md?raw";
import { ReadingGuide } from "./ReadingGuide";
import { examples } from "../examples";
import { formalExamples } from "../examples/formal";
import { exampleTerms } from "../examples/entityNames";
import { forgetRule, type Bookmark as Saved } from "../ruleLibrary";
import { readJSON } from "../storage";
import type { Editor } from "../useEditor";
import { dutyCode, IconButton, Modal } from "./common";
import { SaveRule } from "./SaveRule";
import { ReuseBinding } from "./ReuseBinding";

type Props = { edit: Editor; close: () => void; field?: Field; excerpt?: Excerpt; returnToCatalog?: () => void };
type Selection = { rules: RuleSet; sourceId: string; generic?: boolean; from?: string; target?: Field };
type Actions = { next: (selection: Selection) => void; save: (rules: RuleSet) => void };

const readings = indexReadings(reportText);
const positionSelection = (): Selection => ({ rules: instanceRules(byPlace), sourceId: byPlace.id, generic: true });
const uses = new Map(examples.flatMap(({ project }) => project.phases.flatMap(p => p.mechanics.map(m =>
  [profiles[m.id][0], {
    label: dutyCode(project) + " · " + m.title,
    aliases: [dutyCode(project) + m.title, project.short.replace(/\s/g, "") + m.title,
      project.name.replace(/\s/g, "") + m.title, ...m.clauses.map(c => c.name)].join(" "),
    duty: project.duty, mechanic: m.id,
  }] as const))));
const genericSources: RuleSource[] = instances.map(({ id, family, summary, project }) => ({
  id: "instance-" + id, group: "通用实例", label: family, family, summary, instance: true, project, known: [],
  aliases: [uses.get(id)?.aliases, ...readings.get(id)!.flatMap(r => [r.text, r.operation, r.parameters])].join(" "),
}));
const originals: RuleSource[] = examples.map(({ project }) => ({
  id: project.duty, group: dutyCode(project), label: dutyCode(project), project, known: exampleTerms[project.duty],
}));

const parameterized: RuleSource[] = formalExamples.map(({ project }) => ({
  id: "formal-" + project.duty, group: dutyCode(project), label: dutyCode(project), project, known: [],
}));

export function ReuseDialog({ edit, close, field, excerpt, returnToCatalog }: Props) {
  const saved = edit.shelf;
  const { file, openFile } = edit.rules;
  const initialQuery = excerpt?.text.trim().slice(0, 240).replace(/\s+/g, " ") ?? "";
  const [query, search] = useState(initialQuery);
  const [group, filter] = useState(edit.dialog === "instances" || excerpt ? "通用实例" : "");
  const [family, setFamily] = useState("");
  const [original, compare] = useState(false);
  const builtins = original ? originals : parameterized;
  const [chosen, select] = useState(() => {
    if (edit.dialog !== "instances") return "";
    const id = profiles[edit.focus.mechanic]?.[0];
    return id && uses.get(id)?.duty === edit.project.duty ? "instance-" + id + ":" + id : "";
  });
  const [selection, configure] = useState<Selection | undefined>(() => edit.dialog === "byPlace" ? positionSelection() : undefined);
  const [saving, save] = useState<RuleSet>();
  const [message, report] = useState("");
  const [error, warn] = useState("");
  const [loading, load] = useState(false);
  const importer = useRef<HTMLInputElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (chosen && !selection) list.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [chosen, selection]);
  const sources = useMemo<RuleSource[]>(() => [
    ...genericSources, ...builtins, { id: "local", group: "本工程", label: "本工程", project: edit.project },
    ...saved.items.map(item => ({
      id: item.id, group: "收藏", label: "收藏", known: [], project: ruleProject(item.rules), rulesOnly: true, field: item.rules.field, instance: item.rules.instance,
    })),
    ...(file ? [file] : []),
  ], [edit.project, file, saved, builtins]);
  const hits = useMemo(() => ruleHits(sources, edit.clause, field?.key), [sources, edit.clause, field]);
  const found = useMemo(() => matchingReadings(readings, query), [query]);
  const direct = searchRules(hits, group, query);
  const phrases = group === "通用实例" ? hits.filter(hit => hit.source.family && found.has(hit.mechanic.id))
    .sort((a, b) => found.get(b.mechanic.id)!.score - found.get(a.mechanic.id)!.score) : [];
  const matches = [...new Set([...phrases, ...direct])].filter(hit => !family || hit.source.family === family);
  const current = matches.find(hit => hit.id === chosen) ?? matches[0];
  const suggestions = !current && group === "通用实例" ? commonTerms(hits, query) : [];
  const bookmark = saved.items.find(item => item.id === current?.source.id);
  const related = current && builtins.includes(current.source) && profiles[current.mechanic.id]?.[0];
  const genericHit = related && hits.find(item => item.source.family && item.mechanic.id === related);
  const groups = ["通用实例", "", "本工程", "收藏", ...(file ? ["文件"] : []), ...builtins.map(s => s.group)];
  const actions: Actions = { next: item => { report(""); configure(item); }, save };
  function changeGroup(value: string) {
    filter(value); setFamily(""); report(""); warn("");
    select(value === "本工程" ? "local:" + edit.focus.mechanic : "");
  }
  async function read(input: File) {
    load(true); warn(""); report("");
    try {
      const body = await readJSON(input);
      if (!importer.current) return;
      openFile({ ...fileSource(body, input.name), id: key() });
      search(""); changeGroup("文件");
    } catch (e) {
      warn((e as Error).message);
    } finally { load(false); }
  }
  function forget(item: Saved) {
    edit.confirm({ title: "删除这份收藏？", detail: "只移除本机的「" + item.rules.label + "」。已插入的条款不受影响。",
      accept: () => {
        try {
          forgetRule(item); edit.refreshShelf(); select(""); report("已移除收藏。");
        } catch (e) { warn((e as Error).message); }
      },
    });
  }
  const title = field ? "跨副本沿用 · " + field.label : "跨副本复用";
  const status = error || saved.error || message;
  const fromText = excerpt && initialQuery === query && !selection ? (excerpt.text.trim().length > 240 ? "按选文前 240 字查找" : "按选文查找") +
    "，数值由你确认。" : "";
  return <Modal title={title} close={close} mark={LibraryBig} className="reuse-dialog" large>
    <div className="reuse-steps">
      <b aria-current={!selection ? "step" : undefined}>01　选规则</b><ArrowRight/>
      <b aria-current={selection ? "step" : undefined}>02　绑定与预览</b><span className="spacer"/>
      <span className="clip" title={edit.mechanic?.title}>当前　{dutyCode(edit.project)} · {edit.mechanic?.title}</span>
    </div>
    {status && <p className={error || saved.error ? "danger shelf-info" : "good shelf-info"} role="status">{status}</p>}
    {fromText && !status && <p className="shelf-info">{fromText}</p>}
    <div className="reuse-browser" hidden={!!selection}>
      <div className="catalog-head">
        <div className="row">
          {returnToCatalog && <IconButton label="返回句式库" icon={ArrowLeft} onClick={returnToCatalog}/>}
          <Search/>
          <input data-focus ref={searchBox} aria-label="查找跨副本规则" value={query} placeholder="搜索行为或条款，如「逐击 分摊」「断线」"
            onChange={e => { search(e.target.value); select(""); }}/>
          {query && <IconButton label="清空复用搜索" icon={X} onClick={() => search("")}/>}
          {group === "通用实例" && <select aria-label="筛选实例类别" value={family} className="instance-category"
            onChange={e => { setFamily(e.target.value); select(""); }}>
            <option value="">全部类别</option>
            {families.map(name => <option key={name}>{name}</option>)}
          </select>}
          <input type="file" aria-label="选择来源文件" ref={importer} hidden accept=".json" onChange={e => {
            const chosenFile = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (chosenFile) void read(chosenFile);
          }}/>
          <button className="outline-button" disabled={loading} onClick={() => importer.current?.click()}
            title="选择 .mmw.json 工程或 .mmw.rules.json 规则，只读且不会切换当前工程">
            <FileInput/>{loading ? "正在读取" : "打开来源文件"}
          </button>
        </div>
        <div className="row catalog-filters">
          {!field && <button className="by-place" title="分别选择对象、位置和玩家" onClick={() => configure(positionSelection())}>按位置选人</button>}
          {groups.map(g => <button key={g} aria-pressed={group === g} onClick={() => changeGroup(g)}>
            {g || "全部"}{g === "收藏" && <span>{saved.items.length}</span>}
          </button>)}
          {file && <IconButton icon={X} label="关闭来源文件" title={"关闭「" + file.label + "」及其临时绑定"}
            onClick={() => { openFile(); if (group === "文件") changeGroup(""); }}/>}
          <span className="spacer"/><small aria-live="polite">{matches.length} 组{field && "可用"}</small>
        </div>
      </div>
      {!!current && <div className="reuse-columns">
        <div ref={list} className="rule-list" key={group + family + query}>
          {matches.map(hit => <button key={hit.id} aria-pressed={current === hit} onClick={() => select(hit.id)}
            className={hit.source.family ? "instance-choice" : undefined}>
            <small>{hit.source.family || hit.source.group}</small><span>{hit.mechanic.title || "未命名机制"}</span>
            <span className="spacer"/><small>{hit.choices.length}{hit.source.family ? " 条" : ""}</small>
          </button>)}
        </div>
        <RuleChooser key={current.id} hit={current} field={field} target={edit.clause} actions={actions}
          matched={current.source.family ? found.get(current.mechanic.id)?.rows : undefined}
          seeExample={current.source.family ? () => {
            const sample = uses.get(current.mechanic.id)!;
            const target = parameterized.find(s => s.project.duty === sample.duty)!;
            compare(false); search(""); changeGroup(target.group); select(target.id + ":" + sample.mechanic);
          } : undefined}
          toggleVersion={related ? () => {
            compare(!original);
            const nextSource = (original ? parameterized : originals).find(s => s.group === current.source.group);
            select(nextSource!.id + ":" + current.mechanic.id);
          } : undefined} genericHit={genericHit || undefined} useGeneric={hit => {
            changeGroup("通用实例"); search(hit.mechanic.title); select(hit.id);
          }} remove={bookmark ? () => forget(bookmark) : undefined}/>
      </div>}
      {!current && <div className="rule-empty">
        <LibraryBig/><h3>{group === "收藏" && !saved.items.length ? "还没有收藏" : "没有匹配的规则"}</h3>
        <p>{group === "收藏" && !saved.items.length ? "在跨副本复用中勾选任意条款，点「收藏或下载」，以后可从这里反复取用。" :
          field ? "仅显示能填入本栏的字段。可以减少关键词或切换来源。" : "可以减少关键词、切换来源，或另选一个含条款的工程文件。"}</p>
        {!!suggestions.length && <div className="reading-terms">
          <small>从这句话中选词，查找全部类别的实例</small>
          {suggestions.map(({ word }) => <button key={word} type="button" className="outline-button"
            aria-label={"用“" + word + "”查实例"} onClick={() => { changeGroup("通用实例"); search(word); }}>{word}</button>)}
        </div>}
        {!field && group === "通用实例" && <button className="outline-button" onClick={() => configure(positionSelection())}>
          组合对象、位置和玩家
        </button>}
        <button className="outline-button" onClick={() => { search(""); changeGroup(group === "通用实例" ? group : ""); }}>显示全部</button>
      </div>}
    </div>
    {selection && <ReuseBinding edit={edit} quote={excerpt} field={selection.target ?? field} generic={selection.generic} initial={selection.rules} from={selection.from} sourceId={selection.sourceId}
      close={close} save={save} back={() => {
        configure(undefined); report("");
        requestAnimationFrame(() => searchBox.current?.focus());
      }}/>}
    {saving && <SaveRule rules={saving} close={() => save(undefined)} done={info => {
      save(undefined); edit.refreshShelf(); report(info); warn("");
    }}/>}
  </Modal>;
}

function RuleChooser({ hit, field, target, actions, remove, genericHit, useGeneric, toggleVersion, seeExample, matched }: {
  matched?: Reading[];
  seeExample?: () => void;
  toggleVersion?: () => void;
  genericHit?: RuleHit; useGeneric: (hit: RuleHit) => void;
  hit: RuleHit; field?: Field; target?: Clause; actions: Actions; remove?: () => void;
}) {
  const { choices, source, mechanic } = hit;
  const single = !!field || !!source.field;
  const [selected, choose] = useState(() => new Set((single ? choices.slice(0, 1) : choices).map(o => o.id)));
  const [related, include] = useState(!!source.field || !!source.instance);
  const [where, writeTo] = useState("");
  const destinations = source.field && !field ? availableTargets(target, choices[0].clause, source.field) : [];
  const destination = field ?? destinations.find(f => f.key === where) ?? destinations[0];
  const prepared = useMemo(() => {
    const rows = choices.filter(o => selected.has(o.id));
    const from = rows[0]?.field;
    if (!rows.length) return { error: "请选择条款。" };
    try {
      const pick = {
        project: source.project, mechanic, ids: rows.map(row => row.clause.id),
        label: from && !source.field ? mechanic.title + " · " + rows[0].label : mechanic.title, field: from, known: source.known,
      };
      const simple = collectRules(pick);
      let full = simple;
      let reason = "";
      if (simple.external.length) {
        try { full = collectRules({ ...pick, includeDependencies: true }); }
        catch (e) { reason = (e as Error).message; }
      }
      const extra = full.clauses.length - simple.clauses.length;
      const rules = related ? full : simple;
      if (source.instance && !from) rules.instance = true;
      return { rules, extra, from, reason };
    } catch (e) { return { error: (e as Error).message }; }
  }, [choices, selected, source, mechanic, related]);
  const { rules, from } = prepared;
  function toggle(id: string) {
    const next = single ? new Set<string>() : new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    choose(next);
  }
  return <div className="rule-choice">
    <div className="row choice-head">
      <h3>{mechanic.title}</h3>
      <small className="clip">{source.family ? "通用实例" : source.label + " · " + hit.path}</small>
      <span className="spacer"/>
      {remove && <IconButton label="删除这份收藏" icon={Trash2} onClick={remove}/>}
      {!single && <button className="link" onClick={() => choose(new Set(selected.size === choices.length ? [] : choices.map(o => o.id)))}>
        {selected.size === choices.length ? "全不选" : "全选"}
      </button>}
    </div>
    <div className="rule-checks">
      {source.summary && <p className="instance-description">{source.summary}</p>}
      {source.family && <details className="instance-tip">
        <summary>改用到其他副本时，哪些参数要一起看？</summary>
        <p>{tips[mechanic.id]}</p>
        {seeExample && <button className="link" onClick={seeExample}>对照参数版 · {uses.get(mechanic.id)?.label}<ArrowRight/></button>}
      </details>}
      {source.family && <ReadingGuide rows={readings.get(mechanic.id)!} matched={matched} clauses={mechanic.clauses}
        choose={single ? undefined : step => {
          choose(new Set([choices[step].id]));
          include(true);
        }}/>}
      {toggleVersion && <div className="row version-choice"><small>{originals.includes(source) ? "原始示例" : "通用参数版 · 保留示例用词"}</small>
        <button className="link" onClick={toggleVersion}>{originals.includes(source) ? "回到通用参数版" : "对照原始示例"}</button>
      </div>}
      {genericHit && <button className="use-generic" onClick={() => useGeneric(genericHit)}><LibraryBig/>
        换用通用实例「{genericHit.mechanic.title}」<ArrowRight/>
      </button>}
      {rules?.context && <p className="rule-context">{ruleContext(rules)}</p>}
      {choices.map(o => <label key={o.id}>
        <input type={single ? "radio" : "checkbox"} name="rule-selection" checked={selected.has(o.id)} onChange={() => toggle(o.id)}/>
        <span><span className="row"><b>{o.number} {o.clause.name || templates[o.clause.kind].title}</b><small>{o.label}</small>
          {(o.clause.gap || o.clause.impact) && <small className="gold">待核</small>}
        </span><span className="rule-text">{o.text}</span></span>
      </label>)}
    </div>
    <div className="choice-status">
      {!!source.field && !field && (destination ? <label className="row target-field">
        <span className="clip">写入「{target?.name}」</span>
        <select aria-label="选择当前条款的目标栏" value={destination.key} onChange={e => writeTo(e.target.value)}>
          {destinations.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
      </label> : <small className="gold">单栏规则。请先选中包含兼容字段的条款，再从此处沿用。</small>)}
      {!!prepared.extra && <label className="checkbox"><input type="checkbox" checked={related} onChange={e => include(e.target.checked)}/>
        连同 {prepared.extra} 条来源一起带入{single && "，放在当前条款前"}
      </label>}
      {prepared.reason && <small className="gold">无法一并带入。{prepared.reason}</small>}
      <small aria-live="polite">{rules ? (single ? destination ? "将替换当前「" + destination.label + "」" : "仅供浏览" : `选中 ${rules.clauses.length} 条`) +
        `　·　${rules.entities.length} 个实体　·　${rules.external.length} 个外部引用` +
        (rules.cases.length ? `　·　${rules.cases.length} 个判例` : "") : prepared.error}</small>
    </div>
    <div className="row choice-buttons">
      <button className="outline-button" disabled={!rules} onClick={() => rules && actions.save(rules)}>
        <Bookmark/>收藏或下载
      </button>
      <span className="spacer"/>
      <button className="accent" disabled={!rules || single && !destination}
        onClick={() => rules && actions.next({ rules, from, target: destination, sourceId: source.id, generic: source.instance || parameterized.includes(source) })}>绑定与预览<ArrowRight/></button>
    </div>
  </div>;
}
