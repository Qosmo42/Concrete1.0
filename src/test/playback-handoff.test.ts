import { describe, expect, it } from "vitest";
import { playbackSaveLane, queueCursor, sourcePosition } from "@/lib/playback-handoff";

describe("Exact playback handoff", () => {
  it("keeps source milliseconds rather than playback-speed-adjusted time", () => {
    expect(sourcePosition(123.4564)).toBe(123.456);
    expect(sourcePosition(1.234)).toBe(1.234);
  });
  it("identifies the exact current queue item without changing order", () => {
    const ids = ["podcast-a", "spanish", "podcast-b"];
    expect(queueCursor(ids, "podcast-b")).toBe(2);
    expect(queueCursor(ids, "unqueued")).toBeNull();
    expect(queueCursor(ids, null)).toBeNull();
    expect(ids).toEqual(["podcast-a", "spanish", "podcast-b"]);
  });
  it("serializes saves so a slow previous-track save cannot finish after a new-track save", async () => {
    const lane = playbackSaveLane();
    const order: string[] = [];
    let release!: () => void;
    const barrier = new Promise<void>(resolve => { release = resolve; });
    const old = lane(async () => { await barrier; order.push("old-position"); });
    const next = lane(async () => { order.push("new-track"); });
    await Promise.resolve();
    expect(order).toEqual([]);
    release(); await Promise.all([old, next]);
    expect(order).toEqual(["old-position", "new-track"]);
  });
  it("does not block future saves after a failed request", async () => {
    const lane = playbackSaveLane();
    await expect(lane(async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    await expect(lane(async () => "saved")).resolves.toBe("saved");
  });
});