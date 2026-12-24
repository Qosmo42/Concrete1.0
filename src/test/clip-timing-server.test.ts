// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { clipAudioVersion, pcmWav } from "@/lib/clip-timing";
import { prepareClipPhrase } from "@/lib/clip-timing.server";
import { PaymentRequiredError } from "@lovable.dev/ai-gateway";
const mock = vi.hoisted(() => ({ transcribe: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", async (original) => ({ ...(await original<typeof import("@lovable.dev/ai-gateway")>()), transcribeAudio: mock.transcribe }));

function database(state?: string) {
  let claim = "existing", text = "Saved words";
  const updates: unknown[] = [], filters: unknown[] = [];
  const from = vi.fn((table: string) => {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn((...args: unknown[]) => { filters.push(args); return chain; }),
      upsert: vi.fn(async (row: { claim: string }) => { if (!state) claim = row.claim; return { error: null }; }),
      update: vi.fn((row: { text?: string; state?: string }) => { updates.push(row); if (row.text) text = row.text; return chain; }),
      single: vi.fn(async () => ({ error: null, data: table === "listening_clips" ? { episode_id: "episode", position_seconds: 21.032 } : table === "episodes" ? { duration_seconds: 2699, audio_url: "https://audio.example/podcast.mp3", audio_path: null } : { claim, state: state ?? "generating", text, start_seconds: 6.032, end_seconds: 11.032 } })),
      then(resolve: (value: { error: null }) => unknown) { return Promise.resolve(resolve({ error: null })); },
    };
    return chain;
  });
  return { db: { from } as unknown as SupabaseClient<Database>, filters, updates };
}
async function input() {
  return { id: "clip", index: 0, version: await clipAudioVersion("https://audio.example/podcast.mp3"), audio: new File([pcmWav(new Float32Array(80000))], "phrase.wav", { type: "audio/wav" }) };
}
describe("Clip transcription safety", () => {
  it("keeps absolute source times and owner scopes while caching each completed phrase", async () => {
    const d = database(); mock.transcribe.mockResolvedValue({ text: "Measured words" });
    expect(await prepareClipPhrase(d.db, "owner", await input())).toEqual({ status: "ready", phrase: { text: "Measured words", start: 6.032, end: 11.032 } });
    expect(d.filters).toContainEqual(["user_id", "owner"]);
    expect(d.updates).toContainEqual({ text: "Measured words", state: "ready" });
    const saved = database("ready"); mock.transcribe.mockClear();
    expect((await prepareClipPhrase(saved.db, "owner", await input())).status).toBe("ready");
    expect(mock.transcribe).not.toHaveBeenCalled();
  });
  it.each(["generating", "uncertain", "blocked"])("never repeats a %s request", async state => {
    mock.transcribe.mockClear();
    expect((await prepareClipPhrase(database(state).db, "owner", await input())).status).toBe("pending");
    expect(mock.transcribe).not.toHaveBeenCalled();
  });
  it("stops credit failures and preserves unknown outcomes instead of replaying", async () => {
    const blocked = database(); mock.transcribe.mockRejectedValue(new PaymentRequiredError("credit"));
    expect((await prepareClipPhrase(blocked.db, "owner", await input())).status).toBe("stopped");
    expect(blocked.updates).toContainEqual({ state: "blocked" });
    const uncertain = database(); mock.transcribe.mockRejectedValue(new Error("disconnected"));
    await prepareClipPhrase(uncertain.db, "owner", await input());
    expect(uncertain.updates).toContainEqual({ state: "uncertain" });
  });
  it("refuses stale recordings and unmeasured audio before charging", async () => {
    mock.transcribe.mockClear();
    await expect(prepareClipPhrase(database().db, "owner", { ...await input(), version: "old" })).rejects.toThrow("changed");
    await expect(prepareClipPhrase(database().db, "owner", { ...await input(), audio: new File(["wrong"], "phrase.wav") })).rejects.toThrow("measured");
    expect(mock.transcribe).not.toHaveBeenCalled();
  });
});