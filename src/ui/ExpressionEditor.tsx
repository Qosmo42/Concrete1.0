import { ChevronUp, RotateCcw, UnfoldVertical, X } from "lucide-react";
import { actionLinks, locate, move, type Atom, type Expression, type Project } from "../domain/model";
import { addEntity, editMentions, entityTypes, setSingleEntity } from "../domain/entities";
import { fieldType, inputsFor, operations, optionsFor } from "../domain/operations";
import { explicitCount } from "../domain/headcounts";
import { scaleWords } from "../domain/modifiers";
import { activeParameter, argumentFor, atomFor, composeInput, joinsFor, linkText, removePart, renderExpression, setExpression, setInput, setLink } from "../domain/parameters";
import type { Field } from "../domain/templates";
import { focusAfterUpdate, IconButton } from "./common";
import { splitAction } from "../domain/splitActions";
import { categoryOf } from "../domain/catalog";
import { PatternPicker } from "./PatternPicker";
import { ParameterInput, type ParametersContext } from "./ParameterInputs";

export function ActionOptions({ ids, label = "句式" }: { ids: string[]; label?: string }) {
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const group = ids.length < 10 ? label : categoryOf(id);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(id);
  }
  return [...groups].map(([group, values]) => <optgroup label={group} key={group}>
    {values.map(id => <option key={id} value={"op:" + id}>{operations[id].name}</option>)}
  </optgroup>);
}

type Props = ParametersContext & {
  field: Field; expression: Expression; previous: string; manual: (text: string) => void;
};

type PartProps = {
  atom: Atom; prefix: string; title: string; context: ParametersContext;
  update: (apply: (target: Atom, project: Project) => void, group?: string) => void;
};

function PartInputs({ atom, prefix, title, context, update }: PartProps) {
  const { edit } = context;
  return <div className="parameter-grid">
    {Object.entries(operations[atom.op].fields).map(([name, spec]) => {
      if (!activeParameter(atom, spec)) return null;
      const id = prefix + "-" + name;
      const label = title + " · " + spec.label;
      const child = atom.inputs?.[name];
      const choices = inputsFor(spec);
      function compose(op: string) {
        focusAfterUpdate(choices.includes(op) ? id + "-input" : id, () => update((target, project) => {
          if (op.startsWith("ref:")) {
            setInput(target, name);
            target.args[name] = { ref: op.slice(4) };
          } else if (op.startsWith("entity:")) {
            const entity = project.entities?.find(e => e.id === op.slice(7));
            if (!entity) throw Error("请选择本副本中的实体。");
            setInput(target, name);
            target.args[name] = entity.name;
            setSingleEntity(target, name, entity.id);
          } else composeInput(target, name, op, edit.index, project.entities);
        }));
      }
      const results = child && spec.type === "term" ? context.sources.filter(row => spec.accepts.includes(row.c.output)) : [];
      const entities = child && spec.type === "term" ? edit.project.entities?.filter(e => entityTypes(spec.words).includes(e.kind)) : [];
      const factor = operations[atom.op].fields.factor;
      const amount = factor?.when?.field === name ? scaleWords[String(atom.args[name])] : undefined;
      const limit = explicitCount(operations[atom.op].fields, name, String(atom.args[name]));
      const picker = limit ? <button type="button" className="link" aria-label={"展开人数 · " + label}
        onClick={() => focusAfterUpdate(prefix + "-threshold", () => update(d => Object.assign(d.args, limit)), true)}>
        展开人数
      </button> : amount ? <button type="button" className="link" aria-label={"倍率 × " + amount + " · " + label}
        onClick={() => focusAfterUpdate(prefix + "-factor", () => update(d => {
          d.args[name] = "乘";
          d.args.factor = amount;
        }), true)}>倍率 × {amount}</button> : !!choices.length && <select className={child ? "input-kind" : "compose-trigger"}
        id={id + "-input"} aria-label={child ? label : "组合" + label} value={child?.op ?? ""}
        onChange={e => compose(e.target.value)}>
        <option value="" disabled={!child}>{child ? "改用单个词条或引用" : "组合"}</option>
        {results.length > 0 && <optgroup label="改用命名结果">
          {results.map(row => <option key={row.c.id} value={"ref:" + row.c.id}>
            {row.m === edit.mechanic ? "" : row.path}{row.number} {row.c.values.alias}
          </option>)}
        </optgroup>}
        {!!entities?.length && <optgroup label="改用本副本实体">
          {entities.map(e => <option key={e.id} value={"entity:" + e.id}>{e.name} · {e.kind}</option>)}
        </optgroup>}
        <optgroup label="组合">
          {choices.map(op => <option key={op} value={op}>{operations[op].name}</option>)}
        </optgroup>
      </select>;
      if (child) return <section className="input-expression" key={name}>
        <label htmlFor={id + "-input"}>{spec.label}</label>
        {picker}
        <PartInputs context={context} atom={child} prefix={id} title={label}
          update={(apply, group) => update((parent, p) => apply(parent.inputs![name], p), group)}/>
      </section>;
      return <ParameterInput {...context} key={name} spec={spec} label={label} id={id} compose={picker}
        excerptUnit={name === "n" && typeof atom.args.unit === "string" ? atom.args.unit : undefined}
        mentions={atom.mentions?.filter(m => m.field === name)}
        expand={input => focusAfterUpdate(id + "-input", () => update(target => setInput(target, name, input)))}
        create={(kind, text) => update((target, p) => {
          const entity = addEntity(p, kind, text);
          setSingleEntity(target, name, entity.id);
          target.args[name] = entity.name;
        })}
        value={argumentFor(atom, name, spec)} set={(value, typing, entity) => update(target => {
          const old = target.args[name];
          if (typing && typeof old === "string" && typeof value === "string") {
            editMentions(target, name, old, value, edit.project.entities);
          } else setSingleEntity(target, name, entity);
          target.args[name] = value;
        }, typing ? id : "")}/>;
    })}
  </div>;
}

