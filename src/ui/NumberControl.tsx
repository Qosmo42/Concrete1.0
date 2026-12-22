import { useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { roundCounts } from "../domain/calculations";
import type { NumberKind } from "../domain/operations";
import { IconButton } from "./common";

type Props = {
  id: string; label: string; value: string; unit: string; invalid?: boolean; hint?: string;
  rule?: NumberKind; set: (s: string, typing: boolean) => void;
};

function changeBy(value: string, step: number, rule: NumberKind) {
  const minimum = rule === "natural" || rule === "percent" ? 0 : 1;
  if (!value) return step < 0 && !minimum ? "0" : step > 0 ? "1" : undefined;
  if (!/^(0|[1-9]\d*)(\.\d+)?$/.test(value)) return;
  const [whole, digits] = value.split(".");
  const next = Number(whole) + step;
  if (!Number.isSafeInteger(next) || next < 0) return;
  const text = String(next) + (digits ? "." + digits : "");
  if ((minimum && Number(text) <= 0) || (rule === "percent" && Number(text) > 100)) return;
  if (rule === "angle" && Number(text) > 360) return;
  if (digits && (rule === "integer" || rule === "natural")) return;
  return text;
}

export function NumberControl({ id, label, value, unit, rule = "positive", invalid, hint, set }: Props) {
  function adjust(delta: number) {
    const next = changeBy(value, delta, rule);
    if (next !== undefined) set(next, false);
  }
  return <div className="number-input">
    <IconButton label={"减少" + label} icon={Minus} disabled={changeBy(value, -1, rule) === undefined} onClick={() => adjust(-1)}/>
    <input value={value} id={id} aria-label={label} aria-invalid={!!invalid} placeholder={hint}
      onChange={e => set(e.target.value, true)}
      inputMode={rule === "integer" || rule === "natural" ? "numeric" : "decimal"}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        adjust(e.key === "ArrowUp" ? 1 : -1);
      }}/>
    {unit && <span>{unit}</span>}
    <IconButton label={"增加" + label} icon={Plus} disabled={changeBy(value, 1, rule) === undefined} onClick={() => adjust(1)}/>
  </div>;
}

export function RoundControl({ value, set }: Pick<Props, "value" | "set">) {
  const parts = value.trim() ? roundCounts(value) : [];
  const [index, select] = useState(0);
  const current = Math.max(0, Math.min(index, parts.length - 1));
  const selected = parts[current] ?? "";
  function update(delta: number) {
    const next = changeBy(selected, delta, "integer");
    if (next === undefined) return;
    parts[current] = next;
    set(parts.join("，"), false);
  }
  function remove() {
    parts.splice(current, 1);
    select(Math.max(0, current - 1));
    set(parts.join("，"), false);
  }
  const label = "第 " + (current + 1) + " 轮次数";
  return <div className="row round-input">
    {!!parts.length && <>
      <select aria-label="调整轮次" value={current} onChange={e => select(+e.target.value)}>
        {parts.map((_, i) => <option value={i} key={i}>第 {i + 1} 轮</option>)}
      </select>
      <IconButton label={"减少" + label} icon={Minus} disabled={changeBy(selected, -1, "integer") === undefined} onClick={() => update(-1)}/>
      <span className="clip">{selected} 次</span>
      <IconButton label={"增加" + label} icon={Plus} disabled={changeBy(selected, 1, "integer") === undefined} onClick={() => update(1)}/>
      <IconButton label="删除本轮" icon={X} onClick={remove}/>
    </>}
    <button className="link" onClick={() => {
      select(parts.length);
      set([...parts, selected || "1"].join("，"), false);
    }}><Plus/>加一轮</button>
  </div>;
}
