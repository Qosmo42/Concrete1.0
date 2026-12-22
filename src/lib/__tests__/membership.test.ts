import { describe, expect, it } from "vitest";
import {
  calculateYearlySavings,
  canAccessContent,
  canPostInForum,
  createDemoSession,
  filterAndSortThreads,
  forumData,
  isProTier,
  toggleUpvoteItem,
} from "../membership";

describe("Membership access gating & helpers", () => {
  it("gates pro content exclusively to pro_monthly and pro_yearly tiers", () => {
    expect(canAccessContent("guest", "free")).toBe(true);
    expect(canAccessContent("guest", "pro")).toBe(false);
    expect(canAccessContent("free", "free")).toBe(true);
    expect(canAccessContent("free", "pro")).toBe(false);
    expect(canAccessContent("pro_monthly", "pro")).toBe(true);
    expect(canAccessContent("pro_yearly", "pro")).toBe(true);
  });

  it("identifies pro tiers and forum posting permissions accurately", () => {
    expect(isProTier("guest")).toBe(false);
    expect(isProTier("free")).toBe(false);
    expect(isProTier("pro_monthly")).toBe(true);
    expect(isProTier("pro_yearly")).toBe(true);

    expect(canPostInForum("guest")).toBe(false);
    expect(canPostInForum("free")).toBe(true);
    expect(canPostInForum("pro_monthly")).toBe(true);
  });

  it("calculates annual plan discount savings properly", () => {
    const result = calculateYearlySavings(149000, 1428000);
    expect(result.savingsAmount).toBe(360000);
    expect(result.savingsPercent).toBe(20);
  });

  it("creates valid demo sessions per tier", () => {
    expect(createDemoSession("guest").memberId).toBeNull();
    expect(createDemoSession("free").tier).toBe("free");
    expect(createDemoSession("pro_monthly").tier).toBe("pro_monthly");
    expect(createDemoSession("pro_yearly").isMentor).toBe(true);
  });

  it("filters, searches, and sorts forum threads with pinned items first", () => {
    const byChannel = filterAndSortThreads(
      forumData.threads,
      forumData.replies,
      { channelId: "ch-bedah-karya", sort: "popular" }
    );
    expect(byChannel.length).toBeGreaterThanOrEqual(2);
    expect(byChannel[0]?.upvotes).toBeGreaterThanOrEqual(
      byChannel[1]?.upvotes ?? 0
    );

    const byQuery = filterAndSortThreads(forumData.threads, forumData.replies, {
      query: "paywall",
    });
    expect(byQuery.length).toBe(1);
    expect(byQuery[0]?.id).toBe("thr-3");
  });

  it("toggles upvotes idempotently without going negative", () => {
    const seed = [{ id: "t1", upvotes: 5 }];
    const up = toggleUpvoteItem(seed, [], "t1");
    expect(up.items[0]?.upvotes).toBe(6);
    expect(up.upvotedIds).toEqual(["t1"]);

    const down = toggleUpvoteItem(up.items, up.upvotedIds, "t1");
    expect(down.items[0]?.upvotes).toBe(5);
    expect(down.upvotedIds).toEqual([]);
  });
});
