// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), transcribe: vi.fn(), deliver: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
vi.mock("@/lib/voice-notes.server", () => ({ transcribeVoiceRecording: mock.transcribe, keepVoiceNoteDraft: vi.fn() }));
vi.mock("@/lib/mickeynotes-delivery.server", () => ({ deliverStoredVoiceNote: mock.deliver }));
import { handleListener, mintListenerCode, mintListenerToken, listenerHash } from "@/lib/listener.server";
import { absoluteHttps, listenerTextInput, listenerProgressInput, deliveryDisposition, deliveryBackoff, validateListenerMp4 } from "@/lib/listener";
const owner = "00000000-0000-4000-8000-000000000001", other = "00000000-0000-4000-8000-000000000002", id = "00000000-0000-4000-8000-000000000003";
const token = `rml_${"a".repeat(64)}`;
const req = (action: string, body?: object, auth: string = token) => new Request(`http://localhost:8080/api/public/listener/v1/${action}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
function chain(result: unknown) {
  const q = { select: vi.fn(), update: vi.fn(), eq: vi.fn(), in: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn(), single: vi.fn(), delete: vi.fn(), then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve) };
  for (const key of ["select", "update", "eq", "in", "order", "limit", "maybeSingle", "single", "delete"] as const) q[key].mockReturnValue(q);
  return q;
}
describe("Private Android listener", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it("mints independent random credentials and hashes them", () => {
    expect(mintListenerCode()).toMatch(/^[A-Za-z0-9_-]{43}$/); expect(mintListenerToken()).toMatch(/^rml_[a-f0-9]{64}$/);
    expect(mintListenerCode()).not.toBe(mintListenerCode()); expect(listenerHash(token)).toHaveLength(64); expect(listenerHash(token)).not.toContain("rml_");
  });
  it("refuses missing, bad and worker tokens before any data call", async () => {
    for (const auth of ["", "rml_bad", `rmw_${"a".repeat(64)}`]) { const response = await handleListener(req("episodes", undefined, auth), "episodes"); expect(response.status).toBe(401); expect(await response.json()).toEqual({ ok: false, error: "Unauthorized" }); }
    expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.from).not.toHaveBeenCalled();
  });
  it("refuses revoked credentials and never reads private data", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: null }); const r = await handleListener(req("episodes"), "episodes"); expect(r.status).toBe(401); expect(mock.from).not.toHaveBeenCalled();
  });
  it("reports invalid, expired and burned codes as 400 without returning a token", async () => {
    mock.rpc.mockImplementation(async name => ({ data: name === "listener_link_limit" ? true : null, error: null }));
    const r = await handleListener(req("link", { code: mintListenerCode(), device_name: "Car" }), "link"); expect(r.status).toBe(400); expect(await r.json()).not.toHaveProperty("token");
  });
  it("rate limits linking before parsing the submitted code", async () => {
    mock.rpc.mockResolvedValue({ data: false, error: null }); const r = await handleListener(req("link", { code: mintListenerCode(), device_name: "Car" }), "link"); expect(r.status).toBe(429); expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it("returns the new device credential once after atomic exchange", async () => {
    mock.rpc.mockImplementation(async name => ({ data: name === "listener_link_limit" ? true : id, error: null }));
    const r = await handleListener(req("link", { code: mintListenerCode(), device_name: "Car" }), "link"); const body = await r.json(); expect(body.token).toMatch(/^rml_[a-f0-9]{64}$/); expect(body.device_id).toBe(id); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mock.rpc.mock.calls[1]?.[1]).toMatchObject({ p_token_hash: listenerHash(body.token) });
  });
  it("scopes every episode and state query to the authenticated device owner", async () => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    const queries: ReturnType<typeof chain>[] = [];
    mock.from.mockImplementation(table => { const q = chain({ data: table === "profiles" ? { playback_speed: 1.3, podcast_playback_speed: 1.5 } : table === "listening_states" ? { episode_id: other, queue_ids: [other] } : [], error: null }); queries.push(q); return q; });
    const r = await handleListener(req("episodes"), "episodes"); expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ episodes: [], queue_ids: [], current_episode_id: null, playback_speed: 1.3 });
    for (const q of queries.slice(0, -1)) expect(q.eq).toHaveBeenCalledWith("user_id", owner);
    expect(queries.at(-1)?.eq).toHaveBeenCalledWith("id", owner);
    expect(queries[0]?.eq).toHaveBeenCalledWith("is_sample", false);
  });
  it("passes explicit paused progress without selecting episode listening", async () => {
    mock.rpc.mockImplementation(async name => ({ data: name === "listener_authenticate" ? { id, user_id: owner, name: "Car" } : "saved", error: null }));
    const response = await handleListener(req("progress", { episode_id: id, position_seconds: 12.345, completed: false, takeover: false, playing: false }), "progress");
    expect(response.status).toBe(200);
    expect(mock.rpc).toHaveBeenCalledWith("listener_progress_state", { p_device: id, p_episode: id, p_position: 12.345, p_completed: false, p_takeover: false, p_playing: false });
  });
  it("rejects invalid limits and negative or unbounded progress", () => {
    expect(listenerProgressInput.safeParse({ episode_id: id, position_seconds: -1, completed: false }).success).toBe(false);
    expect(listenerProgressInput.safeParse({ episode_id: id, position_seconds: Infinity, completed: false }).success).toBe(false);
  });
  it("reads the device owner's shared playback speed in whoami", async () => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    const q = chain({ data: { playback_speed: 1.3, podcast_playback_speed: 1.5 }, error: null }); mock.from.mockReturnValue(q);
    const r = await handleListener(req("whoami"), "whoami");
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, device_id: id, device_name: "Car", playback_speed: 1.3, podcast_playback_speed: 1.5 });
    expect(mock.from).toHaveBeenCalledWith("profiles"); expect(q.select).toHaveBeenCalledWith("playback_speed,podcast_playback_speed"); expect(q.eq).toHaveBeenCalledWith("id", owner);
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it.each([0.5, 1.3, 3])("saves speed %s only to the authenticated device owner's profile", async speed => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    const q = chain({ data: { playback_speed: speed, podcast_playback_speed: 1 }, error: null }); mock.from.mockReturnValue(q);
    const request = new Request(`http://localhost:8080/api/public/listener/v1/preferences?user_id=${other}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ playback_speed: speed }) });
    const r = await handleListener(request, "preferences");
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, playback_speed: speed, podcast_playback_speed: 1 });
    expect(mock.from).toHaveBeenCalledExactlyOnceWith("profiles"); expect(q.update).toHaveBeenCalledExactlyOnceWith({ playback_speed: speed });
    expect(q.eq).toHaveBeenCalledExactlyOnceWith("id", owner); expect(q.select).toHaveBeenCalledWith("playback_speed,podcast_playback_speed"); expect(q.maybeSingle).toHaveBeenCalled();
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it.each([0.49, 3.01, -1, null, "1.3"])("rejects invalid playback speed %s without updating a profile", async speed => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    const r = await handleListener(req("preferences", { playback_speed: speed }), "preferences");
    expect(r.status).toBe(400); expect(await r.json()).toEqual({ ok: false, error: "Invalid request." });
    expect(r.headers.get("Cache-Control")).toBe("private, no-store"); expect(mock.from).not.toHaveBeenCalled();
  });
  it("rejects missing, nonfinite and caller-owned preference fields", async () => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    for (const body of ['{}', '{"playback_speed":1e999}', JSON.stringify({ playback_speed: 1.3, user_id: other })]) {
      const r = await handleListener(new Request("http://localhost:8080/api/public/listener/v1/preferences", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body }), "preferences");
      expect(r.status).toBe(400);
    }
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("denies a preferences save without a token before touching private data", async () => {
    const r = await handleListener(new Request("http://localhost:8080/api/public/listener/v1/preferences", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"playback_speed":1.3}' }), "preferences");
    expect(r.status).toBe(401); expect(await r.json()).toEqual({ ok: false, error: "Unauthorized" });
    expect(r.headers.get("Cache-Control")).toBe("private, no-store"); expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.from).not.toHaveBeenCalled();
  });
  it("does not claim success if a profile is missing or its save fails", async () => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    for (const result of [{ data: null, error: null }, { data: null, error: { message: "private detail" } }]) {
      mock.from.mockReturnValue(chain(result));
      const r = await handleListener(req("preferences", { playback_speed: 1.3, podcast_playback_speed: 1.5 }), "preferences");
      expect(r.status).toBe(503); expect(await r.text()).not.toContain("private detail");
    }
  });
  it("routes fractional progress through the owner-scoped atomic operation", async () => {
    mock.rpc.mockImplementation(async name => ({ data: name === "listener_authenticate" ? { id, user_id: owner, name: "Car" } : true, error: null }));
    const r = await handleListener(req("progress", { episode_id: id, position_seconds: 123.456, completed: false }), "progress"); expect(r.status).toBe(200); expect(mock.rpc).toHaveBeenCalledWith("listener_progress", { p_device: id, p_episode: id, p_position: 123.456, p_completed: false });
  });
  it("rejects another owner's capture ID without revealing its transcript", async () => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    mock.from.mockReturnValue(chain({ data: { id, user_id: other, transcript: "Private other-owner text" }, error: null }));
    const r = await handleListener(req("voice-notes", { capture_id: id, captured_at: "2026-12-07T01:00:00Z", source: "voice_search", transcript: "New text" }), "voice-notes"); expect(r.status).toBe(409); expect(await r.text()).not.toContain("Private other-owner text"); expect(mock.deliver).not.toHaveBeenCalled();
  });
  it("claims a handoff and rejects stale device progress without retrying ownership", async () => {
    mock.rpc.mockImplementation(async name => ({ data: name === "listener_authenticate" ? { id, user_id: owner, name: "Car" } : "saved", error: null }));
    const saved = await handleListener(req("progress", { episode_id: id, position_seconds: 123.456, completed: false, takeover: true }), "progress");
    expect(saved.status).toBe(200);
    expect(mock.rpc).toHaveBeenCalledWith("listener_progress_handoff", { p_device: id, p_episode: id, p_position: 123.456, p_completed: false, p_takeover: true });
    mock.rpc.mockImplementation(async name => ({ data: name === "listener_authenticate" ? { id, user_id: owner, name: "Car" } : "conflict", error: null }));
    const stale = await handleListener(req("progress", { episode_id: id, position_seconds: 124.789, completed: false, takeover: false }), "progress");
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ ok: false, error: "Playback moved to another device. Refresh the queue before resuming." });
    expect(stale.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it("retries an existing capture without re-transcribing or creating another draft", async () => {
    mock.rpc.mockResolvedValue({ data: { id, user_id: owner, name: "Car" }, error: null });
    mock.from.mockReturnValue(chain({ data: { id, user_id: owner, transcript: "Existing thought" }, error: null }));
    mock.deliver.mockResolvedValue({ transcript: "Existing thought", delivery: "sent" });
    const form = new FormData(); form.set("capture_id", id); form.set("captured_at", "2026-12-07T01:00:00Z"); form.set("source", "car_mic"); form.set("audio", new File(["ignored on retry"], "note.m4a", { type: "audio/mp4" }));
    const r = await handleListener(new Request("http://localhost:8080/api/public/listener/v1/voice-notes", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form }), "voice-notes"); expect(r.status).toBe(200); expect(mock.transcribe).not.toHaveBeenCalled(); expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it("bounds voice-search text and requires source and offset capture time", () => {
    const input = { capture_id: id, captured_at: "2026-12-06T20:00:00-05:00", source: "voice_search", transcript: "Thought" };
    expect(listenerTextInput.safeParse(input).success).toBe(true);
    expect(listenerTextInput.safeParse({ ...input, transcript: "x".repeat(8001) }).success).toBe(false);
    expect(listenerTextInput.safeParse({ ...input, captured_at: "2026-12-06" }).success).toBe(false);
    expect(listenerTextInput.safeParse({ ...input, user_id: other }).success).toBe(false);
  });
  it("does not retry permanent MickeyNotes errors but preserves 5xx", () => {
    for (const status of [400,401,409,413,415]) expect(deliveryDisposition(status)).toBe("failed"); expect(deliveryDisposition(500)).toBe("pending"); expect(deliveryDisposition(503)).toBe("pending"); expect(deliveryDisposition(200)).toBe("sent"); expect(deliveryDisposition(201)).toBe("sent");
    expect(deliveryBackoff(1)).toBe(900); expect(deliveryBackoff(2)).toBe(1800); expect(deliveryBackoff(20)).toBe(21600);
  });
  it("only returns absolute HTTPS artwork URLs", () => {
    expect(absoluteHttps("/art.png")).toBeNull(); expect(absoluteHttps("http://example.com/art.png")).toBeNull(); expect(absoluteHttps("https://example.com/art.png")).toBe("https://example.com/art.png");
  });
  it("validates AAC MP4 duration, refusing files longer than two minutes", () => {
    function atom(type: string, body: Uint8Array) { const bytes = new Uint8Array(body.length + 8); new DataView(bytes.buffer).setUint32(0, bytes.length); bytes.set(new TextEncoder().encode(type), 4); bytes.set(body, 8); return bytes; }
    const join = (...parts: Uint8Array[]) => { const b = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { b.set(p, i); i += p.length; } return b; };
    function fixture(seconds: number) { const mvhd = new Uint8Array(24); const v = new DataView(mvhd.buffer); v.setUint32(12, 1000); v.setUint32(16, seconds*1000); const entry = atom("mp4a", new Uint8Array(28)); const stsd = join(new Uint8Array(8), entry); return join(atom("ftyp", new Uint8Array(8)), atom("moov", join(atom("mvhd", mvhd), atom("trak", atom("mdia", atom("minf", atom("stbl", atom("stsd", stsd)))))))); }
    expect(validateListenerMp4(fixture(120))).toBe(120); expect(() => validateListenerMp4(fixture(121))).toThrow(); expect(() => validateListenerMp4(new TextEncoder().encode("not audio"))).toThrow();
  });
});
