// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  feedbackDimension,
  feedbackInput,
  lessonCycle,
  preparationInput,
  preparationLabel,
  remakeEpisodeId,
  screenScript,
} from "@/lib/radio-editorial";
import {
  EditorialError,
  generationFailure,
  claimGeneration,
  finishGeneration,
  generateRadioText,
} from "@/lib/radio-editorial.server";
import { NetworkError, PaymentRequiredError, PermissionDeniedError } from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
const mock = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@lovable.dev/ai-gateway")>()),
  streamResponse: mock.stream,
}));
const valid =
  "Here's a new thinking challenge. What is two plus two? Take a moment. The answer is four. Adding two pairs makes four objects in all.";
describe("private editorial rules", () => {
  it("keeps preferences and difficulty in independent feedback dimensions", () => {
    expect(feedbackDimension("more")).toBe("preference");
    expect(feedbackDimension("less")).toBe("preference");
    expect(feedbackDimension("too_easy")).toBe("difficulty");
    expect(feedbackDimension("too_hard")).toBe("difficulty");
    expect(
      feedbackInput.safeParse({ episodeId: "bad", value: "more", userId: "other" }).success,
    ).toBe(false);
  });
  it("limits automatic inventory to four supported drive lengths", () => {
    expect(preparationInput.parse({ minutes: [20, 30] }).minutes).toEqual([20, 30]);
    expect(preparationInput.safeParse({ minutes: [] }).success).toBe(false);
    expect(preparationInput.safeParse({ minutes: [20, 30, 45, 60, 90] }).success).toBe(false);
    expect(preparationInput.safeParse({ minutes: [25] }).success).toBe(false);
  });
  it("cycles curiosity through three parts of the same topic before moving on", () => {
    const day = new Date(Math.ceil(Date.parse("2026-12-01") / (3 * 86400000)) * 3 * 86400000);
    const cycle = (offset: number) =>
      lessonCycle(new Date(day.getTime() + offset * 86400000).toISOString().slice(0, 10), [
        "space",
        "weather",
      ]);
    expect([cycle(0).part, cycle(1).part, cycle(2).part]).toEqual([1, 2, 3]);
    expect(cycle(0).topic).toBe(cycle(2).topic);
    expect(cycle(3).topic).not.toBe(cycle(0).topic);
  });
  it("rejects missing real-thinking cues and accepts properly paused challenges", () => {
    expect(screenScript(valid, "brain")).toEqual([]);
    expect(screenScript(valid.replace("Take a moment.", ""), "brain")).toContain(
      "missing_thinking_pause",
    );
  });
  it("rejects exact repeated editions, assistant chatter and unspoken formatting", () => {
    expect(screenScript(valid, "brain", [valid])).toContain("repeated_edition");
    expect(screenScript(`${valid} Let me know if you need help.`, "brain")).toContain(
      "assistant_chatter",
    );
    expect(screenScript(`${valid}\nhttps://example.org`, "brain")).toContain("unspoken_format");
  });
  it("refuses truncated or oversized scripts instead of chopping a story", () => {
    expect(screenScript("hello", "spanish")).toContain("empty_script");
    expect(screenScript("a".repeat(36001), "spanish")).toContain("script_too_long");
  });
  it("never automatically replays unknown AI outcomes and pauses access/credit denials", () => {
    expect(generationFailure(new NetworkError("lost", { outcome: "unknown" })).state).toBe(
      "uncertain",
    );
    expect(generationFailure(new PaymentRequiredError("credit"))).toEqual({
      state: "blocked",
      code: "payment_required",
    });
    expect(generationFailure(new PermissionDeniedError("denied"))).toEqual({
      state: "blocked",
      code: "permission_denied",
    });
    expect(generationFailure(new EditorialError("repeated_edition")).state).toBe("failed");
  });
  it("keeps remake requests stable and separated by owner and original episode", async () => {
    const a = await remakeEpisodeId("owner", "original", "request");
    expect(await remakeEpisodeId("owner", "original", "request")).toBe(a);
    expect(await remakeEpisodeId("other", "original", "request")).not.toBe(a);
    expect(await remakeEpisodeId("owner", "different", "request")).not.toBe(a);
  });
  it("labels recording, writing, ready and uncertain states truthfully", () => {
    expect(preparationLabel("generating", false)).toBe("Writing your program");
    expect(preparationLabel("ready", false, "leased")).toBe("Home PC is recording");
    expect(preparationLabel("uncertain", false)).toContain("review before retrying");
    expect(preparationLabel("ready", true)).toBe("Ready to listen");
  });
  it("claims atomically and uses the same claim when finalizing", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const db = { rpc } as unknown as SupabaseClient<Database>;
    const claim = await claimGeneration(db, "owner", "episode", "brain");
    expect(claim).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith(
      "radio_generation_claim",
      expect.objectContaining({ p_owner: "owner", p_id: "episode", p_manual: false }),
    );
    await finishGeneration(db, "owner", "episode", claim!, "ready");
    expect(rpc).toHaveBeenCalledWith(
      "radio_generation_finish",
      expect.objectContaining({ p_claim: claim, p_owner: "owner", p_state: "ready" }),
    );
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await claimGeneration(db, "owner", "episode", "brain")).toBeNull();
  });
  it("drains streams and rejects incomplete output or a provider refusal", async () => {
    mock.stream.mockResolvedValue(
      (async function* () {
        yield { type: "response.output_text.delta", delta: valid };
        yield { type: "response.completed" };
      })(),
    );
    expect(await generateRadioText("rules", "sources")).toBe(valid);
    mock.stream.mockResolvedValue(
      (async function* () {
        yield { type: "response.output_text.delta", delta: valid };
      })(),
    );
    await expect(generateRadioText("rules", "sources")).rejects.toThrow("Incomplete");
    let drained = false;
    mock.stream.mockResolvedValue(
      (async function* () {
        yield { type: "response.refusal.delta", delta: "no" };
        yield { type: "response.completed" };
        drained = true;
      })(),
    );
    await expect(generateRadioText("rules", "sources")).rejects.toThrow("editorial");
    expect(drained).toBe(true);
  });
});

it("persists a pause after exhausted rate limits rather than starting the next automatic item",async()=>{
  const {RateLimitError}=await import("@lovable.dev/ai-gateway");
  expect(generationFailure(new RateLimitError("limited",{outcome:"not_started"}))).toEqual({state:"blocked",code:"rate_limited"});
});
