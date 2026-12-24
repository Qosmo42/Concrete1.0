// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), upsert: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
import { handleListener } from "@/lib/listener.server";
const owner = "00000000-0000-4000-8000-000000000001", other = "00000000-0000-4000-8000-000000000002";
const deviceId = "00000000-0000-4000-8000-000000000003", clipId = "00000000-0000-4000-8000-000000000004", episodeId = "00000000-0000-4000-8000-000000000005";
const token = `rml_${"a".repeat(64)}`;
const input = { clip_id: clipId, episode_id: episodeId, position_seconds: 123.456 };
type Clip = { id: string; user_id: string; episode_id: string; position_seconds: number | string };
let stored: Clip | null, episodeAvailable: boolean;
const queries: { table: string; eq: ReturnType<typeof vi.fn> }[] = [];
function request(body: unknown = input, authenticate = true) {
  return new Request("http://localhost:8080/api/public/listener/v1/clips", { method: "POST", headers: { "Content-Type": "application/json", ...(authenticate ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
}
describe("Android source-time clips", () => {
  beforeEach(() => {
    vi.clearAllMocks(); stored = null; episodeAvailable = true; queries.length = 0;
    mock.rpc.mockResolvedValue({ data: { id: deviceId, user_id: owner, name: "Clip development fixture" }, error: null });
    mock.upsert.mockImplementation(async (row: Clip) => { stored ??= { ...row }; return { data: null, error: null }; });
    mock.from.mockImplementation(table => {
      const result = { data: table === "episodes" ? episodeAvailable ? { id: episodeId } : null : stored, error: null };
      const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(), upsert: mock.upsert, then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      for (const key of ["select", "eq", "maybeSingle"] as const) q[key].mockReturnValue(q);
      queries.push({ table, eq: q.eq }); return q;
    });
  });
  it.each([0, 123.456, 172800])("saves position %s with device ownership and millisecond precision", async position => {
    const r = await handleListener(request({ ...input, position_seconds: position }), "clips");
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, clip_id: clipId, position_seconds: position });
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mock.upsert).toHaveBeenCalledExactlyOnceWith({ id: clipId, user_id: owner, episode_id: episodeId, position_seconds: position }, { onConflict: "id", ignoreDuplicates: true });
    expect(queries[0]?.eq).toHaveBeenCalledWith("id", episodeId); expect(queries[0]?.eq).toHaveBeenCalledWith("user_id", owner); expect(queries[0]?.eq).toHaveBeenCalledWith("is_sample", false);
    expect(queries.at(-1)?.eq).toHaveBeenCalledWith("id", clipId);
    expect(mock.from.mock.calls.every(([table]) => table === "episodes" || table === "listening_clips")).toBe(true);
  });
  it("returns the same original marker on offline retry without changing its position", async () => {
    const first = await handleListener(request(), "clips"); expect(first.status).toBe(200);
    const original = { ...stored! };
    const retry = await handleListener(request({ ...input, position_seconds: 999.999 }), "clips");
    expect(retry.status).toBe(200); expect(await retry.json()).toEqual({ ok: true, clip_id: clipId, position_seconds: 123.456 });
    expect(stored).toEqual(original); expect(mock.upsert).toHaveBeenCalledTimes(2);
    for (const [, options] of mock.upsert.mock.calls) expect(options).toEqual({ onConflict: "id", ignoreDuplicates: true });
  });
  it("returns the table's millisecond precision without speed adjustment or minute rounding", async () => {
    mock.upsert.mockImplementation(async row => { stored = { ...row, position_seconds: "123.457" }; return { data: null, error: null }; });
    const r = await handleListener(request({ ...input, position_seconds: 123.4567 }), "clips");
    expect(r.status).toBe(200); expect((await r.json()).position_seconds).toBe(123.457);
    expect(mock.upsert.mock.calls[0]?.[0].position_seconds).toBe(123.4567);
  });
  it.each(["another user's", "missing", "sample"])("returns 400 for a %s episode, never 404 or a save", async () => {
    episodeAvailable = false;
    const r = await handleListener(request(), "clips");
    expect(r.status).toBe(400); expect(await r.json()).toEqual({ ok: false, error: "Invalid clip." });
    expect(queries[0]?.eq).toHaveBeenCalledWith("user_id", owner); expect(queries[0]?.eq).toHaveBeenCalledWith("is_sample", false);
    expect(mock.upsert).not.toHaveBeenCalled();
  });
  it("refuses a foreign clip ID with 400 and preserves the existing clip", async () => {
    stored = { id: clipId, user_id: other, episode_id: deviceId, position_seconds: 987.654 };
    const original = { ...stored };
    const r = await handleListener(request(), "clips");
    expect(r.status).toBe(400); expect(await r.json()).toEqual({ ok: false, error: "Invalid clip." });
    expect(stored).toEqual(original); expect(r.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it.each([-0.001, 172800.001, null, "123.456"])("rejects invalid position %s with 400 before data access", async position => {
    const r = await handleListener(request({ ...input, position_seconds: position }), "clips");
    expect(r.status).toBe(400); expect(await r.json()).toEqual({ ok: false, error: "Invalid request." }); expect(mock.from).not.toHaveBeenCalled();
  });
  it.each([{ ...input, clip_id: "bad" }, { ...input, episode_id: "bad" }, { clip_id: clipId, episode_id: episodeId }, { ...input, user_id: other }])("rejects invalid or missing fields", async body => {
    expect((await handleListener(request(body), "clips")).status).toBe(400); expect(mock.from).not.toHaveBeenCalled();
  });
  it("rejects a nonfinite JSON number", async () => {
    const r = await handleListener(new Request("http://localhost:8080/api/public/listener/v1/clips", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: `{"clip_id":"${clipId}","episode_id":"${episodeId}","position_seconds":1e999}` }), "clips");
    expect(r.status).toBe(400); expect(mock.from).not.toHaveBeenCalled();
  });
  it("returns 401 without a token before reading or saving anything", async () => {
    const r = await handleListener(request(input, false), "clips");
    expect(r.status).toBe(401); expect(await r.json()).toEqual({ ok: false, error: "Unauthorized" });
    expect(r.headers.get("Cache-Control")).toBe("private, no-store"); expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.from).not.toHaveBeenCalled();
  });
});