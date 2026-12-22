import { dependencies } from "../domain/checks";
import { mentionsOf } from "../domain/entities";
import { visibleSlots } from "../domain/ruleTerms";
import type { Clause } from "../domain/model";
import type { Editor } from "../useEditor";

export function ReferenceDetails({ edit, clause }: { edit: Editor; clause: Clause }) {
  const ids = new Set(visibleSlots(clause).flatMap(slot => mentionsOf(slot).map(m => m.entity)));
  const entities = edit.project.entities?.filter(e => ids.has(e.id)) ?? [];
  const sources = dependencies(clause).flatMap(id => edit.index.get(id) ?? []);
  const name = clause.values.alias?.trim();
  if (!entities.length && !sources.length && !name) return null;
  return <details className="reference-details" key={clause.id}>
    <summary>查看引用与 ID · {entities.length} 个实体{sources.length ? " · " + sources.length + " 条来源" : ""}</summary>
    {entities.map(e => <div key={e.id}>
      <span>{e.kind}</span><button type="button" className="link" onClick={() => edit.openEntities(e.id)}>{e.name}</button>
      <code>{e.id}</code>
    </div>)}
    {sources.map(row => <div key={row.c.id}>
      <span>来源{row.number}</span><button type="button" className="link" onClick={() => edit.select(row.focus, true)}>
        {row.c.values.alias || row.c.name}
      </button>
      <code>{row.c.id}</code>
    </div>)}
    {name && <div>
      <span>结果 · {clause.output}</span><b>{name}</b>
      <code>{clause.id}</code>
      <small>这是产生结果的条款 ID。按本轮、本击或各对象分别取值。</small>
    </div>}
  </details>;
}
