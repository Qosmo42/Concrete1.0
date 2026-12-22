import { type KeyboardEvent, useRef, useState } from "react";
import { PARTS, type SlotKey } from "../../../shared/contract.ts";
import { longDate, PART_LABELS, shortDate } from "../../lib/dates.ts";
import type { GridDay } from "../../ui/MonthGrid.tsx";
import { type OnPaint, useDragPaint } from "../../ui/useDragPaint.ts";

type PartsGridProps = {
  dates: string[];
  label: string;
  slot: (key: SlotKey) => GridDay;
  onPaint: OnPaint;
};

const STEPS: Record<string, readonly [rows: number, columns: number]> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

/** Days down the side, parts across the top. Behaves like MonthGrid: tap, drag, arrows, Shift. */
export function PartsGrid({ dates, label, slot, onPaint }: PartsGridProps) {
  const table = useRef<HTMLTableElement>(null);
  const keyPainting = useRef(false);
  const [active, setActive] = useState("");
  const drag = useDragPaint(onPaint);

  const rowOf = (date: string) => [date, ...PARTS.map((part) => `${date}/${part}`)];
  const rows = dates.map(rowOf);
  // One tab stop for the whole grid, which the host can remove from under us.
  const tabStop = rows.some((row) => row.includes(active)) ? active : rows[0]?.[0];

  function targetFor(event: KeyboardEvent, key: string): string | undefined {
    const rowIndex = rows.findIndex((row) => row.includes(key));
    const row = rows[rowIndex] ?? [];
    if (event.key === "Home") return row[0];
    if (event.key === "End") return row.at(-1);
    const step = STEPS[event.key];
    if (!step) return undefined;
    const [down, across] = step;
    return rows[rowIndex + down]?.[row.indexOf(key) + across];
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, key: string) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!(event.key in STEPS) && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const target = targetFor(event, key);
    if (!target) return;
    if (event.shiftKey && event.key in STEPS) {
      if (!keyPainting.current) onPaint(key, true);
      keyPainting.current = true;
      onPaint(target, false);
    }
    table.current?.querySelector<HTMLElement>(`[data-paint="${target}"]`)?.focus();
  }

  const button = (key: string) => ({
    type: "button" as const,
    className: "day",
    "data-paint": key,
    tabIndex: key === tabStop ? 0 : -1,
    onClick: () => onPaint(key, true),
    onFocus: () => setActive(key),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => handleKeyDown(event, key),
    onKeyUp: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "Shift") keyPainting.current = false;
    },
  });

  function renderPart(date: string, part: (typeof PARTS)[number]) {
    const key = `${date}/${part}`;
    const details = slot(key);
    return (
      <td key={part}>
        <button
          {...button(key)}
          aria-label={`${longDate(date)} ${part}${details.label ? `, ${details.label}` : ""}`}
        >
          <span className="tile" data-look={details.look}>
            {details.children}
          </span>
        </button>
      </td>
    );
  }

  return (
    <table {...drag} ref={table} className="month-table parts-table" role="grid" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Day</th>
          {PARTS.map((part) => (
            <th key={part} scope="col">
              {PART_LABELS[part]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {dates.map((date) => (
          <tr key={date}>
            <th scope="row">
              <button {...button(date)} aria-label={`${shortDate(date)}, all day`}>
                <span className="tile">{shortDate(date)}</span>
              </button>
            </th>
            {PARTS.map((part) => renderPart(date, part))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
