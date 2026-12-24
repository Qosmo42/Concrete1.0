import { describe, it, expect } from "vitest";
import { parsePlanetMoney, podcastDuration } from "@/lib/podcasts";
const item = (guid = "first", url = "https://npr.simplecastaudio.com/test.mp3") =>
  `<item><title>Economic curiosity</title><guid>${guid}</guid><description><![CDATA[<p>A useful idea.</p>]]></description><link>https://www.npr.org/story</link><itunes:duration>20:18</itunes:duration><enclosure url="${url}" type="audio/mpeg"/></item>`;
const feed = (items: string) =>
  `<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>Planet Money</title>${items}</channel></rss>`;
describe("Podcast feed ingestion", () => {
  it("reads publisher metadata and accurate durations", () => {
    const e = parsePlanetMoney(feed(item()))[0];
    expect(e).toMatchObject({
      guid: "first",
      title: "Economic curiosity",
      duration: 1218,
      description: "A useful idea.",
      sourceUrl: "https://www.npr.org/story",
    });
  });
  it("keeps a bounded set of three recent episodes", () => {
    expect(
      parsePlanetMoney(feed([1, 2, 3, 4, 5].map((n) => item(String(n))).join(""))).length,
    ).toBe(3);
  });
  it("rejects enclosures pointing to unexpected hosts", () => {
    expect(parsePlanetMoney(feed(item("bad", "http://127.0.0.1/private")))).toEqual([]);
  });
  it("rejects XML entities and document types", () => {
    expect(() => parsePlanetMoney("<!DOCTYPE rss>" + feed(item()))).toThrow();
  });
  it("accepts numeric and colon-separated durations", () => {
    expect(podcastDuration("1:02:03")).toBe(3723);
    expect(podcastDuration("1218")).toBe(1218);
    expect(podcastDuration("invalid")).toBe(0);
  });
});
