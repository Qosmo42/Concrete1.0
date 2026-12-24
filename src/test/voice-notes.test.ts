import { beforeEach, describe, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({ transcribe: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", async original => {
  const actual = await original<typeof import("@lovable.dev/ai-gateway")>();
  return { ...actual, transcribeAudio: sdk.transcribe };
});
import { validateVoiceRecording, voiceNoteInput, VOICE_NOTE_MAX_BYTES } from "@/lib/voice-notes";
import { transcribeVoiceRecording, keepVoiceNoteDraft } from "@/lib/voice-notes.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

describe("Voice-note capture rules", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it("accepts microphone audio, including Opus MIME parameters", () => {
    const file = new File(["audio"], "voice.webm", { type: "audio/webm;codecs=opus" });
    expect(validateVoiceRecording(file)).toBe(file);
  });
  it("rejects empty, oversized or non-audio recordings before transcription", () => {
    expect(() => validateVoiceRecording(new File([], "voice.webm", { type: "audio/webm" }))).toThrow();
    expect(() => validateVoiceRecording(new File([new Uint8Array(VOICE_NOTE_MAX_BYTES + 1)], "voice.webm", { type: "audio/webm" }))).toThrow();
    expect(() => validateVoiceRecording(new File(["html"], "voice.html", { type: "text/html" }))).toThrow();
    expect(sdk.transcribe).not.toHaveBeenCalled();
  });
  it("uses the transcription model and preserves the spoken text without summarizing", async () => {
    sdk.transcribe.mockResolvedValue({ text: "Remember to call Chris about the client site." });
    const file = new File(["audio"], "voice.webm", { type: "audio/webm" });
    expect(await transcribeVoiceRecording(file)).toEqual({ ok: true, transcript: "Remember to call Chris about the client site." });
    expect(sdk.transcribe).toHaveBeenCalledWith({ model: "openai/gpt-transcribe", file, language: "en" });
  });
  it("does not invent a note when no speech is returned", async () => {
    sdk.transcribe.mockResolvedValue({ text: "  " });
    expect((await transcribeVoiceRecording(new File(["audio"], "voice.webm", { type: "audio/webm" }))).ok).toBe(false);
  });
  it("bounds note text and requires a stable capture UUID", () => {
    const input = { id: "00000000-0000-4000-8000-000000000001", transcript: " A quick thought " };
    expect(voiceNoteInput.parse(input).transcript).toBe("A quick thought");
    expect(voiceNoteInput.safeParse({ ...input, id: "new-note" }).success).toBe(false);
    expect(voiceNoteInput.safeParse({ ...input, transcript: "x".repeat(8001) }).success).toBe(false);
  });
  it("keeps retries on the same capture ID and derives ownership from the verified caller", async () => {
    const input = { id: "00000000-0000-4000-8000-000000000001", transcript: "Keep this exact note." };
    const chain = { upsert: vi.fn().mockResolvedValue({ error: null }), select: vi.fn(), eq: vi.fn(), single: vi.fn().mockResolvedValue({ data: input, error: null }) };
    chain.eq.mockReturnValue(chain); chain.select.mockReturnValue(chain);
    const db = { from: vi.fn().mockReturnValue(chain) } as unknown as SupabaseClient<Database>;
    await keepVoiceNoteDraft(db, "verified-owner", input);
    await keepVoiceNoteDraft(db, "verified-owner", input);
    expect(chain.upsert).toHaveBeenCalledTimes(2);
    for (const args of chain.upsert.mock.calls) expect(args).toEqual([{ ...input, user_id: "verified-owner" }, { onConflict: "id", ignoreDuplicates: true }]);
    expect(chain.eq).toHaveBeenCalledWith("user_id", "verified-owner");
  });
  it("preserves the original capture text before delivery even if a retry submits edits", async () => {
    const input = { id: "00000000-0000-4000-8000-000000000001", transcript: "Original capture." };
    const chain = { upsert: vi.fn().mockResolvedValue({ error: null }), select: vi.fn(), eq: vi.fn(), single: vi.fn().mockResolvedValue({ data: { ...input, created_at: "2026-12-07T00:00:00Z" }, error: null }) };
    chain.select.mockReturnValue(chain); chain.eq.mockReturnValue(chain);
    const db = { from: vi.fn().mockReturnValue(chain) } as unknown as SupabaseClient<Database>;
    expect((await keepVoiceNoteDraft(db, "verified-owner", input, true)).transcript).toBe(input.transcript);
    await expect(keepVoiceNoteDraft(db, "verified-owner", { ...input, transcript: "Edited capture." }, true)).rejects.toThrow("original capture is unchanged");
    expect(chain.upsert).toHaveBeenCalledWith({ ...input, user_id: "verified-owner" }, { onConflict: "id", ignoreDuplicates: true });
    expect(chain.eq).toHaveBeenCalledWith("user_id", "verified-owner");
  });
});