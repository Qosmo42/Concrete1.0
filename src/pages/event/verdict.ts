import type { RankedWindow } from "../../../shared/rank.ts";

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
/** Past this many names a sentence stops being readable. */
const MAX_NAMED = 4;

export function nameList(names: string[]): string {
  if (names.length <= MAX_NAMED) return list.format(names);
  return list.format([...names.slice(0, MAX_NAMED - 1), `${names.length - MAX_NAMED + 1} others`]);
}

/** Keeps a name's text direction to itself when it is put into a sentence. */
export const isolate = (name: string) => `\u2068${name}\u2069`;

/** Where the group stands, in one sentence. The list under it has the dates and names. */
export function verdict(ranked: RankedWindow[]): string {
  const best = ranked[0];
  if (!best) return "The length of this plan does not fit the dates on offer.";
  const people = best.free.length + best.maybe.length + best.busy.length + best.unanswered.length;
  if (best.free.length + best.maybe.length === 0) {
    const anyBusy = ranked.some((window) => window.busy.length > 0);
    return anyBusy
      ? "Nobody can make any of these dates yet."
      : "No answers yet. The best dates show here as people reply.";
  }
  if (people === 1) return "Only one person has answered so far.";
  if (best.everyone) {
    const count = ranked.filter((window) => window.everyone).length;
    return count === 1 ? "1 date works for everyone." : `${count} dates work for everyone.`;
  }
  return ranked.some((window) => window.unanswered.length > 0)
    ? "No date works for everyone yet."
    : "No date works for everyone.";
}

/** Only the people who are not simply free: "Ana maybe, Ben busy, Tom not answered". */
export function exceptions(window: RankedWindow, nameOf: (id: string) => string): string {
  const said = [
    ["maybe", "maybe"],
    ["busy", "busy"],
    ["unanswered", "not answered"],
  ] as const;
  const parts = said
    .filter(([state]) => window[state].length > 0)
    .map(([state, word]) => `${nameList(window[state].map((id) => isolate(nameOf(id))))} ${word}`);
  return parts.join(", ") || "Everyone is free";
}
