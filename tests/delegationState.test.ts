import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendTranscriptDeltaToTimeline,
  DelegationCoordinator,
  extractDelegationPrompt,
  isExplicitCancelUtterance,
  truncateForLiveAppend,
  type TimelineEntry,
  type TranscriptFragment,
} from "../src/lib/delegationState";

describe("delegationState & voice race hardening", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("merges full-duplex overlapping user and assistant deltas independently", () => {
    let timeline: TimelineEntry[] = [];

    timeline = appendTranscriptDeltaToTimeline(timeline, {
      speaker: "user",
      delta: "Open Chrome and",
      startMs: 1000,
      endMs: 1400,
    });
    timeline = appendTranscriptDeltaToTimeline(timeline, {
      speaker: "assistant",
      delta: "Got it",
      startMs: 1350,
      endMs: 1550,
    });
    timeline = appendTranscriptDeltaToTimeline(timeline, {
      speaker: "user",
      delta: " check the weather in Tokyo.",
      startMs: 1600,
      endMs: 2200,
    });

    expect(timeline).toHaveLength(2);
    expect(timeline[0].kind).toBe("user_speech");
    expect(timeline[0].text).toBe("Open Chrome and check the weather in Tokyo.");
    expect(timeline[1].kind).toBe("assistant_speech");
    expect(timeline[1].text).toBe("Got it");
  });

  it("never replays stale prior speech when no fresh user fragments exist", () => {
    const fragments: TranscriptFragment[] = [
      { speaker: "user", delta: "Delete the temp folder", startMs: 1000, endMs: 1800 },
    ];

    const first = extractDelegationPrompt(fragments, 0, 1900);
    expect(first.prompt).toBe("Delete the temp folder");
    expect(first.consumedThroughMs).toBe(1800);

    // Second delegation with no new user speech MUST return empty string, never replay the prior command
    const second = extractDelegationPrompt(fragments, first.consumedThroughMs, 4000);
    expect(second.prompt).toBe("");
    expect(second.consumedThroughMs).toBe(1800);
  });

  it("drops a pending 220ms delegation when the user switches from Computer A to Computer B", () => {
    const coord = new DelegationCoordinator();
    const dispatched: Array<{ computerId: string; prompt: string }> = [];

    coord.startSession("comp_A");
    coord.pushFragment({ speaker: "user", delta: "Open terminal", startMs: 100, endMs: 400 });

    coord.scheduleDelegation({
      delegationId: "del_1",
      offsetMs: 450,
      delayMs: 220,
      onReady: (payload) => dispatched.push({ computerId: payload.computerId, prompt: payload.prompt }),
    });

    // Switch computer before the 220ms debounce finishes
    vi.advanceTimersByTime(100);
    coord.switchComputer("comp_B");
    vi.advanceTimersByTime(300);

    // Must never fire on Computer A OR Computer B
    expect(dispatched).toHaveLength(0);

    // A later delegation on Computer B must not inherit Computer A's speech either
    const noFresh = vi.fn();
    coord.scheduleDelegation({
      delegationId: "del_2",
      offsetMs: 900,
      delayMs: 220,
      onReady: (payload) => dispatched.push({ computerId: payload.computerId, prompt: payload.prompt }),
      onNoFreshSpeech: noFresh,
    });
    vi.advanceTimersByTime(250);
    expect(dispatched).toHaveLength(0);
    expect(noFresh).toHaveBeenCalledWith("del_2");
  });

  it("deduplicates duplicate delegation IDs and invalidates queued timers on stop", () => {
    const coord = new DelegationCoordinator();
    const onReady = vi.fn();

    coord.startSession("comp_A");
    coord.pushFragment({ speaker: "user", delta: "Open Firefox", startMs: 100, endMs: 300 });

    expect(
      coord.scheduleDelegation({
        delegationId: "dup_id",
        offsetMs: 350,
        delayMs: 220,
        onReady,
      }),
    ).toBe(true);
    // Duplicate ID is ignored
    expect(
      coord.scheduleDelegation({
        delegationId: "dup_id",
        offsetMs: 350,
        delayMs: 220,
        onReady,
      }),
    ).toBe(false);

    // Emergency stop invalidates pending timer synchronously
    coord.invalidatePending();
    vi.advanceTimersByTime(300);
    expect(onReady).not.toHaveBeenCalled();
  });

  it("detects explicit cancel utterances without false positives and truncates safely", () => {
    expect(isExplicitCancelUtterance("stop")).toBe(true);
    expect(isExplicitCancelUtterance("Open Sky stop that!")).toBe(true);
    expect(isExplicitCancelUtterance("Please cancel the task")).toBe(true);
    expect(isExplicitCancelUtterance("Open Spotify and play Stop This Train")).toBe(false);

    const long = "word ".repeat(400);
    const out = truncateForLiveAppend(long, 120);
    expect(out.length).toBeLessThanOrEqual(120);
    expect(out.endsWith("…")).toBe(true);
  });
});
