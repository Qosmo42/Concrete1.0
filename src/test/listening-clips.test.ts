import { describe, expect, it } from "vitest";
import { clipInput, clipWindow } from "@/lib/listening-clips";
describe("Timestamped listening clips", () => {
  it("preserves fractional source-time positions instead of rounding to a minute or applying playback speed", () => {
    const result = clipInput.parse({ id: "00000000-0000-4000-8000-000000000001", episodeId: "00000000-0000-4000-8000-000000000002", position: 123.456 });
    expect(result.position).toBe(123.456);
  });
  it("rejects invalid timestamps and missing source episodes", () => {
    const input = { id: "00000000-0000-4000-8000-000000000001", episodeId: "00000000-0000-4000-8000-000000000002", position: -1 };
    expect(clipInput.safeParse(input).success).toBe(false); expect(clipInput.safeParse({ ...input, position: Infinity }).success).toBe(false); expect(clipInput.safeParse({ ...input, episodeId: "", position: 10 }).success).toBe(false);
  });
  it("replays fifteen seconds before and thirty seconds after a marker", () => { expect(clipWindow(123.456, 600)).toEqual({ start: 108.456, end: 153.456 }); });
  it("clamps replay to the beginning and known end without relying on a stale short duration", () => {
    expect(clipWindow(5, 600)).toEqual({ start: 0, end: 35 }); expect(clipWindow(590, 600)).toEqual({ start: 575, end: 600 }); expect(clipWindow(123.456, 100)).toEqual({ start: 108.456, end: 153.456 });
  });
});