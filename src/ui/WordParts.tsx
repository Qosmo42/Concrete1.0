import { useState } from "react";
import { dimensions } from "../domain/concepts/words";
import { vocab, type Vocabulary } from "../domain/vocabulary";
import { wordChoices } from "../domain/wordCombinations";

type Props = {
  label: string; value: string; set: (value: string) => void;
  options?: readonly string[]; words?: Vocabulary; allowed?: string[]; baseOnly?: boolean;
};

// 用原控件的写入路径保留引用、撤销和预览。只提供此栏允许且仅改变当前一项的组合。
export function WordParts({ label, value, set, options, words, allowed, baseOnly }: Props) {
  const [open, toggle] = useState(false);
  if (!value || words === "aliases" || words === "skills" || words === "statuses") return null;
  const choices = options ?? (words && wordChoices(vocab[words], allowed ?? [], value, baseOnly));
  if (!choices?.includes(value)) return null;
  const parts = dimensions(value, choices);
  if (!parts.length) return null;
  const editable = parts.some(p => p.alternatives.length > 1);
  const trigger = open ? "收起" : editable ? "拆开调整" : "查看组成";
  return <div className="word-parts">
    <button type="button" className="link" aria-label={trigger + " · " + label} aria-expanded={open}
      onClick={() => toggle(!open)}>{trigger}</button>
    {open && <div className="word-slots">
      {parts.map((part, i) => <div key={i}>
        <span>{part.label}</span>
        {part.alternatives.length > 1 ?
          <select aria-label={label + " · " + part.label} value={value} onChange={e => set(e.target.value)}>
            {part.alternatives.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select> : <b>{part.value}</b>}
      </div>)}
    </div>}
  </div>;
}
