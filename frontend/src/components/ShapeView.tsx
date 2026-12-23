import type { ShapeNode } from "../lib/api";
import { cx } from "./ui";

function typeLabel(shape: ShapeNode): string {
  if (shape.anyOf && shape.anyOf.length > 0) {
    return shape.anyOf.map((item) => typeLabel(item || {})).join(" | ");
  }
  const base = shape.type || "any";
  return shape.format ? `${base} · ${shape.format}` : base;
}

function typeTone(type: string | undefined): string {
  switch (type) {
    case "string":
      return "text-emerald-300";
    case "integer":
    case "number":
      return "text-amber-300";
    case "boolean":
      return "text-violet-300";
    case "array":
      return "text-sky-300";
    case "object":
      return "text-signal-300";
    case "null":
      return "text-mist-500";
    default:
      return "text-mist-300";
  }
}

interface Row {
  path: string;
  name: string;
  depth: number;
  shape: ShapeNode;
  required: boolean;
}

/** Flatten an inferred JSON shape into indented rows (objects → children, arrays → []). */
export function flattenShape(shape: ShapeNode | null | undefined, name = "$", depth = 0, rows: Row[] = [], required = true): Row[] {
  if (!shape || typeof shape !== "object" || depth > 8) return rows;
  rows.push({ path: name, name, depth, shape, required });
  if (shape.anyOf) return rows;
  if (shape.type === "object" && shape.properties) {
    const requiredKeys = new Set(shape.required || []);
    for (const [key, child] of Object.entries(shape.properties)) {
      flattenShape(child, key, depth + 1, rows, requiredKeys.has(key));
    }
  } else if (shape.type === "array" && shape.items && typeof shape.items === "object") {
    if (shape.items.type === "object" || shape.items.type === "array") {
      // Render children of the item shape directly under "name[]" for compactness.
      const item = shape.items;
      if (item.properties) {
        for (const [key, child] of Object.entries(item.properties)) {
          flattenShape(child, `${name}[].${key}`, depth + 1, rows, true);
        }
      } else if (item.items) {
        rows.push({ path: `${name}[]`, name: `${name}[]`, depth: depth + 1, shape: item, required: true });
        rows.push({ path: `${name}[][]`, name: "[]", depth: depth + 2, shape: item.items, required: true });
      }
    }
  }
  return rows;
}

export function ShapeView({ shape, emptyLabel = "No schema inferred." }: { shape: ShapeNode | null | undefined; emptyLabel?: string }) {
  const rows = flattenShape(shape);
  if (rows.length === 0) {
    return <p className="text-[12.5px] text-mist-500">{emptyLabel}</p>;
  }
  return (
    <div className="overflow-hidden rounded-xl border border-ink-750/80">
      <table className="table-base">
        <thead>
          <tr>
            <th>Field</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.path}>
              <td className="font-mono text-[12px] whitespace-nowrap">
                <span style={{ paddingLeft: `${row.depth === 0 ? 0 : (row.depth - 1) * 14}px` }} className="inline-flex items-center gap-1.5">
                  {row.depth > 0 ? <span className="text-ink-500">└</span> : null}
                  <span className={row.depth === 0 ? "text-mist-300" : "text-mist-100"}>{row.name}</span>
                  {row.depth > 0 && !row.required ? <span className="text-[10px] text-mist-500">optional</span> : null}
                </span>
              </td>
              <td className={cx("font-mono text-[12px]", typeTone(row.shape.type))}>{typeLabel(row.shape)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
