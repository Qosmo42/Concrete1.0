import { describe, expect, it } from "vitest";
import {
  calendarLine,
  includeCalendarEvent,
  formatDraft,
  parseTechnology,
  verifiedMailboxOwner,
  spokenText,
  technologyLines,
} from "@/lib/content-sources";
import { acceptsForwarding, forwardingSecret, telegramUpdate } from "@/lib/telegram.server";
describe("Personal content rules", () => {
  it.each(["FitXR", "Travel", "Block"])("excludes appointments titled %s", (summary) => {
    expect(includeCalendarEvent({ summary })).toBe(false);
    expect(includeCalendarEvent({ summary: ` ${summary.toUpperCase()} ` })).toBe(false);
  });
  it("excludes all-day events", () => {
    expect(includeCalendarEvent({ summary: "Conference", start: { date: "2026-12-07" } })).toBe(false);
  });
  it("keeps other timed appointments", () => {
    expect(includeCalendarEvent({ summary: "Client planning" })).toBe(true);
    expect(includeCalendarEvent({ summary: "Travel planning meeting" })).toBe(true);
  });
  it("rejects an unconfirmed mailbox owner", () =>
    expect(verifiedMailboxOwner("owner@example.com", undefined, "owner@example.com")).toBe(false));
  it("rejects another mailbox", () =>
    expect(verifiedMailboxOwner("other@example.com", "2026-01-01", "owner@example.com")).toBe(
      false,
    ));
  it("accepts only the confirmed connected mailbox", () =>
    expect(verifiedMailboxOwner("Owner@example.com", "2026-01-01", "owner@example.com")).toBe(
      true,
    ));
  it("keeps Gmail content personal", () =>
    expect(formatDraft("gmail", ["A subject"]).privacy).toBe("personal"));
  it("keeps calendar content personal", () =>
    expect(formatDraft("calendar", ["An event"]).privacy).toBe("personal"));
  it("uses exclusive all-day end dates", () =>
    expect(
      calendarLine({ summary: "Trip", start: { date: "2026-10-21" }, end: { date: "2026-10-24" } }),
    ).toBe("Trip. All day, October 21 through October 23."));
  it("keeps publication and retrieval timestamps out of spoken briefings", () => {
    const lines = technologyLines([{ title: "A new discovery", date: "Sun, 06 Dec 2026 17:29:12 +0000" } as { title: string }]);
    const script = formatDraft("technology", lines).script;
    expect(script).toContain("First up: A new discovery.");
    expect(script).not.toMatch(/Published|Retrieved|17:29|\+0000|2026/);
  });
  it("summarizes several stories from the feed's own descriptions", () => {
    const lines = technologyLines([
      { title: "Chip maker ships new GPU", summary: "<p>The card is twice as fast. It costs $999. Extra detail that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going that keeps going forever.</p>" },
      { title: "Rocket lands", summary: "" },
    ]);
    expect(lines[1]).toBe("First up: Chip maker ships new GPU. The card is twice as fast. It costs $999.");
    expect(lines[2]).toBe("And finally: Rocket lands.");
  });
  it("decodes feed entities and excludes URLs from spoken text", () => {
    expect(spokenText("Steam&#039;s &amp; &#x2019; <b>news</b> https://example.com/long-path")).toBe("Steam's & ’ news");
  });
  it("speaks useful appointment dates and times, not machine dates", () => {
    const line = calendarLine({ summary: "Planning", start: { dateTime: "2026-12-07T14:30:00Z" } });
    expect(line).toContain("December 7");
    expect(line).toContain("9:30 AM");
    expect(line).not.toContain("2026-12-07");
  });
  it("includes named meeting guests but excludes the owner, rooms and declined guests", () => {
    const line = calendarLine({ summary: "Planning", attendees: [{ displayName: "Mickey", self: true }, { displayName: "Ada Lovelace" }, { displayName: "Room 1", resource: true }, { displayName: "Grace Hopper", responseStatus: "declined" }, {}] });
    expect(line).toContain("Invited: Ada Lovelace.");
    expect(line).not.toMatch(/Mickey|Room 1|Grace Hopper|undefined/);
  });
  it("rejects feeds with entity declarations", () =>
    expect(() => parseTechnology("<!DOCTYPE rss>")).toThrow());
  it("rejects nonpublisher news links", () =>
    expect(
      parseTechnology(
        "<rss><channel><item><title>Private</title><link>https://example.com/</link></item></channel></rss>",
      ),
    ).toEqual([]));
  it("rejects unsigned Telegram forwarding", () =>
    expect(acceptsForwarding("", "test-key")).toBe(false));
  it("accepts only the shared forwarding secret", () =>
    expect(acceptsForwarding(forwardingSecret("test-key"), "test-key")).toBe(true));
  it("rejects oversized Telegram content", () =>
    expect(
      telegramUpdate.safeParse({
        update_id: 1,
        message: { text: "a".repeat(4097), chat: { id: 1, type: "private" } },
      }).success,
    ).toBe(false));
});
