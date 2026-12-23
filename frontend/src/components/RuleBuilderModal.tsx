import { useEffect, useRef, useState } from "react";
import { Rule } from "../types";
const fields: Record<string, string[]> = {
  Model: [],
  Limit: ["limit"],
  Count: ["limit"],
  Values: ["values"],
  Pattern: ["pattern"],
  Comparison: ["op"],
  Arithmetic: ["op", "tolerance"],
  Condition: ["equals"],
};
export default function RuleBuilderModal({
  catalog,
  columns,
  close,
  add,
}: {
  catalog: any[];
  columns: string[];
  close: () => void;
  add: (x: Rule) => void;
}) {
  const [type, set] = useState("not_null"),
    dialog = useRef<HTMLDialogElement>(null),
    { kind, arity } = catalog.find((x) => x.rule_type === type);
  useEffect(() => dialog.current!.showModal(), []);
  return (
    <dialog ref={dialog} onCancel={close}>
      <h2>Build a rule</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget),
            parameters: Record<string, any> = {};
          for (const key of fields[kind] || ["min", "max"]) {
            const val = String(form.get(key));
            parameters[key] =
              key === "values"
                ? val.split(",").map((x) => x.trim())
                : kind === "DateBounds" ||
                    ["pattern", "op", "equals"].includes(key)
                  ? val
                  : Number(val);
          }
          add({
            rule_type: type,
            column_or_columns: form.getAll("column").map(String),
            parameters,
            severity: String(form.get("severity")),
            failure_threshold: Number(form.get("threshold")),
            enabled: true,
          });
          close();
        }}
      >
        <label>
          Rule type
          <select value={type} onChange={(e) => set(e.target.value)}>
            {catalog.map((c) => (
              <option key={c.rule_type}>{c.rule_type}</option>
            ))}
          </select>
        </label>
        <div key={type} className="stack">
          {Array.from({ length: arity === -1 ? 1 : arity }, (_, i) => (
            <label key={i}>
              {arity === -1
                ? "Columns (select at least two)"
                : "Column " + (i + 1)}
              <select name="column" required multiple={arity === -1}>
                {columns.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          {(fields[kind] || ["min", "max"]).map((k) => (
            <label key={k}>
              {k === "values" ? "Comma-separated values" : k}
              {k === "op" ? (
                <select name={k}>
                  {(kind === "Comparison"
                    ? ["<", ">", "<=", ">=", "==", "!="]
                    : ["+", "-", "*", "/"]
                  ).map((op) => (
                    <option key={op}>{op}</option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  name={k}
                  type={
                    kind === "DateBounds"
                      ? "date"
                      : ["values", "equals", "pattern"].includes(k)
                        ? "text"
                        : "number"
                  }
                  step="any"
                  defaultValue={k === "tolerance" ? 0 : ""}
                />
              )}
            </label>
          ))}
        </div>
        <div className="row">
          <label>
            Severity
            <select name="severity" defaultValue="medium">
              {["low", "medium", "high", "critical"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Allowed failures (%)
            <input
              type="number"
              min="0"
              max="100"
              step="any"
              name="threshold"
              defaultValue={0}
            />
          </label>
        </div>
        <div className="row">
          <button>Add rule</button>
          <button type="button" className="ghost" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
