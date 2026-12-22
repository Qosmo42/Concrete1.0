import { LIMITS } from "../../../shared/contract.ts";
import type { createEventInput, Granularity, updateEventInput } from "../../../shared/contract.ts";
import { windowsFor } from "../../../shared/rank.ts";
import type { EventFieldsValue } from "./EventFields.tsx";

export type FieldErrors = Record<string, string>;

const tooLong = (limit: number) => `Keep this to ${limit} characters or fewer.`;

function message(field: string, code: string, value: EventFieldsValue): string {
  const long = code === "too_big";
  if (field === "title") return long ? tooLong(LIMITS.title) : "Give your event a name.";
  if (field === "hostName") return long ? tooLong(LIMITS.name) : "Add your name.";
  if (field === "location") return tooLong(LIMITS.location);
  if (field === "description") return tooLong(LIMITS.description);
  if (field === "dates")
    return long ? `Pick up to ${LIMITS.dates} dates.` : "Pick at least one date.";
  if (field === "duration" && value.duration) {
    const { unit } = value.duration;
    return `Enter a whole number of ${unit} from 1 to ${LIMITS[unit]}.`;
  }
  return "Check this.";
}

/** Why a length of several days cannot work with these dates, if it cannot. */
export function lengthProblem(value: EventFieldsValue, granularity: Granularity): FieldErrors {
  const { dates, duration } = value;
  if (duration?.unit !== "days" || duration.value < 2) return {};
  if (granularity === "parts") {
    return { duration: "Events of 2 days or more need whole days, not parts of the day." };
  }
  if (dates.length === 0 || windowsFor({ dates, granularity, duration }).length > 0) return {};
  return { dates: `Pick at least ${duration.value} days in a row, or choose a shorter length.` };
}

/** One message per field, keyed by the contract's field names. Empty when the input is good. */
export function checkEvent(
  schema: typeof createEventInput | typeof updateEventInput,
  input: EventFieldsValue & { hostName?: string },
  granularity: Granularity,
): FieldErrors {
  const errors = lengthProblem(input, granularity);
  for (const issue of schema.safeParse({ ...input, granularity }).error?.issues ?? []) {
    const field = String(issue.path[0]);
    errors[field] = message(field, issue.code, input);
  }
  return errors;
}

const FIRST_INVALID = '[aria-invalid="true"], [data-invalid] [data-paint][tabindex="0"]';

export function focusFirstError(form: HTMLFormElement | null) {
  const control = form?.querySelector<HTMLElement>(FIRST_INVALID);
  // Nothing inside closed details can take focus.
  control?.closest("details")?.setAttribute("open", "");
  control?.focus();
}
