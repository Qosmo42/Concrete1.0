import { describe, expect, it } from "vitest";
import { prependProgram } from "@/lib/listening-queue";

describe("Program playback preserves the queue", () => {
  const podcasts = ["podcast-1", "podcast-2", "podcast-3", "podcast-4"].map(id => ({ id }));
  it.each(["station", "prepared-drive", "on-the-spot-drive", "daily-mix", "chapter-lineup"])("%s keeps all four podcasts behind the program", id => {
    expect(prependProgram(podcasts, [{ id }])).toEqual([{ id }, ...podcasts]);
    expect(podcasts).toHaveLength(4);
  });
  it("moves an already queued program forward without duplicates or podcast reordering", () => {
    expect(prependProgram([podcasts[0]!, { id: "station" }, ...podcasts.slice(1)], [{ id: "station" }, { id: "station" }])).toEqual([{ id: "station" }, ...podcasts]);
  });
  it("keeps the queue when no audio fits a drive", () => {
    expect(prependProgram(podcasts, [])).toEqual(podcasts);
  });
  it("keeps newly added podcasts when successive programs start", () => {
    const first = prependProgram(podcasts, [{ id: "station" }]);
    const latest = [...first, { id: "new-podcast" }];
    expect(prependProgram(latest, [{ id: "drive" }])).toEqual([{ id: "drive" }, ...latest]);
  });
});