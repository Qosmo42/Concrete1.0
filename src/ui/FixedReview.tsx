import { useRef, useState, type ReactNode } from "react";
import { Tags } from "lucide-react";
import { selectedTerm, type ReviewText, type SelectedTerm } from "../domain/ruleTerms";
import { markRuleTerms, type RuleSet } from "../domain/rules";
import { focusAfterUpdate, Modal } from "./common";
import { TermPicker } from "./TermPicker";

function markedText(item: ReviewText) {
  const spans: ReactNode[] = [];
  let from = 0;
  for (const { start, end } of item.protectedRanges) {
    spans.push(item.text.slice(from, start), <mark key={start}>{item.text.slice(start, end)}</mark>);
    from = end;
  }
  spans.push(item.text.slice(from));
  return spans;
}

type Selection = { item: ReviewText; seed?: SelectedTerm };

function ReviewLine({ item, pick }: { item: ReviewText; pick: (value: Selection) => void }) {
  const text = useRef<HTMLParagraphElement>(null);
  const [error, report] = useState("");
  function choose() {
    report("");
    const selection = window.getSelection();
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : undefined;
    if (!text.current || !range || !text.current.contains(range.commonAncestorContainer)) {
      pick({ item });
      return;
    }
    // 选区可能跨越多段标色文字，用文字偏移定位同栏的这一次出现。
    const prefix = document.createRange();
    prefix.selectNodeContents(text.current);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length;
    try {
      const seed = selectedTerm(item, start, start + range.toString().length);
      selection?.removeAllRanges();
      pick({ item, seed });
    } catch (e) {
      report((e as Error).message);
    }
  }
  return <div className="review-line">
    <div className="row">
      <small>{item.title} · {item.label}</small><span className="spacer"/>
      {item.slot !== undefined && <button type="button" className="link" onMouseDown={e => e.preventDefault()} onClick={choose}>
        <Tags/>标记选词
      </button>}
    </div>
    <p ref={text} className="rule-text" onPointerDown={() => report("")}>{markedText(item)}</p>
    {error && <small role="alert" className="danger">{error}</small>}
  </div>;
}

export function FixedReview({ items, rules, change }: {
  items: ReviewText[]; rules: RuleSet; change: (rules: RuleSet) => void;
}) {
  const [selection, pick] = useState<Selection>();
  if (!items.length) return null;
  return <>
    <details className="fixed-terms">
      <summary>核对 {items.length} 处固定文字、原文或宏</summary>
      <p className="review-hint">下列是来源原句，标色部分已有绑定。可在同一栏内划选专名，再点「标记选词」。</p>
      {items.map(item => <ReviewLine key={item.id + ":" + item.slot} item={item} pick={pick}/>)}
    </details>
    {selection && <Modal mark={Tags} title="标记来源用词" close={() => pick(undefined)}>
      <div className="dialog-body review-selection">
        <small>{selection.item.title} · {selection.item.label}</small>
        <p className="rule-text">{markedText(selection.item)}</p>
        <TermPicker clauses={rules.clauses} entities={rules.entities} seed={selection.seed} accept={(term, positions) => {
          const { data, entity } = markRuleTerms(rules, term, positions);
          focusAfterUpdate("rule-entity-" + entity.id, () => { pick(undefined); change(data); });
        }}/>
      </div>
    </Modal>}
  </>;
}
