import { describe, expect, it } from "vitest";
import { curatedQueue, parsePodcastResponse, podcastSourceGuid, publicPodcastUrl, reorderQueue } from "@/lib/podcast-player";
const item = (n: number) => ({ title: `Episode ${n}`, guid: `guid-${n}`, pubDate: `2026-12-${String(n).padStart(2, "0")} 12:00:00`, description: "<p>A useful idea &amp; context.</p>", enclosure: { link: `https://audio.example.com/${n}.mp3`, type: "audio/mpeg", duration: "20:18" } });
describe("Manual podcast subscriptions", () => {
  it("starts a feed with its latest ten playable episodes", () => {
    const feed = parsePodcastResponse({ status: "ok", feed: { title: "A podcast" }, items: Array.from({ length: 14 }, (_, n) => item(n + 1)) });
    expect(feed.episodes).toHaveLength(10); expect(feed.episodes[0]?.guid).toBe("guid-14"); expect(feed.episodes[9]?.guid).toBe("guid-5");
    expect(feed.episodes[0]).toMatchObject({ duration: 1218, description: "A useful idea & context." });
  });
  it("allows unknown duration without inventing it", () => {
    const e = item(1); delete (e.enclosure as { duration?: string }).duration;
    expect(parsePodcastResponse({ status: "ok", feed: { title: "A podcast" }, items: [e] }).episodes[0]?.duration).toBe(0);
  });
  it("refuses private network URLs, non-HTTPS and embedded credentials", () => {
    for (const url of ["https://127.0.0.1/feed", "https://[::1]/feed", "https://localhost/feed", "https://service.internal/feed", "http://example.com/feed", "https://user:password@example.com/feed", "https://example.com:8080/feed"]) expect(() => publicPodcastUrl(url)).toThrow();
    expect(publicPodcastUrl("https://feeds.example.com/rss#fragment")).toBe("https://feeds.example.com/rss");
  });
  it("does not turn non-audio or unsafe enclosures into playable episodes", () => {
    const bad = { ...item(1), enclosure: { link: "javascript:alert(1)", type: "audio/mpeg" } };
    const video = { ...item(2), enclosure: { link: "https://example.com/video.mp4", type: "video/mp4" } };
    expect(parsePodcastResponse({ status: "ok", feed: { title: "A podcast" }, items: [bad, video] }).episodes).toEqual([]);
  });
  it("keeps feed/GUID identity stable after unsubscribe and distinguishes two feeds with matching GUIDs", () => {
    expect(podcastSourceGuid("https://example.com/feed", "one")).toBe(podcastSourceGuid("https://example.com/feed#ignored", "one"));
    expect(podcastSourceGuid("https://example.com/feed", "one")).not.toBe(podcastSourceGuid("https://other.example.com/feed", "one"));
  });
});
describe("Manual episode curation and queue ordering", () => {
  const episodes = [{ id: "one" }, { id: "two" }, { id: "three" }];
  it("queues a chosen episode exactly once", () => { expect(curatedQueue([episodes[0]!], episodes[1]!, "queued")).toEqual(episodes.slice(0, 2)); expect(curatedQueue(episodes, episodes[0]!, "queued")).toEqual(episodes); });
  it("archiving removes an episode from the queue while retaining others", () => { expect(curatedQueue(episodes, episodes[1]!, "archived")).toEqual([episodes[0], episodes[2]]); });
  it("dragging later and earlier preserves every episode exactly once", () => {
    expect(reorderQueue(episodes, "one", "three").map(e => e.id)).toEqual(["two", "three", "one"]);
    expect(reorderQueue(episodes, "three", "one").map(e => e.id)).toEqual(["three", "one", "two"]);
    expect(reorderQueue(episodes, "missing", "one")).toBe(episodes);
  });
});