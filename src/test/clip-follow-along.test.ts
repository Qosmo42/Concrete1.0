import { describe, expect, it } from "vitest";
import { exactClipTime } from "@/lib/clip-follow-along";

describe("Clip playback reference", () => {
  it("shows the saved source moment to milliseconds including rounding carry", () => {
    expect(exactClipTime(123.456)).toBe("2:03.456");
    expect(exactClipTime(59.9999)).toBe("1:00.000");
  });
});
