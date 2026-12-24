import { z } from "zod";
export const listenerTokenPattern = /^Bearer (rml_[a-f0-9]{64})$/;
export const listenerLinkInput = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/), device_name: z.string().trim().min(1).max(80) }).strict();
export const listenerProgressInput = z.object({ episode_id: z.string().uuid(), position_seconds: z.number().finite().min(0).max(10000000), completed: z.boolean(), playing: z.boolean().optional(), takeover: z.boolean().optional() }).strict();
const speedValue = z.number().finite().min(0.5).max(3);
export const listenerPreferencesInput = z.object({ playback_speed: speedValue.optional(), podcast_playback_speed: speedValue.optional() }).strict().refine(v => v.playback_speed !== undefined || v.podcast_playback_speed !== undefined, "Send playback_speed or podcast_playback_speed.");
export const listenerSavedSpeeds = z.object({ playback_speed: speedValue, podcast_playback_speed: speedValue });
export const listenerQueueInput = z.object({ queue_ids: z.array(z.string().uuid()).max(500), base_updated_at: z.string().datetime({ offset: true }).optional() }).strict();
export const listenerMakeAudioInput = z.object({ remake: z.boolean().optional() }).strict();
export const listenerClipInput = z.object({ clip_id: z.string().uuid(), episode_id: z.string().uuid(), position_seconds: z.number().finite().min(0).max(172800) }).strict();
export const listenerCaptureFields = z.object({ capture_id: z.string().uuid(), captured_at: z.string().datetime({ offset: true }), source: z.enum(["car_mic", "phone_mic"]) }).strict();
export const listenerTextInput = listenerCaptureFields.extend({ source: z.literal("voice_search"), transcript: z.string().trim().min(1).max(8000) }).strict();
export function absoluteHttps(value: string | null | undefined) {
  if (!value) return null;
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password ? u.toString() : null; } catch { return null; }
}
export function listenerAudioStatus(status: string | null, hasAudio: boolean) {
  if (hasAudio) return "ready";
  return status === "waiting" || status === "making" || status === "failed" ? status : "none";
}
export function deliveryDisposition(status: number) { return status === 200 || status === 201 ? "sent" : status >= 500 ? "pending" : "failed"; }
export function deliveryBackoff(attempt: number) { return Math.min(6 * 3600, 900 * 2 ** Math.min(5, Math.max(0, attempt - 1))); }
// Validate the MP4 container's duration and AAC sample entry without decoding it.
export function validateListenerMp4(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (offset: number, length: number) => new TextDecoder().decode(bytes.subarray(offset, offset + length));
  let duration: number | null = null, aac = false, ftyp = false;
  function atoms(start: number, end: number, depth: number) {
    if (depth > 10) throw new Error("Invalid MP4.");
    for (let p = start; p + 8 <= end;) {
      let size = view.getUint32(p); const type = text(p + 4, 4); let header = 8;
      if (size === 1) { if (p + 16 > end) throw new Error("Invalid MP4."); size = Number(view.getBigUint64(p + 8)); header = 16; }
      if (size === 0) size = end - p;
      if (size < header || p + size > end) throw new Error("Invalid MP4.");
      const body = p + header, stop = p + size;
      if (type === "ftyp") ftyp = true;
      if (type === "mvhd") {
        const version = bytes[body]; const scaleAt = body + (version === 1 ? 20 : 12), durationAt = scaleAt + 4;
        if ((version !== 0 && version !== 1) || durationAt + (version === 1 ? 8 : 4) > stop) throw new Error("Invalid duration.");
        const scale = view.getUint32(scaleAt); const ticks = version === 1 ? Number(view.getBigUint64(durationAt)) : view.getUint32(durationAt);
        duration = scale ? ticks / scale : null;
      }
      if (type === "mp4a") aac = true;
      if (["moov", "trak", "mdia", "minf", "stbl"].includes(type)) atoms(body, stop, depth + 1);
      if (type === "stsd") { if (body + 8 > stop) throw new Error("Invalid AAC."); atoms(body + 8, stop, depth + 1); }
      p = stop;
    }
  }
  atoms(0, bytes.byteLength, 0);
  if (!ftyp || !aac || duration === null || duration <= 0 || duration > 120) throw new Error("Use AAC audio/mp4 no longer than 120 seconds.");
  return duration;
}
