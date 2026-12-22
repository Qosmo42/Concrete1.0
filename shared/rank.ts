import { PARTS } from "./contract.ts";
import type { Answer, EventDetails, Participant, SlotKey } from "./contract.ts";

/** The parts of an event that decide its windows. `dates` must be sorted and unique. */
export type Offer = Pick<EventDetails, "dates" | "granularity" | "duration">;

export type RankedWindow = {
  /** 1 is best. Tied windows share a rank and the next rank skips them: 1, 1, 3. */
  rank: number;
  slots: SlotKey[];
  /** Participant ids in each state. Each participant appears in exactly one list. */
  free: string[];
  maybe: string[];
  busy: string[];
  unanswered: string[];
  /** Every participant is free or maybe. */
  everyone: boolean;
};

type State = Answer | "unanswered";

/** Worst first. */
const STATES: readonly State[] = ["busy", "unanswered", "maybe", "free"];

const DAY_MS = 86_400_000;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Every slot on offer, in order. */
export function slotsFor(event: Pick<Offer, "dates" | "granularity">): SlotKey[] {
  if (event.granularity === "day") return [...event.dates];
  return event.dates.flatMap((date) => PARTS.map((part) => `${date}/${part}`));
}

/**
 * Every window on offer, in order. Empty when a length of several days does not fit, either because
 * no run of dates is long enough or because the event is split into parts of days.
 */
export function windowsFor(event: Offer): SlotKey[][] {
  const days = event.duration?.unit === "days" ? event.duration.value : 1;
  if (days === 1) return slotsFor(event).map((slot) => [slot]);
  if (event.granularity !== "day") return [];
  return event.dates
    .map((_, start) => event.dates.slice(start, start + days))
    .filter((run) => run.length === days && run[0] && run.at(-1) === addDays(run[0], days - 1));
}

function stateFor(participant: Pick<Participant, "answers">, slots: SlotKey[]): State {
  const states = slots.map((slot): State => participant.answers[slot] ?? "unanswered");
  return STATES.find((state) => states.includes(state)) ?? "unanswered";
}

/** Best first: most who can come, then most free, then fewest busy, then earliest. */
function compare(a: RankedWindow, b: RankedWindow): number {
  return (
    b.free.length + b.maybe.length - (a.free.length + a.maybe.length) ||
    b.free.length - a.free.length ||
    a.busy.length - b.busy.length
  );
}

export function rankWindows(
  event: Offer,
  participants: readonly Pick<Participant, "id" | "answers">[],
): RankedWindow[] {
  const ranked = windowsFor(event).map((slots) => {
    const result: RankedWindow = {
      rank: 0,
      slots,
      free: [],
      maybe: [],
      busy: [],
      unanswered: [],
      everyone: false,
    };
    for (const participant of participants) {
      result[stateFor(participant, slots)].push(participant.id);
    }
    result.everyone = result.busy.length + result.unanswered.length === 0;
    return result;
  });

  // The sort is stable and windowsFor is in date order, so ties stay earliest first.
  ranked.sort(compare);
  ranked.forEach((window, index) => {
    const previous = ranked[index - 1];
    window.rank = previous && compare(previous, window) === 0 ? previous.rank : index + 1;
  });
  return ranked;
}
