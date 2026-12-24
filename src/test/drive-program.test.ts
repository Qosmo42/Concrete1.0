import { describe, expect, it } from "vitest";
import { composeDriveProgram, driveProgramEpisodeId } from "@/lib/drive-program";
import { spokenSegments } from "@/lib/worker";
const long = Array.from({ length: 2000 }, (_, i) => `Word${i}.`).join(" ");
describe("drive program", () => {
  it("keeps Brain Gym's thinking break inside a combined drive recording", () => {
    const script = composeDriveProgram([{ stationId: "brain", title: "Brain Gym", transcript: "What is two plus two? Take a moment. The answer is four." }], 20, 1)!;
    const segments = spokenSegments(script);
    const answerIndex = segments.findIndex(s => s.text.includes("The answer is four."));
    expect(answerIndex).toBeGreaterThan(0);
    expect(segments[answerIndex - 1]?.text).toContain("Take a moment.");
    expect(segments[answerIndex - 1]?.pause_after_ms).toBe(3000);
  });
  it("fits the drive length at the saved speed", () => {
    const script = composeDriveProgram([{ stationId: "morning", title: "A", transcript: long }, { stationId: "brain", title: "B", transcript: long }], 10, 1)!;
    expect(script.split(/\s+/).length).toBeLessThanOrEqual(1500);
    expect(script).toContain("That's your drive");
  });
  it("is stable for the same drive", async () => {
    expect(await driveProgramEpisodeId("u", "2026-12-07", 20, "Daily Mix", ["a"])).toBe(await driveProgramEpisodeId("u", "2026-12-07", 20, "Daily Mix", ["a"]));
  });
});
