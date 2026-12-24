// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverVoiceNote } from "@/lib/mickeynotes-capture.server";

const input = { id: "00000000-0000-4000-8000-000000000001", transcript: "Development capture fixture.\n\nDo not create a task.", created_at: "2026-12-07T01:00:00+00:00" };
const note = { id: input.id, title: "Development fixture", slug: `voice-note-${input.id}`, created_at: input.created_at };
describe("MickeyNotes create-only delivery", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => { vi.stubEnv("MICKEYNOTES_CAPTURE_KEY", ""); vi.stubEnv("MICKEYNOTES_VOICE_NOTE_KEY", "development-test-only"); vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("sends plain text and the stable ID only to the fixed create endpoint", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true, created: true, note }, { status: 201 }));
    expect((await deliverVoiceNote(input)).delivered).toBe(true);
    const [url, options] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://mickeynotes.com/api/public/radio-capture/v1/voice-notes");
    expect(options?.method).toBe("POST"); expect(options?.redirect).toBe("manual");
    expect(JSON.parse(String(options?.body))).toEqual({ capture_id: input.id, transcript: input.transcript, captured_at: input.created_at });
  });
  it("retains the same capture and transcript on retries and simultaneous sends", async () => {
    const seen = new Set<string>(); let creations = 0;
    fetchMock.mockImplementation(async (_url, options) => {
      const body = JSON.parse(String(options?.body));
      const created = !seen.has(body.capture_id); seen.add(body.capture_id); if (created) creations++;
      return Response.json({ ok: true, created, note }, { status: created ? 201 : 200 });
    });
    const results = await Promise.all([deliverVoiceNote(input), deliverVoiceNote(input)]);
    expect(results.every(result => result.delivered)).toBe(true); expect(creations).toBe(1);
    expect((await deliverVoiceNote(input)).message).toContain("No duplicate");
    expect(fetchMock.mock.calls.every(([, options]) => JSON.parse(String(options?.body)).capture_id === input.id)).toBe(true);
  });
  it("does not retry or reinterpret changed-text conflicts", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: false, error: "Conflict" }, { status: 409 }));
    const result = await deliverVoiceNote(input);
    expect(result.delivered).toBe(false); expect(result.message).toContain("original MickeyNotes note is unchanged"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("preserves uncertain outcomes so the same capture can be retried", async () => {
    fetchMock.mockRejectedValue(new Error("Network failure"));
    const result = await deliverVoiceNote(input);
    expect(result.delivered).toBe(false); expect(result.message).toContain("could not be confirmed"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("rejects missing keys without making a request", async () => {
    vi.stubEnv("MICKEYNOTES_VOICE_NOTE_KEY", "");
    expect((await deliverVoiceNote(input)).delivered).toBe(false); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("reports revoked keys without leaking upstream bodies", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "private upstream details" }, { status: 401 }));
    const result = await deliverVoiceNote(input);
    expect(result.delivered).toBe(false); expect(result.message).toContain("replace the separate voice-note key"); expect(result.message).not.toContain("private upstream details");
  });
  it("does not claim delivery from malformed receipts or redirects", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true }));
    expect((await deliverVoiceNote(input)).delivered).toBe(false);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "https://example.com" } }));
    expect((await deliverVoiceNote(input)).delivered).toBe(false); expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("does not recreate a previously delivered, deleted note", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true, created: false, note: null }));
    const result = await deliverVoiceNote(input); expect(result.delivered).toBe(true); expect(result.message).toContain("not recreated");
  });
  it("prefers the new capture key and preserves the original captured time", async () => {
    vi.stubEnv("MICKEYNOTES_CAPTURE_KEY", "new-development-capture-key");
    fetchMock.mockResolvedValue(Response.json({ ok: true, created: true, note }, { status: 201 }));
    const captured_at = "2026-12-06T20:00:00-05:00";
    expect((await deliverVoiceNote({ ...input, captured_at })).delivery).toBe("sent");
    const options = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer new-development-capture-key");
    expect(JSON.parse(String(options?.body)).captured_at).toBe(captured_at);
  });
  it("marks permanent failures failed and leaves server errors pending for scheduled backoff", async () => {
    for (const status of [400, 401, 409, 413, 415, 500, 503]) {
      fetchMock.mockResolvedValueOnce(Response.json({ ok: false }, { status }));
      const result = await deliverVoiceNote(input);
      expect(result.delivery).toBe(status >= 500 ? "pending" : "failed");
      expect(result.errorCode).toBe(`http_${status}`);
    }
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });
});