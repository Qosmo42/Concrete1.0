import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireRadioOwner } from "./radio-access-middleware";
import { clipInput, clipEditInput, clipIdInput, clipListInput, clipArchiveInput } from "./listening-clips";
import type { Episode } from "./radio";
export const saveListeningClip = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(clipInput).handler(async ({ data, context }) => {
  const result = await context.supabase.from("listening_clips").upsert({ id: data.id, user_id: context.userId, episode_id: data.episodeId, position_seconds: data.position }, { onConflict: "id", ignoreDuplicates: true });
  if (result.error) throw new Error("This moment could not be clipped. Tap Clip again to retry.");
  return { id: data.id, position: data.position };
});
export const listListeningClips = createServerFn({ method: "GET" }).middleware([requireRadioOwner]).inputValidator(clipListInput).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "private, no-store");
  const { readClipPage } = await import("./listening-clips.server");
  const page = await readClipPage(context.supabase, context.userId, data);
  const { episodeForPlayback } = await import("./episode-mapping.server");
  const mapped: Episode[] = []; for (const e of page.episodes) mapped.push(await episodeForPlayback(context.supabase, e));
  const clips = page.clips.map(c => ({ ...c, episode: mapped.find(e => e.id === c.episode_id) ?? null }));
  return { clips, count: page.count };
});
export const editListeningClip = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(clipEditInput).handler(async ({ data, context }) => {
  const { editClip } = await import("./listening-clips.server");
  try { await editClip(context.supabase, context.userId, data.id, { note: data.note }); } catch { throw new Error("Your clip note could not be saved."); }
  return { ok: true };
});
export const deleteListeningClip = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(clipIdInput).handler(async ({ data, context }) => {
  const { deleteClip } = await import("./listening-clips.server");
  await deleteClip(context.supabase, context.userId, data.id); return { ok: true };
});
export const archiveListeningClip = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(clipArchiveInput).handler(async ({ data, context }) => {
  const { editClip } = await import("./listening-clips.server");
  await editClip(context.supabase, context.userId, data.id, { archived: data.archived }); return { ok: true };
});
export const getClipContext = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator((value: unknown) => {
  if (!(value instanceof FormData)) throw new Error("Clip required.");
  const id = clipIdInput.parse({ id: value.get("id") }).id; const audio = value.get("audio");
  if (audio !== null && (!(audio instanceof File) || !audio.size || audio.size > 4 * 1024 * 1024 || audio.type !== "audio/mpeg")) throw new Error("Use a short MP3 excerpt.");
  return { id, audio: audio as File | null };
}).handler(async ({ data, context }) => {
  const clip = await context.supabase.from("listening_clips").select("id,episode_id,position_seconds,context_text").eq("id", data.id).eq("user_id", context.userId).maybeSingle();
  if (clip.error || !clip.data) throw new Error("This clip could not be found.");
  if (clip.data.context_text) return { status: "ready" as const, text: clip.data.context_text };
  const ep = await context.supabase.from("episodes").select("transcript,duration_seconds,publisher,audio_url").eq("id", clip.data.episode_id).eq("user_id", context.userId).maybeSingle();
  if (ep.error || !ep.data) return { status: "unavailable" as const, text: "" };
  const { scriptAroundClip } = await import("./listening-clips");
  let text = !ep.data.publisher ? scriptAroundClip(ep.data.transcript, Number(clip.data.position_seconds), Number(ep.data.duration_seconds)) : "";
  if (!text) {
    let audio = data.audio;
    if (!audio && ep.data.audio_url) { const { fetchEpisodeExcerpt } = await import("./clip-audio.server"); audio = await fetchEpisodeExcerpt(ep.data.audio_url, Number(clip.data.position_seconds), Number(ep.data.duration_seconds)); }
    if (!audio) return { status: "needs-audio" as const, text: "" };
    const { transcribeAudio, GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const result = await transcribeAudio({ model: "openai/gpt-transcribe", file: audio });
      text = (typeof result === "string" ? result : result.text).trim().slice(0, 6000);
    } catch (error) {
      console.error("Clip transcription failed", { code: error instanceof GatewayError ? error.code : "application" });
      return { status: "failed" as const, text: "" };
    }
    if (!text) return { status: "unavailable" as const, text: "" };
  }
  await context.supabase.from("listening_clips").update({ context_text: text }).eq("id", data.id).eq("user_id", context.userId);
  return { status: "ready" as const, text };
});
