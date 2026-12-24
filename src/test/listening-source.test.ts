// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerMusicResume, resumeLastListening } from "@/lib/music-playback-coordination";

const mocks = vi.hoisted(() => ({ spotify: vi.fn(), start: vi.fn() }));
vi.mock("@/lib/music-spotify.server", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/music-spotify.server")>(), spotifyCall: mocks.spotify,
}));
vi.mock("@/lib/music-live.server", () => ({ startLiveMusic: mocks.start }));
import { controlMusic, rememberMusicSource } from "@/lib/music.server";

afterEach(() => vi.clearAllMocks());
describe("Last listening source", () => {
  it.each(["play", "next", "previous"])("records music after confirmed %s without changing the queue", async command => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const db = { from: vi.fn(() => ({ upsert })) };
    mocks.spotify.mockResolvedValue(null);
    await controlMusic(db as never, "owner", { command });
    expect(mocks.spotify.mock.invocationCallOrder[0]).toBeLessThan(upsert.mock.invocationCallOrder[0]!);
    expect(db.from).toHaveBeenCalledWith("listening_states");
    const row = upsert.mock.calls[0]?.[0];
    expect(row).toMatchObject({ user_id: "owner", last_source: "music", last_source_at: expect.any(String) });
    expect(Number.isNaN(Date.parse(row.last_source_at))).toBe(false);
    expect(row).not.toHaveProperty("queue_ids"); expect(row).not.toHaveProperty("episode_id");
  });
  it("radio uses the shared play command which records the mode", async () => {
    mocks.start.mockResolvedValue({ ok: true, mix_id: "mix" });
    expect(await controlMusic({} as never, "owner", { command: "radio" })).toEqual({ ok: true, mix_id: "mix" });
    expect(mocks.start).toHaveBeenCalledWith({}, "owner", { command: "radio" });
  });
  it("does not record failed playback or pause/seek", async () => {
    const from = vi.fn();
    mocks.spotify.mockRejectedValueOnce(new Error("Unavailable"));
    await expect(controlMusic({ from } as never, "owner", { command: "next" })).rejects.toThrow();
    mocks.spotify.mockResolvedValue(null);
    await controlMusic({ from } as never, "owner", { command: "pause" });
    await controlMusic({ from } as never, "owner", { command: "seek", position_ms: 0 });
    expect(from).not.toHaveBeenCalled();
  });
  it("reports a failed mode save without replaying Spotify", async () => {
    const db = { from: () => ({ upsert: async () => ({ error: { message: "offline" } }) }) };
    await expect(rememberMusicSource(db as never, "owner")).rejects.toMatchObject({ code: "listening_state_failed" });
  });
  it("resumes My Supermix instead of the episode queue when music was last", async () => {
    const music = vi.fn().mockResolvedValue({ ok: true }), episodes = vi.fn();
    const unregister = registerMusicResume(music);
    try {
      await resumeLastListening("music", episodes);
      expect(music).toHaveBeenCalledOnce(); expect(episodes).not.toHaveBeenCalled();
    } finally { unregister(); }
  });
  it.each(["episodes", null])("resumes episodes for %s", async source => {
    const music = vi.fn(), episodes = vi.fn(); const unregister = registerMusicResume(music);
    try { await resumeLastListening(source, episodes); expect(episodes).toHaveBeenCalledOnce(); expect(music).not.toHaveBeenCalled(); }
    finally { unregister(); }
  });
  it("does not fall back to episodes when music is unavailable", async () => {
    const episodes = vi.fn();
    await expect(resumeLastListening("music", episodes)).rejects.toThrow("not ready");
    expect(episodes).not.toHaveBeenCalled();
  });
});