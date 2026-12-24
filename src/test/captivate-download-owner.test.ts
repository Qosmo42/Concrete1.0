// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ claims: vi.fn(), rpc: vi.fn(), from: vi.fn(), eq: vi.fn(), row: vi.fn(), fetch: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getClaims: mock.claims }, rpc: mock.rpc, from: mock.from }) }));
import { handleCaptivateDownload, streamCaptivateDownload } from "@/lib/captivate-download.server";
const id = "589511aa-48ec-4d5e-b5e0-8680248e0731";
const source = "https://episodes.captivate.fm/episode/eb4903e5-58bd-4d44-8d32-e5d96e76869b.mp3";
const direct = "https://podcasts.captivate.fm/media/e9022bdf-e0cd-4365-aea4-61321dc01f07/Episode-442.mp3";
const request = (token = true) => new Request(`http://localhost:8080/api/audio-download/${id}`, { headers: token ? { Authorization: "Bearer fixture.jwt.token" } : {} });
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("fetch", mock.fetch); vi.stubEnv("SUPABASE_URL", "https://example.com"); vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
  const query = { select: () => query, eq: mock.eq, maybeSingle: mock.row };
  mock.eq.mockReturnValue(query); mock.from.mockReturnValue(query);
  mock.claims.mockResolvedValue({ data: { claims: { sub: "owner" } }, error: null }); mock.rpc.mockResolvedValue({ data: true, error: null });
  mock.row.mockResolvedValue({ data: { audio_url: source, publisher: "Podcast fixture" }, error: null });
  mock.fetch.mockImplementation(async (_url: string, init: RequestInit) => init.method === "HEAD" ? new Response(null, { status: 302, headers: { Location: direct } }) : new Response("audio", { headers: { "Content-Type": "audio/mpeg", "Content-Length": "5", "Set-Cookie": "never-forward" } }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("Owner-only Captivate download relay", () => {
  it("verifies JWT and Google-owner access, reads only owned non-samples and streams audio without credentials", async () => {
    const response = await handleCaptivateDownload(request(), id);
    expect(response.status).toBe(200); expect(await response.text()).toBe("audio");
    expect(mock.claims).toHaveBeenCalledWith("fixture.jwt.token"); expect(mock.rpc).toHaveBeenCalledWith("is_radio_owner");
    expect(mock.eq.mock.calls).toEqual([["id", id], ["user_id", "owner"], ["is_sample", false]]);
    expect(mock.fetch.mock.calls.map(([url]) => url)).toEqual([source, direct]);
    for (const [, init] of mock.fetch.mock.calls) { expect(init.redirect).toBe("manual"); expect(init.credentials).toBe("omit"); expect(init.headers).toBeUndefined(); }
    expect(response.headers.get("Cache-Control")).toBe("private, no-store"); expect(response.headers.get("Set-Cookie")).toBeNull();
  });
  it("refuses missing/invalid tokens and non-owner callers before episode reads or source fetches", async () => {
    expect((await handleCaptivateDownload(request(false), id)).status).toBe(401);
    mock.claims.mockResolvedValueOnce({ data: null, error: new Error("invalid") });
    expect((await handleCaptivateDownload(request(), id)).status).toBe(401);
    mock.rpc.mockResolvedValueOnce({ data: false, error: null });
    expect((await handleCaptivateDownload(request(), id)).status).toBe(403);
    expect(mock.from).not.toHaveBeenCalled(); expect(mock.fetch).not.toHaveBeenCalled();
  });
  it.each([null, { audio_url: source, publisher: null }, { audio_url: "http://127.0.0.1/audio.mp3", publisher: "Fixture" }])("refuses missing/foreign/sample/nonpodcast and arbitrary-host episodes", async data => {
    mock.row.mockResolvedValue({ data, error: null });
    expect((await handleCaptivateDownload(request(), id)).status).toBe(400); expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("rejects further redirects, oversized or non-MP3 responses", async () => {
    for (const upstream of [new Response(null, { status: 302, headers: { Location: "https://evil.example" } }), new Response("html", { headers: { "Content-Type": "text/html", "Content-Length": "4" } }), new Response("audio", { headers: { "Content-Type": "audio/mpeg", "Content-Length": String(257 * 1024 * 1024) } })]) {
      mock.fetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: direct } })).mockResolvedValueOnce(upstream);
      const response = await streamCaptivateDownload(source, new AbortController().signal);
      expect([502, 413]).toContain(response.status);
    }
  });
  it("rejects truncated or overlength streams rather than caching partial audio", async () => {
    for (const length of [4, 6]) {
      mock.fetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: direct } })).mockResolvedValueOnce(new Response("audio", { headers: { "Content-Type": "audio/mpeg", "Content-Length": String(length) } }));
      const response = await streamCaptivateDownload(source, new AbortController().signal);
      await expect(response.arrayBuffer()).rejects.toThrow("interrupted");
    }
  });
});