// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { podcastRefreshWindow } from "@/lib/podcast-refresh";
import { launchDailyPodcastRefresh, claimPodcastRefresh, finishPodcastRefresh } from "@/lib/podcast-refresh.server";
import { syncPodcastFeed } from "@/lib/podcast-player.server";
vi.mock("@/lib/podcast-player.server", () => ({ syncPodcastFeed: vi.fn() }));

function database(data: unknown) {
  const rpc = vi.fn().mockResolvedValue({ data, error: null });
  return { rpc, db: { rpc } as unknown as SupabaseClient<Database> };
}
describe("Daily Eastern podcast checks", () => {
  it("checks at 6 a.m. in standard time, not at 5 or 7", () => {
    expect(podcastRefreshWindow(new Date("2026-12-07T11:00:20Z"))).toEqual({ due: true, day: "2026-12-07" });
    expect(podcastRefreshWindow(new Date("2026-12-07T10:00:00Z")).due).toBe(false);
    expect(podcastRefreshWindow(new Date("2026-12-07T12:00:00Z")).due).toBe(false);
  });
  it("checks at 6 a.m. in daylight time and on both DST transition days", () => {
    for (const date of ["2026-07-01T10:00:20Z", "2026-03-08T10:00:20Z", "2026-11-01T11:00:20Z"]) expect(podcastRefreshWindow(new Date(date)).due).toBe(true);
    expect(podcastRefreshWindow(new Date("2026-07-01T11:00:00Z")).due).toBe(false);
  });
  it("skips the other UTC candidate without any database work", async () => {
    const { db, rpc } = database(0);
    expect(await launchDailyPodcastRefresh(db, new Date("2026-12-07T10:00:00Z"))).toEqual({ ok: true, skipped: true });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("launches the owner-resolving atomic daily dispatcher without caller-selected owner or feed", async () => {
    const { db, rpc } = database(15);
    expect(await launchDailyPodcastRefresh(db, new Date("2026-12-07T11:00:00Z"))).toEqual({ ok: true, dispatched: 15 });
    expect(rpc).toHaveBeenCalledWith("launch_daily_podcast_refresh");
  });
  it("rejects invalid, expired or already-consumed claims before reading feeds", async () => {
    const { db, rpc } = database([]);
    expect(await claimPodcastRefresh(db, "task-id", "invalid-token")).toBeNull();
    expect(rpc).toHaveBeenCalledWith("claim_podcast_refresh", expect.objectContaining({ p_id: "task-id", p_token: "invalid-token" }));
  });
  it("refreshes only the trusted task's owner/feed using existing curation-preserving ingestion", async () => {
    const { db, rpc } = database(true);
    vi.mocked(syncPodcastFeed).mockResolvedValueOnce({ added: 2, message: "2 new episodes" });
    const task = { id: "task", lease: "lease", owner_id: "pinned-owner", feed_id: "feed", feed_url: "https://example.com/feed" };
    expect(await finishPodcastRefresh(db, task)).toEqual({ ok: true });
    expect(syncPodcastFeed).toHaveBeenLastCalledWith(db, "pinned-owner", { id: "feed", url: "https://example.com/feed" });
    expect(rpc).toHaveBeenCalledWith("finish_podcast_refresh", { p_id: "task", p_lease: "lease", p_ok: true });
  });
  it("records a failed check without altering the queue or treating failure as success", async () => {
    const { db, rpc } = database(true);
    vi.mocked(syncPodcastFeed).mockRejectedValueOnce(new Error("Provider unavailable"));
    expect(await finishPodcastRefresh(db, { id: "task", lease: "lease", owner_id: "owner", feed_id: "feed", feed_url: "https://example.com/feed" })).toEqual({ ok: false });
    expect(rpc).toHaveBeenCalledWith("finish_podcast_refresh", { p_id: "task", p_lease: "lease", p_ok: false });
  });
});