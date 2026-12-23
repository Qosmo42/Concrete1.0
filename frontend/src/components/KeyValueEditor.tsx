import { Plus, Trash2 } from "lucide-react";
import type { KeyValue } from "../lib/api";
import { MASK } from "../lib/api";
import { cx } from "./ui";

/** Editable rows of enabled/key/value, used for headers and query parameters. */
export function KeyValueEditor({
  rows,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
  addLabel = "Add row",
  emptyLabel = "No rows yet.",
}: {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  addLabel?: string;
  emptyLabel?: string;
}) {
  const update = (index: number, patch: Partial<KeyValue>) => {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };
  const remove = (index: number) => onChange(rows.filter((_, i) => i !== index));
  const add = () => onChange([...rows, { key: "", value: "", enabled: true }]);

  return (
    <div>
      {rows.length === 0 ? <p className="mb-3 text-[12.5px] text-mist-500">{emptyLabel}</p> : null}
      <div className="space-y-2">
        {rows.map((row, index) => {
          const masked = (row.value || "").includes(MASK);
          return (
            <div key={index} className="group flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 cursor-pointer rounded border-ink-600 bg-ink-925 accent-signal-400"
                checked={row.enabled !== false}
                onChange={(event) => update(index, { enabled: event.target.checked })}
                aria-label={`Enable row ${index + 1}`}
                title="Include this row when sending"
              />
              <input
                className={cx("input input-mono min-w-0 flex-[0.9] basis-0", row.enabled === false && "opacity-50")}
                placeholder={keyPlaceholder}
                value={row.key}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => update(index, { key: event.target.value })}
              />
              <input
                className={cx(
                  "input input-mono min-w-0 flex-[1.4] basis-0",
                  row.enabled === false && "opacity-50",
                  masked && "border-amber-400/40 text-amber-200",
                )}
                placeholder={valuePlaceholder}
                value={row.value}
                spellCheck={false}
                autoComplete="off"
                title={masked ? "Masked value restored from storage — re-enter the real secret before sending." : undefined}
                onChange={(event) => update(index, { ...row, value: event.target.value, masked: false })}
              />
              <button
                type="button"
                className="icon-btn hover:text-rose-300"
                onClick={() => remove(index)}
                aria-label={`Remove row ${index + 1}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={add}>
        <Plus className="h-3.5 w-3.5" />
        {addLabel}
      </button>
    </div>
  );
}
