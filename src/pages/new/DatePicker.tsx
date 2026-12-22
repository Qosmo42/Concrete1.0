import { useId, useRef, useState } from "react";
import { shortWindow } from "../../lib/dates.ts";
import { Button } from "../../ui/Button.tsx";
import { addDays, monthOf, today } from "../../ui/calendar.ts";
import { FieldError } from "../../ui/Field.tsx";
import { MonthGrid } from "../../ui/MonthGrid.tsx";

type DatePickerProps = {
  /** Sorted ISO dates. */
  dates: string[];
  /** Takes an updater, because one drag can report several days before React renders. */
  onChange: (update: (dates: string[]) => string[]) => void;
  error?: string | undefined;
};

/** "Sat 9 Jan to Mon 11 Jan, Sat 16 Jan" */
function summarise(dates: string[]): string {
  const runs: string[][] = [];
  for (const date of dates) {
    const run = runs.at(-1);
    const previous = run?.at(-1);
    if (run && previous && addDays(previous, 1) === date) run.push(date);
    else runs.push([date]);
  }
  return runs.map((run) => shortWindow(run)).join(", ");
}

export function DatePicker({ dates, onChange, error }: DatePickerProps) {
  const id = useId();
  // Dates already on offer stay usable even when they are past, so a host can remove them.
  const [original] = useState(dates);
  const [month, setMonth] = useState(() => monthOf(dates.find((d) => d >= today()) ?? today()));
  const adding = useRef(true);
  const firstMonth = monthOf([today(), ...original].sort()[0] ?? today());

  function paint(date: string, isStart: boolean) {
    // The first day decides whether the whole drag adds or removes.
    if (isStart) adding.current = !dates.includes(date);
    const add = adding.current;
    onChange((current) => {
      const others = current.filter((other) => other !== date);
      return add ? [...others, date].sort() : others;
    });
  }

  return (
    <fieldset
      className="field"
      aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
      data-invalid={error ? true : undefined}
    >
      <legend className="field-label">Dates on offer</legend>
      <p className="field-hint" id={`${id}-hint`}>
        Tap a day, or drag across several.
      </p>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      <MonthGrid
        months={[month]}
        onMonthChange={setMonth}
        minMonth={firstMonth}
        label="Dates on offer"
        day={(date) => {
          if (date < today() && !original.includes(date)) return null;
          const pressed = dates.includes(date);
          return { pressed, look: pressed ? "selected" : undefined };
        }}
        onPaint={paint}
      />
      <div className="picked-dates">
        <p role="status">
          {dates.length === 0 ? (
            "No dates picked yet."
          ) : (
            <>
              <strong>{dates.length === 1 ? "1 date" : `${dates.length} dates`}</strong>{" "}
              {summarise(dates)}
            </>
          )}
        </p>
        {dates.length > 0 && (
          <Button variant="quiet" onClick={() => onChange(() => [])}>
            Clear dates
          </Button>
        )}
      </div>
    </fieldset>
  );
}
