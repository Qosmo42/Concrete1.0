import { describe, expect, it, vi } from "vitest";
import { generateMusic } from "@/lib/music.server";
import { candidateInput, musicConfigSchema } from "@/lib/music";
const owner = "00000000-0000-4000-8000-000000000001";
function song(n: number, fields: Record<string, unknown> = {}) { return { ...candidateInput.parse({ title: `Fixture ${n}`, artist: `Artist ${n}`, explicit_content: false, category: "favorite" }), id: `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`, user_id: owner, spotify_id: String(n).repeat(22), spotify_duration_ms: 180000, spotify_explicit: false, resolution_status: "matched", resolved_at: new Date().toISOString(), selected_count: 0, last_selected_at: null, loved: false, excluded: false, snoozed_until: null, ...fields }; }
function database(pool: ReturnType<typeof song>[]) {
  const rpc = vi.fn(async () => ({ data: "00000000-0000-4000-8000-000000000009", error: null }));
  return { rpc, from: (table: string) => {
    const result = { data: table === "music_candidates" ? pool : { config: musicConfigSchema.parse({ track_count: 10 }) }, error: null };
    const q = { select: () => q, eq: () => q, order: () => q, limit: async () => result, maybeSingle: async () => result };
    return q;
  } };
}
describe("playable organic selection", () => {
  it("starts from confirmed recordings rather than letting one unmatched song block Play", async () => {
    const valid = song(2); const db = database([song(1,{ spotify_id: null, resolution_status: "unavailable" }), valid]);
    const mix = await generateMusic(db as never, owner, { ready_only: true });
    expect(mix.tracks.map((t) => t.id)).toEqual([valid.id]);
  });
  it("keeps liked songs imported long ago in the mix", async () => {
    const old = new Date(Date.now() - 60 * 86400000).toISOString();
    const db = database(Array.from({ length: 10 }, (_, i) => song(i + 1, { resolved_at: old })));
    const mix = await generateMusic(db as never, owner, { ready_only: true });
    expect(mix.tracks).toHaveLength(10);
  });
  it("keeps a permitted current recording first with no duplicates", async () => {
    const current = song(2); const db = database([song(1), current, song(3)]);
    const mix = await generateMusic(db as never, owner, { ready_only: true, current_spotify_id: current.spotify_id });
    expect(mix.tracks[0]?.id).toBe(current.id);
    expect(new Set(mix.tracks.map((t) => t.id)).size).toBe(mix.tracks.length);
    expect(mix.diagnostics.actual.favorite).toBe(mix.tracks.length);
  });
  it("never retains an excluded current recording in future choices", async () => {
    const current = song(2,{ excluded: true }); const valid = song(1); const db = database([valid,current]);
    const mix = await generateMusic(db as never, owner, { ready_only: true, current_spotify_id: current.spotify_id });
    expect(mix.tracks.map((t) => t.id)).toEqual([valid.id]);
  });
});