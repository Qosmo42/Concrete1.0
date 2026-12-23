import { test, expect } from "vitest";
import { rank, cast } from "../shared/stories";
import { answer, script } from "../server/provider";
import { restore } from "../app/threads";
test("current demand and lifetime engagement prioritize different characters", () => {
  expect(rank(false)[0]?.id).toBe("nyla");
  expect(rank(true)[0]?.id).toBe("selene");
  const empty = { ...cast[0]!, stats: [0, 0, 0, 0] };
  expect(rank(false, [empty, ...cast]).at(-1)).toBe(empty);
});
test("every story handles both paths and free text in all locales", () => {
  for (const story of cast)
    for (const lang of ["en", "de", "ru"] as const) {
      for (const [i, c] of story.choices.entries())
        expect(answer({ story, lang, text: c[lang], turn: 0 })).toBe(
          story.branches[i]![lang],
        );
      expect(answer({ story, lang, text: "?", turn: 1 })).toBe(story.end[lang]);
    }
});
test("aborting interrupts the provider", async () => {
  const c = new AbortController();
  const stream = script
    .stream({ story: cast[0]!, lang: "ru", text: "Hi", turn: 0 }, c.signal)[Symbol.asyncIterator]();
  expect((await stream.next()).value).toBeTruthy();
  c.abort();
  expect((await stream.next()).done).toBe(true);
});
test("interrupted drafts remain attached to their chat", () => {
  const state = restore(
    JSON.stringify({
      nyla: {
        draft: "A",
        turns: [{ text: "?", reply: "Yes", status: "stream" }],
      },
      other: { draft: "B", turns: [] },
    }),
  );
  expect(state.nyla?.turns[0]?.status).toBe("stopped");
  expect(state.nyla?.draft).toBe("A");
  expect(state.other).toBeUndefined();
});
