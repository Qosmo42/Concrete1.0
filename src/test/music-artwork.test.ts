import { describe, expect, it, vi } from "vitest";
import { withArtwork } from "@/lib/music-live.server";
import { spotifyCall } from "@/lib/music-spotify.server";

vi.mock("@/lib/music-spotify.server", async (original) => ({ ...await original<typeof import("@/lib/music-spotify.server")>(), spotifyCall: vi.fn() }));
const base = { title: "T", artist: "A", category: "familiar" as const, reason: "", relaxed: [], duration_ms: null, duration_source: "unknown" as const };
const a = "00000000-0000-4000-8000-00000000000a", b = "00000000-0000-4000-8000-00000000000b";

describe("Supermix track artwork", () => {
  it("gives every song an artwork_url or null", async () => {
    const q = { select: () => q, eq: () => q, in: async () => ({ data: [{ id: a, spotify_id: "s1" }], error: null }) };
    vi.mocked(spotifyCall).mockResolvedValue({ tracks: [{ id: "s1", album: { images: [{ url: "https://i.scdn.co/image/x" }] } }] });
    const out = await withArtwork({ from: () => q } as never, "owner", [{ ...base, id: a }, { ...base, id: b }]);
    expect(out.map((t) => t.artwork_url)).toEqual(["https://i.scdn.co/image/x", null]);
    vi.mocked(spotifyCall).mockClear();
    await withArtwork({ from: () => q } as never, "owner", [{ ...base, id: a }]);
    expect(spotifyCall).not.toHaveBeenCalled();
  });
});
