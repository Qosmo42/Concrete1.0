import { TextSelect } from "lucide-react";
import type { Excerpt } from "../domain/materials";
import { numbersIn } from "../domain/phrases";
import type { Editor } from "../useEditor";

type Props = {
  quote?: Excerpt; label: string; value: string; apply: (s: string) => void;
  multiline?: boolean; numeric?: boolean; unit?: string;
} & ({ edit: Editor; draft?: false } | { edit?: never; draft: true; numeric: true });

export function ExcerptButton({ edit, quote, label, value, apply, multiline, numeric, unit, draft }: Props) {
  if (!quote || (!numeric && !multiline && /[\r\n]/.test(quote.text))) return null;
  const raw = quote.text;
  const byUnit = numeric && !/^\d+(?:\.\d+)?$/.test(raw);
  const options = byUnit ? numbersIn(raw, unit ?? "") : [raw];
  if (!options.length) return null;
  function useSelection(text: string) {
    if (draft || !value) apply(text);
    else if (value !== text) edit.confirm({
      title: "用选文替换「" + label + "」？",
      detail: "当前内容将替换为" + (numeric ? " " + text + (unit || "") : "选中的 " + text.length + " 个字符") + "。可撤销。",
      accept: () => apply(text),
    });
  }
  if (options.length > 1) return <select value="" className="common-words from-selection"
    aria-label={"从选文选择" + label} onChange={e => useSelection(e.target.value)}>
    <option value="" disabled>选文数值</option>
    {options.map(n => <option key={n} value={n}>{n} {unit}</option>)}
  </select>;
  const take = byUnit ? "取 " + options[0] + unit : "取选文";
  return <button type="button" className="link take-excerpt" title={"取选文 · " + raw.slice(0, 180)}
    aria-label={take + "填入" + label} onClick={() => useSelection(options[0])}><TextSelect/>{take}</button>;
}
