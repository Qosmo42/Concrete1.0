import { z } from "zod";
import { authenticateListener, jsonBody, ListenerError, listenerFailure, listenerHeaders as headers } from "./listener.server";
import { createEpisodeInput, createLimits, createPrivacyChoices, createStations } from "./generation";
import { profilePreferencesPatch, spanishLevelChoices } from "./profile";
import { workerPreferenceInput, workerPreloadChoices, workerStatusText } from "./worker-settings";
import { voiceDeliveryMessage } from "./voice-notes";

export type ListenerSettingsAction = "create" | "create-options" | "profile" | "profile-save" | "worker" | "worker-save" | "voice-list" | "voice-retry";
type Db = Awaited<ReturnType<typeof authenticateListener>>["db"];
const createBody = z.object({ title: z.string(), script: z.string(), station_id: z.string(), privacy: z.string(), request_id: z.string().uuid().optional() }).strict();
const workerBody = z.object({ paused: z.boolean().optional(), preload_count: z.number().optional() }).strict();
const delivery = z.enum(["sent", "pending", "failed"]);

async function profileBody(db: Db, u: string) {
  const { readProfilePreferences } = await import("./profile.server");
  const profile = await readProfilePreferences(db, u).catch(() => { throw new ListenerError(503, "Profile unavailable. Retrying is safe."); });
  return { ok: true, display_name: profile.display_name, interests: profile.interests, spanish_level: profile.spanish_level, spanish_levels: spanishLevelChoices() };
}
async function workerBodyFor(db: Db, u: string) {
  const [profile, token] = await Promise.all([
    db.from("profiles").select("worker_preload_count,worker_paused").eq("id", u).maybeSingle(),
    db.from("worker_tokens").select("last_seen_at").eq("user_id", u).is("revoked_at", null).maybeSingle(),
  ]);
  if (profile.error || !profile.data || token.error) throw new ListenerError(503, "Home PC settings unavailable. Retrying is safe.");
  const lastSeen = token.data?.last_seen_at ?? null;
  // The web prints the heartbeat in the browser's own date format; the phone formats last_seen_at itself.
  const text = workerStatusText(!!token.data, null);
  return { ok: true, paused: profile.data.worker_paused, preload_count: profile.data.worker_preload_count, preload_choices: [...workerPreloadChoices], last_seen_at: lastSeen, status_message: text.title, heartbeat_message: lastSeen ? null : text.detail };
}
type NoteRow = { id: string; created_at: string; transcript: string; delivery_status: string; last_delivery_error: string | null };
function noteDto(row: NoteRow) {
  const state = delivery.parse(row.delivery_status);
  return {
    id: row.id, created_at: row.created_at, transcript: row.transcript, delivery: state,
    error: state !== "sent" && (state === "failed" || row.last_delivery_error) ? voiceDeliveryMessage(state, row.last_delivery_error) : null,
    can_retry: state !== "sent",
  };
}

/** Android Create, Settings and recent voice notes. Every scope comes from the linked device; each write reuses the web's helper. Worker tokens are never read back or created here. */
export async function handleListenerSettings(request: Request, action: ListenerSettingsAction, pathId?: string) {
  try {
    const { db, device } = await authenticateListener(request); const u = device.user_id;
    if (action === "create-options") {
      return Response.json({ ok: true, stations: createStations(), privacy: createPrivacyChoices.map(c => ({ value: c.value, label: c.label })), limits: { title: { ...createLimits.title }, script: { ...createLimits.script } } }, { headers });
    }
    if (action === "create") {
      const body = createBody.parse(await jsonBody(request));
      const input = createEpisodeInput.parse({ title: body.title, script: body.script, stationId: body.station_id, privacy: body.privacy });
      const { createNarration, NarrationRequestReused } = await import("./generation.server");
      const result = await createNarration(db, u, input, body.request_id ? { requestId: body.request_id } : {}).catch(error => {
        if (error instanceof NarrationRequestReused) throw new ListenerError(409, "This request ID was already used for a different episode. Use a new request ID.");
        throw new ListenerError(503, "Your episode could not be queued. Retry with the same request ID.");
      });
      if (!result.ok) return Response.json({ ok: false, error: result.message, message: result.message, episode_id: null }, { status: 400, headers });
      return Response.json({ ok: true, message: result.message, episode_id: result.episodeId }, { headers });
    }
    if (action === "profile") return Response.json(await profileBody(db, u), { headers });
    if (action === "profile-save") {
      const change = profilePreferencesPatch.parse(await jsonBody(request));
      const { saveProfilePreferences } = await import("./profile.server");
      await saveProfilePreferences(db, u, change).catch(() => { throw new ListenerError(503, "Your preferences could not be saved. Retrying is safe."); });
      return Response.json(await profileBody(db, u), { headers });
    }
    if (action === "worker") return Response.json(await workerBodyFor(db, u), { headers });
    if (action === "worker-save") {
      const body = workerBody.parse(await jsonBody(request));
      const change = workerPreferenceInput.parse({ ...(body.paused !== undefined ? { worker_paused: body.paused } : {}), ...(body.preload_count !== undefined ? { worker_preload_count: body.preload_count } : {}) });
      const { saveWorkerPreference } = await import("./worker-settings.server");
      await saveWorkerPreference(db, u, change, true).catch(() => { throw new ListenerError(503, "Your home PC setting could not be saved. Retrying is safe."); });
      return Response.json(await workerBodyFor(db, u), { headers });
    }
    if (action === "voice-list") {
      const limit = z.coerce.number().int().min(1).max(50).parse(new URL(request.url).searchParams.get("limit") ?? 20);
      const { listVoiceNoteDrafts } = await import("./voice-notes.server");
      const rows = await listVoiceNoteDrafts(db, u, limit).catch(() => { throw new ListenerError(503, "Voice notes unavailable. Retrying is safe."); });
      return Response.json({ ok: true, notes: rows.map(noteDto) }, { headers });
    }
    const id = z.string().uuid().parse(pathId);
    const read = async () => {
      const row = await db.from("voice_note_drafts").select("id,created_at,transcript,delivery_status,last_delivery_error,delivery_lease_until").eq("id", id).eq("user_id", u).maybeSingle();
      if (row.error) throw new ListenerError(503, "Voice note unavailable. Retrying is safe.");
      if (!row.data) throw new ListenerError(404, "Voice note not found.");
      return row.data;
    };
    const before = await read();
    if (before.delivery_status === "sent") return Response.json({ ok: true, note: noteDto(before), message: voiceDeliveryMessage("sent", null) }, { headers });
    if (before.delivery_lease_until && Date.parse(before.delivery_lease_until) > Date.now()) throw new ListenerError(409, "This note is already being delivered. Try again in a few minutes.");
    const { deliverStoredVoiceNote } = await import("./mickeynotes-delivery.server");
    // Manual retry, as on the web: the same capture ID, so MickeyNotes never receives a second note.
    const result = await deliverStoredVoiceNote(db, u, id, true).catch(() => { throw new ListenerError(503, "Your note is kept, but delivery is temporarily unavailable."); });
    return Response.json({ ok: true, note: noteDto(await read()), message: result.message }, { headers });
  } catch (error) { return listenerFailure(error, action); }
}
