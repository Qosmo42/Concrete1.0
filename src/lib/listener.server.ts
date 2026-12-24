import { randomBytes, createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { buildListenerStations, listenerStationCounts, listenerStationMetadata, listenerEpisodeQuery } from "./listener-stations";
import { absoluteHttps, listenerAudioStatus, listenerCaptureFields, listenerTextInput, listenerLinkInput, listenerProgressInput, listenerPreferencesInput, listenerSavedSpeeds, listenerClipInput, listenerQueueInput, listenerMakeAudioInput, listenerTokenPattern, validateListenerMp4 } from "./listener";
import { VOICE_NOTE_MAX_BYTES } from "./voice-notes";
import { queueCursor } from "./playback-handoff";
import { driveInput } from "./drive";
import { usesPodcastSpeed } from "./playback-speed";
import { listenerDifficulty, listenerRating } from "./listener-home";
import type { Database } from "@/integrations/supabase/types";
const headers = { "Cache-Control": "private, no-store" };
export const listenerHeaders = headers;
export const listenerHash = (value: string) => createHash("sha256").update(value).digest("hex");
export const mintListenerToken = () => `rml_${randomBytes(32).toString("hex")}`;
export const mintListenerCode = () => randomBytes(32).toString("base64url");
export class ListenerError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function boundedListenerBody(request: Request, max: number) {
  if (!request.body) throw new ListenerError(400, "Missing body.");
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > max) { await reader.cancel(); throw new ListenerError(413, "Request too large."); } chunks.push(value); }
  const bytes = new Uint8Array(size); let p = 0; for (const chunk of chunks) { bytes.set(chunk, p); p += chunk.byteLength; } return bytes;
}
export async function jsonBody(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new ListenerError(415, "Send application/json.");
  return JSON.parse(new TextDecoder().decode(await boundedListenerBody(request, 40000))) as unknown;
}
export async function authenticateListener(request: Request) {
  const token = listenerTokenPattern.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token) throw new ListenerError(401, "Unauthorized");
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const result = await db.rpc("listener_authenticate", { p_hash: listenerHash(token) });
  if (result.error) throw new ListenerError(503, "Authentication temporarily unavailable.");
  if (!result.data) throw new ListenerError(401, "Unauthorized");
  const device = z.object({ id: z.string().uuid(), user_id: z.string().uuid(), name: z.string() }).parse(result.data);
  return { db, device };
}
function savedPlaybackSpeed(value: unknown) {
  const result = listenerSavedSpeeds.safeParse(value);
  if (!result.success) throw new ListenerError(503, "Preferences unavailable.");
  return result.data;
}
// Finished items leave the queue, matching the web player; they stay findable as completed progress.
export async function removeFinishedFromQueue(db: Awaited<ReturnType<typeof authenticateListener>>["db"], userId: string, episodeId: string) {
  const state = await db.from("listening_states").select("queue_ids").eq("user_id", userId).maybeSingle();
  if (state.error) throw new ListenerError(503, "Progress saved; queue not updated.");
  const ids = state.data?.queue_ids ?? [];
  if (!ids.includes(episodeId)) return;
  const updated = await db.from("listening_states").update({ queue_ids: ids.filter(id => id !== episodeId) }).eq("user_id", userId);
  if (updated.error) throw new ListenerError(503, "Progress saved; queue not updated.");
}
export const listenerEpisodeColumns = "id,title,description,station_id,publisher,artwork_url,duration_seconds,created_at,audio_status,audio_url,audio_path,published_at,inbox_state";
type ListenerEpisodeRow = Pick<Database["public"]["Tables"]["episodes"]["Row"], "id" | "title" | "description" | "station_id" | "publisher" | "artwork_url" | "duration_seconds" | "created_at" | "audio_status" | "audio_url" | "audio_path" | "published_at" | "inbox_state">;
/** The one episode shape every listener endpoint returns: progress, bookmark and audio links signed in a single batch. */
export async function listenerEpisodeDtos(db: Awaited<ReturnType<typeof authenticateListener>>["db"], u: string, rows: ListenerEpisodeRow[]) {
  if (!rows.length) return [];
  const ids = rows.map(e => e.id);
  const progress = await db.from("playback_progress").select("episode_id,position_seconds,completed").eq("user_id", u).in("episode_id", ids);
  const saved = await db.from("saved_episodes").select("episode_id").eq("user_id", u).in("episode_id", ids);
  const feedback = await db.from("radio_content_feedback").select("episode_id,dimension,value").eq("user_id", u).in("episode_id", ids);
  if (progress.error || saved.error || feedback.error) throw new ListenerError(503, "Listening state unavailable.");
  // One storage request, mapped by path rather than response order.
  const paths = [...new Set(rows.flatMap(e => !absoluteHttps(e.audio_url) && e.audio_path ? [e.audio_path] : []))];
  if (paths.some(path => !path.startsWith(`${u}/`))) throw new ListenerError(503, "Audio unavailable.");
  const signedUrls = new Map<string, string>();
  if (paths.length) {
    const signed = await db.storage.from("radio-audio").createSignedUrls(paths, 21600);
    if (signed.error || !signed.data) throw new ListenerError(503, "Audio unavailable.");
    for (const entry of signed.data) {
      const audio = absoluteHttps(entry.signedUrl);
      if (entry.error || !entry.path || !audio || !paths.includes(entry.path)) throw new ListenerError(503, "Audio unavailable.");
      signedUrls.set(entry.path, audio);
    }
    if (paths.some(path => !signedUrls.has(path))) throw new ListenerError(503, "Audio unavailable.");
  }
  return rows.map(e => {
    let audio = absoluteHttps(e.audio_url);
    if (!audio && e.audio_path) audio = signedUrls.get(e.audio_path) ?? null;
    const p = progress.data.find(p => p.episode_id === e.id), station = listenerStationMetadata(e.station_id);
    const opinion = (dimension: string) => feedback.data.find(f => f.episode_id === e.id && f.dimension === dimension)?.value;
    return { id: e.id, title: e.title, description: e.description, station_id: e.station_id, station_name: station.name, station_artwork_url: station.artwork_url, publisher: e.publisher, playback_speed_kind: usesPodcastSpeed({ stationId: e.station_id, publisher: e.publisher }) ? "podcast" : "other", artwork_url: absoluteHttps(e.artwork_url), duration_seconds: e.duration_seconds, created_at: e.created_at, published_at: e.published_at ?? null, inbox_state: e.publisher ? e.inbox_state ?? null : null, audio_status: listenerAudioStatus(e.audio_status, !!audio), audio_url: audio, position_seconds: Number(p?.position_seconds ?? 0), completed: p?.completed ?? false, saved: saved.data.some(s => s.episode_id === e.id), rating: listenerRating(opinion("preference")), difficulty: listenerDifficulty(opinion("difficulty")) };
  });
}
export function listenerFailure(error: unknown, action: string) {
  const status = error instanceof ListenerError ? error.status : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 500;
  if (status >= 500) console.error("Listener request failed", { action, status });
  return Response.json({ ok: false, error: error instanceof ListenerError ? error.message : status === 400 ? "Invalid request." : "Request failed. Retry safely." }, { status, headers });
}
const uuidText = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const listenerUuids = (ids: string[]) => ids.filter(id => uuidText.test(id));
export type ListenerAction = "link" | "whoami" | "stations" | "episodes" | "queue" | "queue-save" | "drive" | "progress" | "preferences" | "clips" | "make-audio" | "voice-notes";
export async function handleListener(request: Request, action: ListenerAction, episodeId?: string) {
  try {
    if (action === "link") {
      const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
      // Cloudflare supplies this header. Ignore arbitrary forwarded-IP headers; local requests share a bucket.
      const ip = request.headers.get("cf-connecting-ip") ?? "local-or-unknown";
      const limited = await db.rpc("listener_link_limit", { p_ip_hash: listenerHash(ip) });
      if (limited.error) throw new ListenerError(503, "Linking temporarily unavailable.");
      if (!limited.data) throw new ListenerError(429, "Too many link attempts. Try again in ten minutes.");
      const data = listenerLinkInput.parse(await jsonBody(request)); const token = mintListenerToken();
      const linked = await db.rpc("listener_exchange_code", { p_hash: listenerHash(data.code), p_token_hash: listenerHash(token), p_name: data.device_name });
      if (linked.error) throw new ListenerError(503, "Linking temporarily unavailable.");
      if (!linked.data) throw new ListenerError(400, "Invalid, expired or used link code.");
      return Response.json({ ok: true, token, device_id: linked.data }, { headers });
    }
    const { db, device } = await authenticateListener(request); const u = device.user_id;
    if (action === "whoami") {
      const profile = await db.from("profiles").select("playback_speed,podcast_playback_speed").eq("id", u).maybeSingle();
      if (profile.error) throw new ListenerError(503, "Preferences unavailable.");
      return Response.json({ ok: true, device_id: device.id, device_name: device.name, ...savedPlaybackSpeed(profile.data) }, { headers });
    }
    if (action === "preferences") {
      const data = listenerPreferencesInput.parse(await jsonBody(request));
      const profile = await db.from("profiles").update({ ...(data.playback_speed !== undefined && { playback_speed: data.playback_speed }), ...(data.podcast_playback_speed !== undefined && { podcast_playback_speed: data.podcast_playback_speed }) }).eq("id", u).select("playback_speed,podcast_playback_speed").maybeSingle();
      if (profile.error) throw new ListenerError(503, "Preferences not saved.");
      return Response.json({ ok: true, ...savedPlaybackSpeed(profile.data) }, { headers });
    }
    if (action === "clips") {
      const data = listenerClipInput.parse(await jsonBody(request));
      const episode = await db.from("episodes").select("id").eq("id", data.episode_id).eq("user_id", u).eq("is_sample", false).maybeSingle();
      if (episode.error) throw new ListenerError(503, "Clip not saved.");
      if (!episode.data) throw new ListenerError(400, "Invalid clip.");
      // DO NOTHING on ID conflicts preserves both offline retries and other owners' clips.
      const saved = await db.from("listening_clips").upsert({ id: data.clip_id, user_id: u, episode_id: data.episode_id, position_seconds: data.position_seconds }, { onConflict: "id", ignoreDuplicates: true });
      if (saved.error) throw new ListenerError(saved.error.code === "23503" || saved.error.code === "23514" ? 400 : 503, "Clip not saved.");
      const clip = await db.from("listening_clips").select("id,user_id,position_seconds").eq("id", data.clip_id).maybeSingle();
      if (clip.error || !clip.data) throw new ListenerError(503, "Clip not saved.");
      if (clip.data.user_id !== u) throw new ListenerError(400, "Invalid clip.");
      // Return the original marker on retry and numeric(12,3) precision on a new save.
      return Response.json({ ok: true, clip_id: clip.data.id, position_seconds: Number(clip.data.position_seconds) }, { headers });
    }
    if (action === "stations") {
      const result = await db.rpc("listener_station_counts", { p_device: device.id });
      if (result.error) throw new ListenerError(503, "Stations unavailable.");
      // Preparation is extra: station browsing still answers when it cannot be read.
      const { listenerStationPreparations } = await import("./listener-home.server");
      const preparation = await listenerStationPreparations(db, u).catch(() => null);
      return Response.json({ ok: true, stations: buildListenerStations(listenerStationCounts.parse(result.data)).map(s => ({ ...s, preparation: preparation?.get(s.id) ?? null })) }, { headers });
    }
    const drive = action === "drive" ? await (async () => {
      const input = driveInput.parse(await jsonBody(request));
      const { buildOwnerDrive } = await import("./drive.server");
      try { return await buildOwnerDrive(db, u, input, { service: true }); }
      catch { throw new ListenerError(503, "Drive unavailable."); }
    })() : null;
    if (action === "queue-save") {
      const data = listenerQueueInput.parse(await jsonBody(request));
      // Saves only the order: the current episode, positions and the active playback device stay untouched.
      const saved = await db.rpc("listener_queue_save", { p_device: device.id, p_queue: data.queue_ids, ...(data.base_updated_at !== undefined && { p_base: data.base_updated_at }) });
      if (saved.error) throw new ListenerError(503, "Queue not saved.");
      if (saved.data === "conflict") throw new ListenerError(409, "The queue changed on another device. Refresh the queue and try again.");
      if (saved.data !== "saved") throw new ListenerError(401, "Unauthorized");
    }
    if (action === "episodes" || action === "queue" || action === "queue-save" || action === "drive") {
      const isQueue = action !== "episodes";
      const url = new URL(request.url);
      const { limit, offset, station_id, q, view } = listenerEpisodeQuery.parse(isQueue ? {} : Object.fromEntries(url.searchParams));
      if (station_id !== undefined) {
        const result = await db.rpc("listener_station_counts", { p_device: device.id });
        if (result.error) throw new ListenerError(503, "Stations unavailable.");
        if (!buildListenerStations(listenerStationCounts.parse(result.data)).some(s => s.id === station_id)) throw new ListenerError(400, "Unknown station_id.");
      }
      // LIKE wildcards in the search text are literal; the value is then quoted for the filter syntax.
      const pattern = q === undefined ? null : `"%${q.replace(/[\\%_]/g, m => `\\${m}`).replace(/[\\"]/g, m => `\\${m}`)}%"`;
      // Filters mutate the builder, so every read starts from a fresh one.
      const baseQuery = () => {
        let query = db.from("episodes").select(listenerEpisodeColumns).eq("user_id", u).eq("is_sample", false);
        if (station_id === "podcasts") query = query.or("publisher.not.is.null,station_id.eq.podcasts");
        else if (station_id !== undefined) query = query.eq("station_id", station_id).is("publisher", null);
        if (pattern) query = query.or(`title.ilike.${pattern},description.ilike.${pattern}`);
        return query;
      };
      const stateColumns = "episode_id,queue_ids,updated_at,queue_updated_at,last_source,last_source_at";
      const queueState = isQueue ? await db.from("listening_states").select(stateColumns).eq("user_id", u).maybeSingle() : null;
      if (queueState?.error) throw new ListenerError(503, "Episodes unavailable.");
      const queueOrder = [...new Set([...(queueState?.data?.queue_ids ?? []), ...(queueState?.data?.episode_id ? [queueState.data.episode_id] : [])])];
      let list: ListenerEpisodeRow[];
      if (isQueue) {
        const rows = queueOrder.length ? await baseQuery().in("id", queueOrder) : { data: [], error: null };
        if (rows.error) throw new ListenerError(503, "Episodes unavailable.");
        const byId = new Map(rows.data.map(e => [e.id, e]));
        list = queueOrder.flatMap(id => { const e = byId.get(id); return e ? [e] : []; });
      } else if (view === "all") {
        const rows = await (offset === 0 ? baseQuery().order("created_at", { ascending: false }).limit(limit) : baseQuery().order("created_at", { ascending: false }).range(offset, offset + limit - 1));
        if (rows.error) throw new ListenerError(503, "Episodes unavailable.");
        list = rows.data;
      } else {
        // Bookmarks and progress are keyed by text IDs, so the matching set (most recent 1,000) is read first and paged here.
        const marks = view === "saved"
          ? await db.from("saved_episodes").select("episode_id").eq("user_id", u).order("created_at", { ascending: false }).limit(1000)
          : await db.from("playback_progress").select("episode_id,position_seconds").eq("user_id", u).eq("completed", false).gt("position_seconds", 0).order("updated_at", { ascending: false }).limit(1000);
        if (marks.error) throw new ListenerError(503, "Episodes unavailable.");
        const position = new Map(marks.data.map(m => [m.episode_id, "position_seconds" in m ? Number(m.position_seconds) : 0]));
        const ids = listenerUuids([...position.keys()]); const found: ListenerEpisodeRow[] = [];
        for (let i = 0; i < ids.length; i += 100) {
          const rows = await baseQuery().in("id", ids.slice(i, i + 100));
          if (rows.error) throw new ListenerError(503, "Episodes unavailable.");
          found.push(...rows.data);
        }
        // Same rule as the web's "Continue listening": started, and under 95% of the real duration.
        list = found.filter(e => view === "saved" || (position.get(e.id) ?? 0) < e.duration_seconds * 0.95)
          .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(offset, offset + limit);
      }
      const state = queueState ?? await db.from("listening_states").select(stateColumns).eq("user_id", u).maybeSingle();
      if (state.error) throw new ListenerError(503, "Episodes unavailable.");
      const referenced = [...new Set([...(state.data?.queue_ids ?? []), ...(state.data?.episode_id ? [state.data.episode_id] : [])])].slice(0, 500);
      const allowed = isQueue ? { data: list, error: null } : referenced.length ? await db.from("episodes").select("id").eq("user_id", u).eq("is_sample", false).in("id", referenced) : { data: [], error: null };
      if (allowed.error) throw new ListenerError(503, "Listening state unavailable.");
      const allowedIds = new Set(allowed.data?.map(e => e.id));
      const episodes = await listenerEpisodeDtos(db, u, list);
      const profile = await db.from("profiles").select("playback_speed,podcast_playback_speed").eq("id", u).maybeSingle();
      if (profile.error) throw new ListenerError(503, "Preferences unavailable.");
      const currentId = state.data?.episode_id && allowedIds.has(state.data.episode_id) ? state.data.episode_id : null;
      const queueIds = (state.data?.queue_ids ?? []).filter(id => allowedIds.has(id));
      return Response.json({ ok: true, ...savedPlaybackSpeed(profile.data), current_episode_id: currentId, queue_ids: queueIds, current_queue_index: queueCursor(queueIds, currentId), playback_updated_at: state.data?.updated_at ?? null, queue_updated_at: state.data?.queue_updated_at ?? null, last_source: state.data?.last_source ?? null, last_source_at: state.data?.last_source_at ?? null, episodes, ...(drive ?? {}) }, { headers });
    }
    if (action === "progress") {
      const data = listenerProgressInput.parse(await jsonBody(request));
      if (data.takeover !== undefined || data.playing !== undefined) {
        const args = { p_device: device.id, p_episode: data.episode_id, p_position: data.position_seconds, p_completed: data.completed, p_takeover: data.takeover ?? true };
        const saved = data.playing !== undefined
          ? await db.rpc("listener_progress_state", { ...args, p_playing: data.playing })
          : await db.rpc("listener_progress_handoff", args);
        if (saved.error) throw new ListenerError(503, "Progress not saved.");
        if (saved.data === "conflict") throw new ListenerError(409, "Playback moved to another device. Refresh the queue before resuming.");
        if (saved.data !== "saved") throw new ListenerError(404, "Episode not available.");
        if (data.completed) await removeFinishedFromQueue(db, u, data.episode_id);
        return Response.json({ ok: true }, { headers });
      }
      const saved = await db.rpc("listener_progress", { p_device: device.id, p_episode: data.episode_id, p_position: data.position_seconds, p_completed: data.completed });
      if (saved.error) throw new ListenerError(503, "Progress not saved."); if (!saved.data) throw new ListenerError(404, "Episode not available.");
      if (data.completed) await removeFinishedFromQueue(db, u, data.episode_id);
      return Response.json({ ok: true }, { headers });
    }
    if (action === "make-audio") {
      const id = z.string().uuid().parse(episodeId);
      // Existing clients send no body; an optional JSON body may ask for a remake.
      const sent = request.headers.get("content-type")?.startsWith("application/json") && request.body ? await boundedListenerBody(request, 1000) : new Uint8Array();
      const { remake } = listenerMakeAudioInput.parse(sent.byteLength ? JSON.parse(new TextDecoder().decode(sent)) : {});
      // Remake matches the web's "Remake audio": a background-priority job that replaces the recording.
      const result = remake
        ? await db.rpc("worker_enqueue_internal", { u, eid: id, p_priority: "preload", p_remake: true })
        : await db.rpc("listener_enqueue", { p_device: device.id, p_episode: id });
      if (result.error) throw new ListenerError(400, "Episode unavailable or not a final generated script.");
      const e = await db.from("episodes").select("audio_status,audio_url,audio_path").eq("user_id", u).eq("id", id).single();
      if (e.error) throw new ListenerError(503, "Audio status unavailable.");
      return Response.json({ ok: true, audio_status: listenerAudioStatus(e.data.audio_status, !!(e.data.audio_url || e.data.audio_path)) }, { headers });
    }
    return await captureListenerNote(request, db, u);
  } catch (error) { return listenerFailure(error, action); }
}
async function captureListenerNote(request: Request, db: Awaited<ReturnType<typeof authenticateListener>>["db"], userId: string) {
  let input: { capture_id: string; captured_at: string; source: string; transcript?: string }, file: File | null = null;
  const type = request.headers.get("content-type") ?? "";
  if (type.startsWith("application/json")) input = listenerTextInput.parse(await jsonBody(request));
  else if (type.startsWith("multipart/form-data")) {
    const bytes = await boundedListenerBody(request, VOICE_NOTE_MAX_BYTES + 16384);
    const form = await new Response(bytes, { headers: { "Content-Type": type } }).formData();
    if ([...form.keys()].length !== 4 || [...form.keys()].some(k => !["capture_id", "captured_at", "source", "audio"].includes(k))) throw new ListenerError(400, "Invalid recording fields.");
    input = listenerCaptureFields.parse({ capture_id: form.get("capture_id"), captured_at: form.get("captured_at"), source: form.get("source") });
    const audio = form.get("audio"); if (!(audio instanceof File) || audio.type.split(";")[0] !== "audio/mp4") throw new ListenerError(415, "Use audio/mp4 AAC.");
    if (!audio.size || audio.size > VOICE_NOTE_MAX_BYTES) throw new ListenerError(413, "Recording must be at most 4 MB."); file = audio;
  } else throw new ListenerError(415, "Use JSON or multipart/form-data.");
  const existing = await db.from("voice_note_drafts").select("id,user_id,transcript").eq("id", input.capture_id).maybeSingle();
  if (existing.error) throw new ListenerError(503, "Capture unavailable.");
  if (existing.data && existing.data.user_id !== userId) throw new ListenerError(409, "Capture ID unavailable.");
  if (existing.data && input.transcript && existing.data.transcript !== input.transcript) throw new ListenerError(409, "Capture already has different text.");
  if (!existing.data) {
    const lease = randomUUID(); const claim = await db.rpc("listener_claim_capture", { p_id: input.capture_id, p_user: userId, p_lease: lease });
    if (claim.error) throw new ListenerError(503, "Capture unavailable.");
    if (!claim.data) throw new ListenerError(409, "Capture in progress. Retry the same capture ID.");
    try {
      // Recheck after claiming; another request may have saved before this lease began.
      const prior = await db.from("voice_note_drafts").select("id,transcript").eq("id", input.capture_id).eq("user_id", userId).maybeSingle();
      if (prior.error) throw new ListenerError(503, "Capture unavailable.");
      if (prior.data && input.transcript && input.transcript !== prior.data.transcript) throw new ListenerError(409, "Capture already has different text.");
      let transcript = prior.data?.transcript ?? input.transcript;
      if (!transcript && file) {
        try { validateListenerMp4(new Uint8Array(await file.arrayBuffer())); } catch { throw new ListenerError(400, "Use AAC MP4 no longer than 120 seconds."); }
        const { transcribeVoiceRecording } = await import("./voice-notes.server"); const result = await transcribeVoiceRecording(file);
        if (!result.ok) throw new ListenerError(502, "Transcription failed. Retry the same capture ID."); transcript = result.transcript;
      }
      if (!transcript) throw new ListenerError(502, "No transcript returned.");
      const { keepVoiceNoteDraft } = await import("./voice-notes.server");
      await keepVoiceNoteDraft(db, userId, { id: input.capture_id, transcript }, true, { captured_at: input.captured_at, capture_source: input.source });
    } finally { await db.from("listener_capture_claims").delete().eq("capture_id", input.capture_id).eq("user_id", userId).eq("lease_id", lease); }
  }
  const { deliverStoredVoiceNote } = await import("./mickeynotes-delivery.server");
  const result = await deliverStoredVoiceNote(db, userId, input.capture_id, false);
  return Response.json({ ok: true, capture_id: input.capture_id, transcript: result.transcript, delivery: result.delivery }, { headers });
}
