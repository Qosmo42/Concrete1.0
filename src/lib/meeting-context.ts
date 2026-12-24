import { spokenText } from "./content-sources";
import type { PersonDetail } from "./mickeynotes";

export function normalizedPersonName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}
const familiarCoworkers = new Set([
  "Brooke Desmond", "Ali Green", "Ashlea Lanier",
].map(normalizedPersonName));

export function needsMeetingBackground(name: string) {
  return !familiarCoworkers.has(normalizedPersonName(name));
}
export function exactMeetingPerson<T extends { id: string; name: string }>(name: string, people: T[], nextCursor: string | null) {
  // A truncated search can hide a second namesake; do not guess or use fuzzy matching.
  if (nextCursor || normalizedPersonName(name).split(" ").length < 2) return null;
  const matches = people.filter(p => normalizedPersonName(p.name) === normalizedPersonName(name));
  return matches.length === 1 ? matches[0] ?? null : null;
}
export function meetingPersonScript(detail: PersonDetail) {
  const p = detail.person;
  const parts = [`Before meeting ${spokenText(p.name)}, here’s the context saved in MickeyNotes.`];
  if (p.company) parts.push(`Company: ${spokenText(p.company)}.`);
  if (p.role) parts.push(`Role: ${spokenText(p.role)}.`);
  if (p.summary) parts.push(spokenText(p.summary).slice(0, 500));
  for (const meeting of detail.recent_meetings.slice(0, 2)) {
    if (meeting.summary) parts.push(`From a previous meeting, ${spokenText(meeting.title)}: ${spokenText(meeting.summary).slice(0, 350)}`);
  }
  if (parts.length === 1) parts.push("No background details were available.");
  return parts.join("\n\n");
}