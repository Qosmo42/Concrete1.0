import { readMickeyNotes } from "./mickeynotes.server";
import { exactMeetingPerson, meetingPersonScript, needsMeetingBackground, normalizedPersonName } from "./meeting-context";

export async function prepareMeetingContext(names: string[]) {
  const unique = [...new Map(names.filter(n => n.trim() && needsMeetingBackground(n)).map(n => [normalizedPersonName(n), n])).values()].slice(0, 4);
  const scripts: string[] = [];
  let unavailable = 0;
  for (const name of unique) {
    try {
      const search = await readMickeyNotes({ kind: "people", q: name });
      if (search.kind !== "people") throw new Error("Unexpected people response");
      const match = exactMeetingPerson(name, search.page.items, search.page.next_cursor);
      if (!match) { unavailable++; continue; }
      const result = await readMickeyNotes({ kind: "people", q: "", id: match.id });
      if (result.kind !== "person" || normalizedPersonName(result.detail.person.name) !== normalizedPersonName(name)) { unavailable++; continue; }
      scripts.push(meetingPersonScript(result.detail));
    } catch { unavailable++; }
  }
  if (unavailable) scripts.push("Background context wasn’t available for every guest. Uncertain matches were left out.");
  return scripts.join("\n\n");
}