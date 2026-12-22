import { useState } from "react";
import { createPortal } from "react-dom";
import { ListPlus, Square, SquareCheck } from "lucide-react";
import type { Excerpt } from "../domain/materials";
import { ExcerptPreview } from "./ExcerptPreview";
import type { Proposal } from "../domain/phrases";
import { type Clause, type Index } from "../domain/model";
import { templates } from "../domain/templates";
import { renderClause } from "../domain/render";
import { Modal, symbols } from "./common";

function preview(clause: Clause, index: Index) {
  const c = structuredClone(clause);
  const missing: string[] = [];
  if (!c.time.at && !c.parameters?.at) missing.push("触发时点");
  for (const field of templates[c.kind].fields) {
    if (field.optional || c.values[field.key] || c.parameters?.[field.key]) continue;
    missing.push(field.label);
    c.values[field.key] = "〔" + field.label + "〕";
  }
  return { text: renderClause(c, index), missing };
}

export function ProposalDialog({ proposals, quote, index, close, insert }: {
  proposals: Proposal[]; quote: Excerpt; index: Index; close: () => void; insert: (clauses: Clause[]) => void;
}) {
  const [chosen, choose] = useState<number[]>(proposals.length === 1 ? [0] : []);
  const all = chosen.length === proposals.length;
  function toggle(i: number) {
    choose(prev => prev.includes(i) ? prev.filter(n => n !== i) : [...prev, i]);
  }
  function confirm() {
    if (chosen.length) insert(proposals.filter((_, i) => chosen.includes(i)).map(p => p.clause));
  }
  return createPortal(<Modal title="从选文提取参数" mark={ListPlus} close={close}>
    <div className="dialog-body form-stack">
      <ExcerptPreview quote={quote}/>
      <div className="row choose-proposals">
        <b aria-live="polite">已选 {chosen.length} / {proposals.length} 条</b><span className="spacer"/>
        {proposals.length > 1 && <button className="link" onClick={() => choose(all ? [] : proposals.map((_, i) => i))}>
          {all ? "清空选择" : "全选"}
        </button>}
      </div>
      {proposals.map(({ clause, found }, i) => {
        const { text, missing } = preview(clause, index);
        const Icon = symbols[clause.kind];
        const Check = chosen.includes(i) ? SquareCheck : Square;
        return <button key={i} className="proposal" type="button" onClick={() => toggle(i)} aria-pressed={chosen.includes(i)}>
          <span className="row"><Icon/>{templates[clause.kind].title}<span className="spacer"/><Check/></span>
          <small>提取自　{found}</small>
          <span>{text}</span>
          {missing.length > 0 && <small className="gold">待补　{missing.join("、")}</small>}
        </button>;
      })}
      <small>按原文顺序插在当前条款之后。每条都保留选文和出处。请核对遗漏的条件、时点和数值，引用须另选。</small>
    </div>
    <footer className="dialog-actions">
      <button onClick={close}>取消</button>
      <button className="accent" disabled={!chosen.length} onClick={confirm}>
        {chosen.length > 1 ? "插入 " + chosen.length + " 条" : "插入参数条款"}
      </button>
    </footer>
  </Modal>, document.body);
}
