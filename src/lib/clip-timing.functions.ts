import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireRadioOwner } from "./radio-access-middleware";
import { clipTimingInput } from "./clip-timing";

export const getClipTimingAudio = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(clipTimingInput).handler(async ({ data, context }) => {
  const { timingEpisode } = await import("./clip-timing.server");
  const { episode, marker, version } = await timingEpisode(context.supabase, context.userId, data.id);
  const { episodeForPlayback } = await import("./episode-mapping.server");
  if (episode.audio_path && !episode.audio_path.startsWith(`${context.userId}/`)) throw new Error("This recording could not be opened.");
  const playable = await episodeForPlayback(context.supabase, episode);
  if (!playable.audio) throw new Error("The recording is not ready yet.");
  const { fetchTimedEpisodeExcerpt } = await import("./clip-audio.server");
  const audio = await fetchTimedEpisodeExcerpt(playable.audio, marker, episode.duration_seconds);
  if (!audio) throw new Error("This recording could not be timed reliably. Your saved moment is unchanged.");
  return { base64: Buffer.from(audio.bytes).toString("base64"), audioStart: audio.audioStart, audioEnd: audio.audioEnd, version, marker, duration: episode.duration_seconds };
});

export const prepareClipTiming = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator((value: unknown) => {
  if (!(value instanceof FormData)) throw new Error("Clip audio required.");
  const input = z.object({ id: z.string().uuid(), index: z.coerce.number().int().min(0).max(11), version: z.string().regex(/^[a-f0-9]{64}$/) }).parse({ id: value.get("id"), index: value.get("index"), version: value.get("version") });
  const audio = value.get("audio");
  if (!(audio instanceof File) || audio.type !== "audio/wav" || audio.size < 44 || audio.size > 160100) throw new Error("Use a short measured audio phrase.");
  return { ...input, audio };
}).handler(async ({ data, context }) => {
  const { prepareClipPhrase } = await import("./clip-timing.server");
  return prepareClipPhrase(context.supabase, context.userId, data);
});