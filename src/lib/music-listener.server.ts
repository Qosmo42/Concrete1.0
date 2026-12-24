import { z } from "zod";
import { authenticateListener, boundedListenerBody } from "./listener.server";
import { MusicError, musicConnection, resolveCandidate } from "./music-spotify.server";
import {
  readMusic,
  readMusicPreferences,
  generateMusic,
  controlMusic,
  musicPlayback,
  syncMusic,
  searchMusicDiscoveries,
} from "./music.server";
import { generateInput, feedbackInput, musicConfigSchema, commandInput } from "./music";
const headers = { "Cache-Control": "private, no-store" };
async function body(request: Request) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    throw new MusicError(415, "content_type", "Send application/json.");
  try {
    return JSON.parse(
      new TextDecoder().decode(await boundedListenerBody(request, 40000)),
    ) as unknown;
  } catch (e) {
    if (e instanceof SyntaxError) throw new MusicError(400, "invalid_json", "Invalid JSON.");
    throw e;
  }
}
// Routes with no required fields may arrive without a body.
async function optionalBody(request: Request) {
  if (request.headers.get("Content-Type")?.startsWith("application/json")) return body(request);
  if (!request.body) return {};
  if ((await boundedListenerBody(request, 40000)).byteLength) throw new MusicError(415, "content_type", "Send application/json.");
  return {};
}
const bodyless = ["initialize", "radio/refresh", "discovery/id/dismiss", "mix"];
export async function handleMusicListener(request: Request, action: string, id?: string) {
  try {
    const { db, device } = await authenticateListener(request);
    const owner = device.user_id;
    const url = new URL(request.url);
    let result: unknown;
    const managed = await (await import("./music-manage-listener.server")).manageMusic({
      db, owner, method: request.method, action, id, url,
      body: () => (bodyless.includes(action) ? optionalBody(request) : body(request)),
    });
    if (managed.handled) result = managed.data;
    else if (action.includes("/")) throw new MusicError(404, "not_found", "Unknown music endpoint.");
    else if (request.method === "GET") {
      if (action === "status") result = await musicConnection(owner);
      else if (action === "preferences") result = await readMusicPreferences(db, owner);
      else if (action === "playback" || action === "destinations")
        result = await musicPlayback(owner);
      else if (action === "discovery") {
        const q = z.string().trim().min(2).max(200).parse(url.searchParams.get("q"));
        result = await searchMusicDiscoveries(db, owner, q);
      } else if (["stations", "favorites", "exclusions", "mixes"].includes(action)) {
        const page = Math.max(1, Math.min(10000, Number(url.searchParams.get("page")) || 1));
        const id = url.searchParams.get("mix_id");
        const data = await readMusic(db, owner, {
          q: "",
          page,
          filter:
            action === "favorites" ? "favorites" : action === "exclusions" ? "excluded" : "all",
          ...(id ? { mix: z.string().uuid().parse(id) } : {}),
        });
        result =
          action === "stations"
            ? { stations: data.stations }
            : action === "mixes"
              ? { mixes: data.mixes, mix: data.mix }
              : { candidates: data.candidates, total: data.count, page };
      } else throw new MusicError(404, "not_found", "Unknown music endpoint.");
    } else if (request.method === "POST") {
      const input = await body(request);
      if (action === "generate")
        result = await generateMusic(db, owner, generateInput.parse(input));
      else if (action === "playback")
        result = await controlMusic(db, owner, commandInput.parse(input));
      else if (["radio", "play", "next", "previous"].includes(action))
        result = await controlMusic(db, owner, commandInput.parse({ ...z.record(z.string(), z.unknown()).parse(input), command: action }));
      else if (action === "sync")
        result = await syncMusic(
          db,
          owner,
          z
            .object({ mix_id: z.string().uuid(), separate: z.boolean().default(false) })
            .parse(input),
        );
      else if (action === "feedback" || action === "snooze") {
        const d = feedbackInput.parse(
          action === "snooze"
            ? { ...z.record(z.string(), z.unknown()).parse(input), action: "snooze" }
            : input,
        );
        result = await (await import("./music-live.server")).applyLiveFeedback(db, owner, d);
      } else if (action === "preferences") {
        const config = musicConfigSchema.parse(input);
        const r = await db
          .from("music_preferences")
          .upsert({ user_id: owner, config, updated_at: new Date().toISOString() });
        if (r.error) throw new MusicError(503, "save_failed", "Preferences could not be saved.");
        result = { saved: true };
      } else if (action === "resolve") {
        const d = z.object({ id: z.string().uuid() }).parse(input);
        result = await resolveCandidate(db, owner, d.id);
      } else throw new MusicError(404, "not_found", "Unknown music endpoint.");
    } else throw new MusicError(405, "method_not_allowed", "That method is not available here.");
    return Response.json({ ok: true, data: result }, { headers });
  } catch (e) {
    const known = e instanceof MusicError;
    // 401 always means "this phone is no longer linked"; a Spotify sign-in problem is a 409 the owner fixes on the web.
    const status = known
      ? e.status === 401 ? 409 : e.status
      : e instanceof z.ZodError
        ? 400
        : ((e as { status?: number })?.status ?? 503);
    return Response.json(
      {
        ok: false,
        error: {
          code: known
            ? e.code
            : status === 401
              ? "unauthorized"
              : status === 400
                ? "invalid_input"
                : "music_unavailable",
          message: known
            ? e.message
            : status === 401
              ? "Unauthorized"
              : status === 400
                ? "Check the music request."
                : "Music is temporarily unavailable.",
        },
      },
      { status, headers },
    );
  }
}
