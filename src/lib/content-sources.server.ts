import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { fetchSourceResponse } from "./source-fetch.server";
import {
  calendarLine,
  includeCalendarEvent,
  formatDraft,
  parseTechnology,
  newsFeeds,
  spokenText,
  technologyLines,
  verifiedMailboxOwner,
  type ContentSource,
} from "./content-sources";
const CALENDAR_IDS = ["primary", "mickey@greenmellenmedia.com"];
export async function boundedText(response: Response, limit = 1000000) {
  if (!response.ok) {
    const body = (await response.text()).slice(0, 2000);
    console.error("Content source failure", response.status, body);
    throw new Error(`Source request failed [${response.status}]: ${body}`);
  }
  if (!response.body) throw new Error("Source returned an empty response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Source response exceeded the safe limit.");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
export async function connectorJson(service: string, keyName: string, path: string, body?: object) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env[keyName];
  if (!apiKey || !connectionKey) throw new Error(`${service} connection is not configured.`);
  const response = await fetchSourceResponse(`https://connector-gateway.lovable.dev/${service}/${path}`, {
    method: body ? "POST" : "GET",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Connection-Api-Key": connectionKey,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result: unknown = JSON.parse(await boundedText(response));
  if (typeof result === "object" && result && "ok" in result && result.ok === false) {
    console.error("Provider failure", result);
    throw new Error(`Provider rejected request: ${JSON.stringify(result)}`);
  }
  return result;
}
export async function requireSourceOwner(db: SupabaseClient<Database>, userId: string) {
  const role = await db
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "source_owner")
    .maybeSingle();
  if (role.error) throw role.error;
  if (role.data) return;
  // Only the confirmed owner of the linked mailbox may bind the singleton source role.
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) throw new Error("Sign in to access personal sources.");
  const mailbox = z
    .object({ emailAddress: z.string().email() })
    .parse(await connectorJson("google_mail", "GOOGLE_MAIL_API_KEY", "gmail/v1/users/me/profile"));
  if (!verifiedMailboxOwner(user.email, user.email_confirmed_at, mailbox.emailAddress))
    throw new Error(
      "Personal sources are restricted to the verified owner of the connected Gmail account.",
    );
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const saved = await supabaseAdmin
    .from("user_roles")
    .insert({ user_id: userId, role: "source_owner" });
  if (saved.error) {
    const existing = await db
      .from("user_roles")
      .select("id")
      .eq("user_id", userId)
      .eq("role", "source_owner")
      .maybeSingle();
    if (!existing.data)
      throw new Error("Personal sources are already bound to a different account.");
  }
}
export async function fetchSource(source: ContentSource, options: { headlineLimit?: number; meetingContext?: boolean } = {}) {
  if (source === "gmail") {
    const list = z
      .object({ messages: z.array(z.object({ id: z.string() })).optional() })
      .parse(
        await connectorJson(
          "google_mail",
          "GOOGLE_MAIL_API_KEY",
          "gmail/v1/users/me/messages?maxResults=8&q=in%3Ainbox",
        ),
      );
    if (!list.messages?.length) return formatDraft(source, ["No inbox messages were returned."]);
    // Gmail metadata reads use one multipart batch, not one request per message.
    const boundary = "mickeyradio_metadata";
    const body =
      list.messages
        .map(
          (m) =>
            `--${boundary}\r\nContent-Type: application/http\r\n\r\nGET /gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=id,payload/headers HTTP/1.1\r\n\r\n`,
        )
        .join("") + `--${boundary}--\r\n`;
    const response = await fetchSourceResponse(
      "https://connector-gateway.lovable.dev/google_mail/batch/gmail/v1",
      {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`,
          "X-Connection-Api-Key": process.env["GOOGLE_MAIL_API_KEY"]!,
          "Content-Type": `multipart/mixed; boundary=${boundary}`,
        },
        body,
      },
    );
    const contentType = response.headers.get("content-type") ?? "";
    const match = /boundary="?([^";\s]+)/i.exec(contentType);
    const text = await boundedText(response);
    if (!contentType.toLowerCase().includes("multipart/mixed") || !match?.[1])
      throw new Error("Gmail returned an invalid batch response.");
    const lines: string[] = [];
    for (const part of text.split(`--${match[1]}`)) {
      if (!part.includes("HTTP/")) continue;
      const status = /HTTP\/\d(?:\.\d)? (\d+)/.exec(part);
      const http = part.indexOf("HTTP/");
      const split = part.indexOf("\r\n\r\n", http);
      if (!status?.[1] || Number(status[1]) >= 300 || split < 0) {
        console.error("Gmail batch part failed", part.slice(0, 2000));
        throw new Error("Gmail could not retrieve every requested message.");
      }
      const message = z
        .object({
          payload: z.object({
            headers: z.array(z.object({ name: z.string(), value: z.string() })),
          }),
        })
        .parse(JSON.parse(part.slice(split + 4).trim()));
      const header = (name: string) =>
        message.payload.headers.find((h) => h.name.toLowerCase() === name)?.value ?? "Not provided";
      const from = spokenText(header("from").replace(/<[^>]+>/g, "")).replace(/\b[^\s]+@[^\s]+\b/g, "").trim();
      lines.push(`A message from ${from || "a sender whose name was not provided"}, about ${spokenText(header("subject"))}.`);
    }
    return formatDraft(
      source,
      ["These are subject lines only; I haven’t read the messages themselves.", ...lines],
      ["https://mail.google.com/"],
    );
  }
  if (source === "calendar") {
    const now = new Date();
    const end = new Date(now.getTime() + 86400000);
    const params = new URLSearchParams({
      timeMin: now.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "12",
      fields: "items(iCalUID,summary,start,end,htmlLink,attendees(displayName,self,resource,responseStatus))",
    });
    const data = z
      .object({
        items: z
          .array(
            z.object({
              iCalUID: z.string().optional(),
              summary: z.string().optional(),
              start: z
                .object({ date: z.string().optional(), dateTime: z.string().optional() })
                .optional(),
              end: z.object({ date: z.string().optional() }).optional(),
              htmlLink: z.string().optional(),
              attendees: z.array(z.object({ displayName: z.string().optional(), self: z.boolean().optional(), resource: z.boolean().optional(), responseStatus: z.string().optional() })).max(200).optional(),
            }),
          )
          .optional(),
      })
      ;
    // Appointments live on both the personal and work calendars; merge, dedupe recurring copies, then sort.
    const reads = await Promise.all(CALENDAR_IDS.map(async id => data.parse(
      await connectorJson("google_calendar", "GOOGLE_CALENDAR_API_KEY", `calendar/v3/calendars/${encodeURIComponent(id)}/events?${params}`),
    ).items ?? []));
    const seen = new Set<string>();
    const events = reads.flat().filter(includeCalendarEvent).filter(e => {
      const key = e.iCalUID ? `${e.iCalUID}|${e.start?.dateTime ?? ""}` : `${e.summary}|${e.start?.dateTime}`;
      if (seen.has(key)) return false; seen.add(key); return true;
    }).sort((a, b) => Date.parse(a.start?.dateTime ?? "") - Date.parse(b.start?.dateTime ?? "")).slice(0, 12);
    const draft = formatDraft(
      source,
      events.length
        ? events.map(calendarLine)
        : ["No included appointments for the next 24 hours."],
      events.flatMap((e) => (e.htmlLink?.startsWith("https://") ? [e.htmlLink] : [])),
    );
    if (options.meetingContext) {
      const names = events.flatMap(e => (e.attendees ?? []).filter(a => !a.self && !a.resource && a.responseStatus !== "declined").flatMap(a => a.displayName ? [a.displayName] : []));
      const { prepareMeetingContext } = await import("./meeting-context.server");
      const context = await prepareMeetingContext(names);
      if (context) draft.script = `${draft.script}\n\n${context}`.slice(0, 8000);
    }
    return draft;
  }
  if (source === "weather") {
    const headers = {
      Accept: "application/geo+json",
      "User-Agent": "MickeyRadio (https://mickeyradio.com)",
    };
    const point = z
      .object({ properties: z.object({ forecast: z.string().url() }) })
      .parse(
        JSON.parse(
          await boundedText(
            await fetchSourceResponse("https://api.weather.gov/points/33.9526,-84.5499", {
              headers,
              signal: AbortSignal.timeout(15000),
            }),
          ),
        ),
      );
    const forecast = new URL(point.properties.forecast);
    if (
      forecast.protocol !== "https:" ||
      forecast.hostname !== "api.weather.gov" ||
      !/^\/gridpoints\/[A-Z]{3}\/\d+,\d+\/forecast$/.test(forecast.pathname)
    )
      throw new Error("Unexpected weather forecast host.");
    const data = z
      .object({
        properties: z.object({
          periods: z.array(
            z.object({
              name: z.string(),
              temperature: z.number(),
              temperatureUnit: z.string(),
              shortForecast: z.string(),
              windSpeed: z.string(),
            }),
          ),
        }),
      })
      .parse(
        JSON.parse(
          await boundedText(
            await fetchSourceResponse(forecast, {
              headers,
              signal: AbortSignal.timeout(15000),
            }),
          ),
        ),
      );
    return formatDraft(
      source,
      data.properties.periods
        .slice(0, 3)
        .map(
          (p) =>
            `${p.name}, expect ${p.shortForecast.toLowerCase()}, with a temperature of ${p.temperature} degrees ${p.temperatureUnit === "F" ? "Fahrenheit" : p.temperatureUnit === "C" ? "Celsius" : p.temperatureUnit}. Winds ${p.windSpeed.replace(/mph/g, "miles per hour")}.`,
        ),
      ["https://www.weather.gov/ffc/"],
    );
  }
  const items = await fetchTechnologyStories(Math.max(1, Math.min(6, options.headlineLimit ?? 5)));
  return formatDraft(source, technologyLines(items), items.map((i) => i.url));
}

// Read only the fixed publisher feeds, never article URLs supplied by a caller.
export async function fetchTechnologyStories(limit = 8) {
  // Fixed feed hosts only; one failing feed never blocks the others.
  const feeds = await Promise.all(newsFeeds.map(async (feed) => {
    try {
      const xml = await boundedText(await fetchSourceResponse(feed.url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Mozilla/5.0 (compatible; MickeyRadio/1.0)" } }));
      return parseTechnology(xml, feed.hosts, feed.name);
    } catch {
      console.error("News feed unavailable", { feed: feed.name });
      return [];
    }
  }));
  const boundedLimit = Math.max(1, Math.min(12, limit));
  const items: ReturnType<typeof parseTechnology> = [];
  const seen = new Set<string>();
  // Round-robin so the show spans outlets instead of one site's top stories.
  for (let i = 0; items.length < boundedLimit && feeds.some((f) => f[i]); i++)
    for (const feed of feeds) {
      const item = feed[i];
      if (item && !seen.has(item.url) && items.length < boundedLimit) {
        seen.add(item.url);
        items.push(item);
      }
    }
  if (!items.length) throw new Error("No technology headlines returned.");
  return items;
}
