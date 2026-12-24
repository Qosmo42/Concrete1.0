// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { syncPodcastFeed } from "@/lib/podcast-player.server";
import { podcastSourceGuid } from "@/lib/podcast-player";
const feed = { id: "00000000-0000-4000-8000-000000000001", url: "https://example.com/feed" };
const content = { title: "Development show", episodes: [{ guid: "same-guid", title: "Fixture", description: "", audio: "https://audio.example.com/fixture.mp3", duration: 100, artwork: null, sourceUrl: null, publishedAt: null }] };
describe("Podcast refresh persistence", () => {
  function database(existing: unknown) {
    const chain = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: existing, error: null }), insert: vi.fn().mockResolvedValue({ error: null }), update: vi.fn(), then: (resolve: (v: object) => void) => resolve({ error: null }) };
    chain.select.mockReturnValue(chain); chain.eq.mockReturnValue(chain); chain.update.mockReturnValue(chain);
    return { chain, db: { from: vi.fn().mockReturnValue(chain) } as unknown as SupabaseClient<Database> };
  }
  it("imports episodes as new without auto-queueing and scopes GUID checks to the verified owner", async () => {
    const { chain, db } = database(null);
    expect((await syncPodcastFeed(db, "verified-owner", feed, content)).added).toBe(1);
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "verified-owner", inbox_state: "new", source_guid: podcastSourceGuid(feed.url, "same-guid"), podcast_feed_id: feed.id }));
    expect(chain.eq).toHaveBeenCalledWith("user_id", "verified-owner");
  });
  it("refresh does not duplicate or reset an already archived or queued episode", async () => {
    const { chain, db } = database({ id: "existing-episode", podcast_feed_id: feed.id });
    expect((await syncPodcastFeed(db, "verified-owner", feed, content)).added).toBe(0);
    expect(chain.insert).not.toHaveBeenCalled();
    expect(chain.update).toHaveBeenCalledTimes(1);
    expect(chain.update).toHaveBeenCalledWith(expect.objectContaining({ title: "Development show" }));
  });
});
