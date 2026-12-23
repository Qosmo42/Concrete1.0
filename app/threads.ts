import { cast } from "../shared/stories";
export type Turn = {
  text: string;
  reply: string;
  status: "stream" | "done" | "error" | "stopped";
};
export type Thread = {
  draft: string;
  turns: Turn[];
  top: number | null;
  updated: number;
};
export type Threads = Record<string, Thread>;
export const fresh = (): Thread => ({
  draft: "",
  turns: [],
  top: null,
  updated: 0,
});
export function restore(raw: string): Threads {
  const data = JSON.parse(raw);
  const result: Threads = {};
  for (const { id } of cast) {
    const t = data?.[id];
    if (
      typeof t?.draft !== "string" ||
      !Array.isArray(t.turns) ||
      !t.turns.every(
        (p: Turn) => typeof p?.text === "string" && typeof p.reply === "string",
      )
    )
      continue;
    for (const p of t.turns) if (p.status === "stream") p.status = "stopped";
    result[id] = t;
  }
  return result;
}
