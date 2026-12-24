import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
export const sourceNames = {
  gmail: "Gmail",
  calendar: "Google Calendar",
  weather: "Marietta weather",
  technology: "Technology news",
} as const;
export type ContentSource = keyof typeof sourceNames;
export type SourceDraft = {
  title: string;
  script: string;
  stationId: string;
  privacy: "general" | "personal";
  links: string[];
};
export function spokenText(value: string) {
  const entities: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—" };
  return value.replace(/<[^>]*>/g, " ").replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (!entity.startsWith("#")) return entities[entity.toLowerCase()] ?? match;
    const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  }).replace(/<[^>]*>/g, " ").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
}
// Summaries come only from the feed's own description, trimmed at a sentence boundary.
export function newsSummary(description: string | undefined, maxLength = 240) {
  const text = spokenText(description ?? "").replace(/\s*Read full article.*$/i, "").trim();
  if (!text) return "";
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  let out = "";
  for (const sentence of sentences) {
    if ((out + sentence).length > maxLength) break;
    out += sentence;
  }
  return out.trim();
}
export function technologyLines(items: { title: string; summary?: string; source?: string }[]) {
  const leads = ["First up", "Next", "Also worth knowing", "And finally"];
  return [
    "A few tech stories this morning.",
    ...items.map((item, index) => {
      const lead = index === items.length - 1 && index > 0 ? "And finally" : leads[Math.min(index, leads.length - 2)] ?? "Also";
      const summary = newsSummary(item.summary);
      return `${lead}${item.source ? `, from ${item.source}` : ""}: ${spokenText(item.title).replace(/[.!?]+$/, "")}.${summary ? ` ${summary}` : ""}`;
    }),
  ];
}
function spokenDate(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
}
export function verifiedMailboxOwner(
  email: string | undefined,
  confirmed: string | undefined,
  mailbox: string,
) {
  return !!confirmed && !!email && email.toLowerCase() === mailbox.toLowerCase();
}
export function includeCalendarEvent(event: {
  summary?: string | undefined;
  start?: { date?: string | undefined } | undefined;
}) {
  return !event.start?.date && !["fitxr", "travel", "block"].includes((event.summary ?? "").trim().toLowerCase());
}
export function calendarLine(event: {
  summary?: string | undefined;
  start?: { date?: string | undefined; dateTime?: string | undefined } | undefined;
  end?: { date?: string | undefined } | undefined;
  attendees?: { displayName?: string | undefined; self?: boolean | undefined; resource?: boolean | undefined; responseStatus?: string | undefined }[] | undefined;
}) {
  const names = (event.attendees ?? []).filter(a => !a.self && !a.resource && a.responseStatus !== "declined" && a.displayName?.trim()).map(a => spokenText(a.displayName ?? ""));
  const people = names.length ? ` Invited: ${[...new Set(names)].slice(0, 8).join(", ")}.` : "";
  if (event.start?.date) {
    const end = event.end?.date;
    const last = end
      ? new Date(Date.parse(`${end}T12:00:00Z`) - 86400000).toISOString().slice(0, 10)
      : event.start.date;
    return `${spokenText(event.summary ?? "Untitled event")}. All day, ${spokenDate(event.start.date)}${last !== event.start.date ? ` through ${spokenDate(last)}` : ""}.${people}`;
  }
  const time = event.start?.dateTime;
  return `${spokenText(event.summary ?? "Untitled event")}. ${time ? new Date(time).toLocaleString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Time not provided"}.${people}`;
}
export const newsFeeds = [
  { name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", hosts: ["arstechnica.com", "www.arstechnica.com"] },
  { name: "TechCrunch", url: "https://techcrunch.com/feed/", hosts: ["techcrunch.com"] },
  { name: "Engadget", url: "https://www.engadget.com/rss.xml", hosts: ["www.engadget.com", "engadget.com"] },
] as const;
export function parseTechnology(xml: string, hosts: readonly string[] = newsFeeds[0].hosts, sourceName = "Ars Technica") {
  if (xml.length > 1000000 || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error("Unsupported technology feed.");
  const raw = new XMLParser({ parseTagValue: false, isArray: (n) => n === "item" }).parse(xml);
  const data = z
    .object({ rss: z.object({ channel: z.object({ item: z.array(z.unknown()) }) }) })
    .parse(raw);
  return data.rss.channel.item
    .slice(0, 20)
    .flatMap((value) => {
      const item = z
        .object({ title: z.string(), link: z.string(), pubDate: z.string().optional(), description: z.string().optional() })
        .safeParse(value);
      if (!item.success) return [];
      try {
        const url = new URL(item.data.link);
        if (
          url.protocol !== "https:" ||
          !hosts.includes(url.hostname)
        )
          return [];
        return [
          {
            title: spokenText(item.data.title).slice(0, 220),
            url: url.toString(),
            date: item.data.pubDate ?? "",
            summary: (item.data.description ?? "").slice(0, 4000),
            source: sourceName,
          },
        ];
      } catch {
        return [];
      }
    })
    .slice(0, 5);
}
export function formatDraft(
  source: ContentSource,
  lines: string[],
  links: string[] = [],
): SourceDraft {
  const personal = source === "gmail" || source === "calendar";
  const intros: Record<ContentSource, string> = {
    gmail: "Let’s check your inbox.",
    calendar: "Here’s what’s on your calendar for the next twenty-four hours.",
    weather: "Here’s your forecast for Marietta, Georgia.",
    technology: "Let’s catch up on technology.",
  };
  return {
    title: `${sourceNames[source]} briefing`,
    script:
      `${intros[source]}\n\n${lines.map(spokenText).join("\n\n")}`.slice(
        0,
        1800,
      ),
    stationId: source === "technology" ? "technology" : "morning",
    privacy: personal ? "personal" : "general",
    links,
  };
}
