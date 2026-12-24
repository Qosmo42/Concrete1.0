// @vitest-environment node
import { expect, it } from "vitest";
import { readPublicPodcast } from "@/lib/podcast-player.server";
it("reads the actual public Planet Money feed through the fixed reader", async () => {
  const feed = await readPublicPodcast("https://feeds.npr.org/510289/podcast.xml");
  expect(feed.title).toBe("Planet Money"); expect(feed.episodes).toHaveLength(10); expect(feed.episodes.every(e => e.audio.startsWith("https://"))).toBe(true);
}, 45000);