export function ExpressionEditor({ field, expression, previous, manual, ...context }: Props) {
  const { edit } = context;
  const { key, label } = field;
  const c = edit.clause!;
  const { items, join } = expression;
  const type = fieldType(key);
  const options = optionsFor(c, key);
  const joins = joinsFor(key);
  const perLink = items.length > 2 && type === "动作";
  const text = renderExpression(expression, c, edit.index);
  const update = (fn: (draft: Expression, project: Project) => void, group = "") => {
    edit.change((p, focus) => fn(locate(p, focus).clause!.parameters![key], p), group && c.id + group);
  };
  function restore() {
    edit.confirm({
      title: "恢复原手写内容？", detail: "将停用本栏参数，恢复手写时的文字和绑定。可撤销。",
      accept: () => edit.change((p, focus) => setExpression(locate(p, focus).clause!, key)),
    });
  }
  function flatten() {
    edit.confirm({
      title: "将生成句转成文字？",
      detail: "以当前生成句继续手写。此栏的参数和动态引用会转成固定文字" + (previous ? "，覆盖先前的手写内容" : "") + "。可撤销。",
      accept: () => manual(text),
    });
  }
  return <div className="field expression">
    <div className="row field-label">
      <b>{label}</b><span className="spacer"/>
      <PatternPicker edit={edit} field={field} quote={context.quote}/>
      {previous && <button type="button" className="link" title={"恢复手写 · " + previous.slice(0, 100)}
        aria-label={"恢复" + label + "原输入"} onClick={restore}><RotateCcw/>原输入</button>}
      <button type="button" className="link" aria-label={label + "转成文字"} onClick={flatten}>转成文字</button>
    </div>
    <div className="expression-body">
      {join && !perLink && <label className="row joined">组合方式
        <select id={"field-" + key + "-join"} aria-label={label + "组合方式"} value={join} onChange={e => update(d => { d.join = e.target.value as Expression["join"]; })}>
          {joins.map(j => <option key={j}>{j}</option>)}
        </select>
      </label>}
      {items.map(({ op }, i) => {
        const split = splitAction(expression, i, c, edit.index, edit.project.entities);
        const title = label + (items.length > 1 ? "第 " + (i + 1) + " 项" : "");
        return <div key={i + op} className="parameter-block">
          {perLink && i > 0 && <label className="row joined">与上项
            <select id={"field-" + key + "-join-" + i} aria-label={title + "连接方式"} value={expression.links?.[i - 1] ?? join}
              onChange={e => update(d => setLink(d, i, e.target.value as typeof actionLinks[number]))}>
              {actionLinks.map(l => <option key={l} value={l}>{l}　{linkText[l]}</option>)}
            </select>
          </label>}
          <div className="row expression-title">
            <UnfoldVertical/>
            <select aria-label={title + "参数类型"} id={"field-" + key + (i ? "-" + i : "")}
              value={"op:" + op} onChange={e => update(d => { d.items[i] = atomFor(c, e.target.value.slice(3), edit.index, d.items[i]); })}>
              <ActionOptions ids={options}/>
            </select>
            {i > 0 && <IconButton icon={ChevronUp} label={"上移" + title} onClick={() => update(d => move(d.items, i, -1))}/>}
            <IconButton icon={X} label={"移除" + title + "参数"} onClick={() => {
              if (items.length > 1) update(d => removePart(d, i));
              else if (previous) restore();
              else edit.change((p, focus) => setExpression(locate(p, focus).clause!, key));
            }}/>
          </div>
          {split && <button type="button" className="link split-action" aria-label={"拆成两个动作 · " + title}
            title={"拆成「" + operations[split.items[i].op].name + "」和「" + operations[split.items[i + 1].op].name + "」，保留正文与绑定"}
            onClick={() => focusAfterUpdate("field-" + key + "-" + (i + 1), () => update(d => {
              d.items = split.items;
              d.join = split.join;
              if (split.links) d.links = split.links;
              else delete d.links;
            }))}><UnfoldVertical/>拆成两个动作</button>}
          <PartInputs atom={items[i]} prefix={"field-" + key + "-" + i} title={title} context={context}
            update={(apply, group) => update((d, p) => apply(d.items[i], p), group)}/>
        </div>;
      })}
      {joins.length > 0 &&
        <select aria-label={label + "追加" + type} className="append-action" value="" onChange={e => {
          const op = e.target.value.slice(3);
          update(d => { d.items.push(atomFor(c, op, edit.index)); d.join ??= joins[0]; d.links?.push(d.links.at(-1)!); });
        }}>
          <option value="" disabled>＋ 追加{type}</option>
          <ActionOptions ids={options}/>
        </select>}
    </div>
  </div>;
}
