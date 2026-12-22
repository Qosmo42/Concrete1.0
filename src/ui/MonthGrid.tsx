import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { longDate } from "../lib/dates.ts";
import { Button } from "./Button.tsx";
import { addDays, addMonths, monthName, monthOf, today, weeksOf } from "./calendar.ts";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons.tsx";
import { useDragPaint } from "./useDragPaint.ts";
import type { OnPaint } from "./useDragPaint.ts";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export type GridDay = {
  /** Sets the tile's look: an answer, "none", "selected", or leave out for a plain tile. */
  look?: "free" | "maybe" | "busy" | "none" | "selected" | undefined;
  /** For on/off days. Leave out when `label` already says the state. */
  pressed?: boolean;
  /** Spoken after the date, such as "Free" or "4 of 6 can come". */
  label?: string;
  /** Shown under the day number. */
  children?: ReactNode;
};

type MonthGridProps = {
  /**
   * "YYYY-MM", in order. With `onMonthChange` pass one, shown whole. Without it, all of them make one
   * calendar, cut down to the weeks that have a usable day.
   */
  months: string[];
  /** What the grid is for, such as "Dates on offer". */
  label: string;
  /** Return null for a day that cannot be used: it is disabled and skipped. */
  day: (date: string) => GridDay | null;
  /** Runs for each day tapped, dragged over, or passed with Shift and an arrow key. */
  onPaint: OnPaint;
  /** Adds previous and next buttons. */
  onMonthChange?: (month: string) => void;
  minMonth?: string;
  maxMonth?: string;
};

export function MonthGrid(props: MonthGridProps) {
  const { months, label, day, onPaint, onMonthChange, minMonth = "", maxMonth = "9999-12" } = props;
  const [month = ""] = months;
  const table = useRef<HTMLTableElement>(null);
  const focusNext = useRef<string | null>(null);
  const keyPainting = useRef(false);
  const [active, setActive] = useState<string | null>(null);
  const drag = useDragPaint(onPaint);

  const isUsable = (date: string | null) => date !== null && day(date) !== null;
  const blocks = months.map((name) => {
    const all = weeksOf(name);
    if (onMonthChange) return { name, weeks: all };
    const used = all.map((week) => week.some(isUsable));
    return { name, weeks: all.slice(used.indexOf(true), used.lastIndexOf(true) + 1) };
  });
  const weeks = blocks.flatMap((block) => block.weeks);
  const usable = weeks.flat().filter((date): date is string => date !== null && day(date) !== null);
  // One tab stop for the grid: the last day used, else a chosen day, else the first usable one.
  const tabStop =
    usable.find((date) => date === active) ??
    usable.find((date) => day(date)?.pressed) ??
    usable[0];

  useEffect(() => {
    if (!focusNext.current) return;
    table.current?.querySelector<HTMLElement>(`[data-paint="${focusNext.current}"]`)?.focus();
    focusNext.current = null;
  });

  const inRange = (target: string) =>
    onMonthChange
      ? target >= minMonth && target <= maxMonth
      : target >= month && target <= (months.at(-1) ?? month);

  /** The next usable day in steps of `step`, passing over unusable ones. */
  function seek(from: string, step: number): string | null {
    // Long enough to cross a year between two dates on offer.
    for (let date = from, tries = 0; tries < 400 && inRange(monthOf(date)); tries++) {
      if (day(date)) return date;
      date = addDays(date, step);
    }
    return null;
  }

  function targetFor(event: KeyboardEvent, date: string): string | null {
    const step = ARROWS[event.key];
    if (step) return seek(addDays(date, step), step);
    const week = weeks.find((dates) => dates.includes(date)) ?? [];
    const inWeek = usable.filter((other) => week.includes(other));
    if (event.key === "Home") return inWeek[0] ?? null;
    if (event.key === "End") return inWeek.at(-1) ?? null;
    if (event.key === "PageUp" || event.key === "PageDown") {
      const by = event.key === "PageUp" ? -1 : 1;
      const current = monthOf(date);
      const next = onMonthChange ? addMonths(current, by) : months[months.indexOf(current) + by];
      if (!next || !inRange(next)) return null;
      const dates = weeksOf(next).flat();
      return dates.find((other) => other !== null && day(other) !== null) ?? null;
    }
    return null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const isMove = event.key in ARROWS || /^(Home|End|PageUp|PageDown)$/.test(event.key);
    if (!isMove) return;
    event.preventDefault();
    const target = targetFor(event, date);
    if (!target) return;
    if (event.shiftKey && event.key in ARROWS) {
      if (!keyPainting.current) onPaint(date, true);
      keyPainting.current = true;
      onPaint(target, false);
    }
    focusNext.current = target;
    setActive(target);
    if (!months.includes(monthOf(target))) onMonthChange?.(monthOf(target));
  }

  function renderDay(date: string) {
    const number = Number(date.slice(8));
    const details = day(date);
    const isToday = date === today();
    if (!details) {
      return (
        <button type="button" className="day" disabled aria-label={longDate(date)}>
          <span className={isToday ? "day-today" : undefined}>{number}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        className="day"
        data-paint={date}
        tabIndex={date === tabStop ? 0 : -1}
        aria-pressed={details.pressed}
        aria-current={isToday ? "date" : undefined}
        aria-label={details.label ? `${longDate(date)}, ${details.label}` : longDate(date)}
        onClick={() => onPaint(date, true)}
        onFocus={() => setActive(date)}
        onKeyDown={(event) => handleKeyDown(event, date)}
        onKeyUp={(event) => {
          if (event.key === "Shift") keyPainting.current = false;
        }}
      >
        <span className="tile" data-look={details.look}>
          <span className={isToday ? "day-today" : undefined}>{number}</span>
          {details.children}
        </span>
      </button>
    );
  }

  return (
    <div>
      {onMonthChange && (
        <div className="month-header">
          <p className="month-title" aria-live="polite">
            {monthName(month)}
          </p>
          <div className="month-nav">
            <Button
              variant="quiet"
              aria-label="Previous month"
              disabled={month <= minMonth}
              onClick={() => onMonthChange(addMonths(month, -1))}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="quiet"
              aria-label="Next month"
              disabled={month >= maxMonth}
              onClick={() => onMonthChange(addMonths(month, 1))}
            >
              <ChevronRightIcon />
            </Button>
          </div>
        </div>
      )}
      <table
        {...drag}
        ref={table}
        className="month-table"
        role="grid"
        aria-label={onMonthChange ? `${label}, ${monthName(month)}` : label}
      >
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col">
                <span aria-hidden="true">{name.slice(0, 3)}</span>
                <span className="visually-hidden">{name}</span>
              </th>
            ))}
          </tr>
        </thead>
        {blocks.map((block) => (
          <tbody key={block.name}>
            {!onMonthChange && (
              <tr>
                <th colSpan={7} scope="rowgroup" className="month-title">
                  {monthName(block.name)}
                </th>
              </tr>
            )}
            {block.weeks.map((week, row) => (
              <tr key={row}>
                {week.map((date, column) => (
                  <td key={column}>{date && renderDay(date)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
