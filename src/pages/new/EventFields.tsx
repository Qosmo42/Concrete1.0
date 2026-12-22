import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { LIMITS } from "../../../shared/contract.ts";
import type { Duration, EventDetails, Granularity } from "../../../shared/contract.ts";
import { Disclosure } from "../../ui/Disclosure.tsx";
import { Field, TextArea, TextInput } from "../../ui/Field.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { lengthProblem } from "./checkEvent.ts";
import type { FieldErrors } from "./checkEvent.ts";
import { DatePicker } from "./DatePicker.tsx";

export type EventFieldsValue = Pick<
  EventDetails,
  "title" | "description" | "location" | "duration" | "dates"
>;

type EventFieldsProps = {
  value: EventFieldsValue;
  /** A state setter, or anything that accepts an updater function. */
  onChange: Dispatch<SetStateAction<EventFieldsValue>>;
  errors: FieldErrors;
  granularity: Granularity;
  /** Shows the choice between whole days and parts. Leave out once the event exists. */
  onGranularityChange?: (granularity: Granularity) => void;
};

const LENGTHS = [
  { value: "none", label: "Not sure yet" },
  { value: "hours", label: "Hours" },
  { value: "days", label: "Days" },
] as const;

const GRANULARITIES = [
  { value: "day", label: "Whole days" },
  { value: "parts", label: "Parts of the day" },
] as const;

const STARTING_LENGTH: Record<(typeof LENGTHS)[number]["value"], Duration> = {
  none: null,
  hours: { unit: "hours", value: 2 },
  days: { unit: "days", value: 2 },
};

/** The fields shared by setting an event up and editing it. Lay them out in a `.form-stack`. */
export function EventFields(props: EventFieldsProps) {
  const { value, onChange, granularity, onGranularityChange } = props;
  const errors = { ...props.errors };
  const { duration } = value;
  // This clash comes from two separate choices, so say so at once instead of on submit.
  const clash = lengthProblem(value, granularity)["duration"];
  if (clash) errors["duration"] = clash;

  const hiddenError = Boolean(errors["location"] ?? errors["description"] ?? errors["duration"]);
  const [showMore, setShowMore] = useState(
    Boolean(value.location || value.description || duration),
  );

  const set = (change: Partial<EventFieldsValue>) => onChange((old) => ({ ...old, ...change }));

  return (
    <>
      <Field label="Event name" error={errors["title"]}>
        {(control) => (
          <TextInput
            {...control}
            required
            autoComplete="off"
            placeholder="Sunday lunch"
            value={value.title}
            onChange={(event) => set({ title: event.target.value })}
          />
        )}
      </Field>
      {onGranularityChange && (
        <Segmented
          label="Ask about"
          options={GRANULARITIES}
          value={granularity}
          onChange={onGranularityChange}
        />
      )}
      <DatePicker
        dates={value.dates}
        onChange={(update) => onChange((old) => ({ ...old, dates: update(old.dates) }))}
        error={errors["dates"]}
      />
      <Disclosure
        open={showMore || hiddenError}
        onToggle={setShowMore}
        summary={
          <span>
            Place, details and length <span className="field-optional">(optional)</span>
          </span>
        }
      >
        <div className="form-stack">
          <Field label="Place" error={errors["location"]}>
            {(control) => (
              <TextInput
                {...control}
                autoComplete="off"
                value={value.location}
                onChange={(event) => set({ location: event.target.value })}
              />
            )}
          </Field>
          <Field label="Details" error={errors["description"]}>
            {(control) => (
              <TextArea
                {...control}
                rows={3}
                value={value.description}
                onChange={(event) => set({ description: event.target.value })}
              />
            )}
          </Field>
          <Segmented
            label="Rough length"
            options={LENGTHS}
            value={duration?.unit ?? "none"}
            onChange={(unit) => set({ duration: STARTING_LENGTH[unit] })}
          />
          {duration && (
            <Field label={`Number of ${duration.unit}`} error={errors["duration"]}>
              {(control) => (
                <TextInput
                  {...control}
                  className="input-number"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={LIMITS[duration.unit]}
                  // An emptied box is held as 0, which the contract rejects.
                  value={duration.value || ""}
                  onChange={(event) =>
                    set({ duration: { unit: duration.unit, value: Number(event.target.value) } })
                  }
                />
              )}
            </Field>
          )}
        </div>
      </Disclosure>
    </>
  );
}
