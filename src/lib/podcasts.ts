import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
const enclosure = z.object({ "@_url": z.string(), "@_type": z.string().optional() });
const itemSchema = z.object({
  title: z.string(),
  guid: z.union([z.string(), z.object({ "#text": z.string() })]),
  description: z.string().optional(),
  link: z.string().optional(),
  enclosure,
  "itunes:duration": z.union([z.string(), z.number()]).optional(),
});
export function podcastDuration(value: string | number | undefined) {
  if (typeof value === "number") return value;
  if (!value) return 0;
  const values = value.trim().split(":").map(Number);
  if (values.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  return values.reduce((n, x) => n * 60 + x, 0);
}
function publisherAudio(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      [
        "tracking.swap.fm",
        "play.podtrac.com",
        "npr.simplecastaudio.com",
        "traffic.megaphone.fm",
        "prfx.byspotify.com",
      ].includes(url.hostname)
    );
  } catch {
    return false;
  }
}
export function parsePlanetMoney(xml: string) {
  if (xml.length > 3000000 || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error("Unsupported podcast feed.");
  const raw: unknown = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    isArray: (name) => name === "item",
  }).parse(xml);
  const channel = z
    .object({
      rss: z.object({ channel: z.object({ title: z.string(), item: z.array(z.unknown()) }) }),
    })
    .parse(raw).rss.channel;
  if (channel.title !== "Planet Money") throw new Error("Unexpected podcast publisher.");
  return channel.item
    .slice(0, 12)
    .flatMap((value) => {
      const result = itemSchema.safeParse(value);
      if (!result.success) return [];
      const item = result.data;
      const duration = podcastDuration(item["itunes:duration"]);
      if (!publisherAudio(item.enclosure["@_url"]) || duration <= 0) return [];
      const guid = typeof item.guid === "string" ? item.guid : item.guid["#text"];
      let source: string | null = null;
      if (item.link) {
        try {
          const url = new URL(item.link);
          if (url.protocol === "https:" && ["www.npr.org", "npr.org"].includes(url.hostname))
            source = url.toString();
        } catch {}
      }
      return [
        {
          guid,
          title: item.title,
          description: (item.description ?? "")
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 500),
          audioUrl: item.enclosure["@_url"],
          duration,
          sourceUrl: source,
        },
      ];
    })
    .slice(0, 3);
}
