// Client-safe rules for the phone's Home and station preparation status; the wording comes from the web's Listen now labels.
import { z } from "zod";
import { preparationLabel } from "./radio-editorial";
import { stationFor } from "./radio";

export type ListenerPreparation = { status: "preparing" | "ready" | "failed" | "paused"; message: string };
export type PreparationFacts = { state: string | null; hasAudio: boolean; jobState: string | null; audioState?: string | null };
export const homePcPausedMessage = "Home PC preparation is paused in Settings.";

export function runPreparation(run: PreparationFacts, homePcPaused: boolean): ListenerPreparation {
  const job = run.jobState ?? (run.audioState === "failed" ? "failed" : null);
  const message = preparationLabel(run.state, run.hasAudio, job);
  if (run.hasAudio) return { status: "ready", message };
  if (run.state === "blocked") return { status: "paused", message };
  if (run.state === "uncertain" || run.state === "failed" || (job === "failed" && run.state !== "generating")) return { status: "failed", message };
  if (homePcPaused) return { status: "paused", message: homePcPausedMessage };
  return { status: "preparing", message };
}

const blockedReasons: Record<string, string> = {
  payment_required: "the AI credits ran out",
  rate_limited: "the AI service was too busy",
  provider_refusal: "the AI service declined the request",
  request_rejected: "the AI service declined the request",
};
/** Why nothing new is being prepared automatically; a blocked edition pauses every automatic one until it is prepared again by hand. */
export function automaticPreparation(homePcPaused: boolean, blocked: { station_id: string; error_code: string | null; day: string } | null) {
  if (homePcPaused) return { paused: true, message: homePcPausedMessage };
  if (!blocked) return { paused: false, message: null };
  const station = blocked.station_id.startsWith("drive:") ? "your prepared drive" : stationFor(blocked.station_id).name;
  return { paused: true, message: `Automatic preparation is paused because ${blockedReasons[blocked.error_code ?? ""] ?? "AI access was refused"} while preparing ${station} on ${blocked.day}. Prepare that station again to resume.` };
}

/** A station's status today: its own edition when one exists, otherwise the reason nothing is coming, otherwise null. */
export function stationPreparation(run: PreparationFacts | null, automatic: { paused: boolean; message: string | null }, homePcPaused: boolean, prepared: boolean): ListenerPreparation | null {
  if (run) return runPreparation(run, homePcPaused);
  return prepared && automatic.paused && automatic.message ? { status: "paused", message: automatic.message } : null;
}

type Pickable = { id: string; audio_url: string | null; completed: boolean; station_name: string };
/** First playable thing in the web's Listen now order: resume, prepared drive, manual queue, fresh stations. */
export function listenNowPick<E extends Pickable>(input: { lastSource: string | null; current: E | null; drives: { minutes: number; episode: E | null }[]; queueFirst: E | null; fresh: E[] }): { source: "music" | "episode" | null; episode: E | null; reason: string } {
  if (input.lastSource === "music") return { source: "music", episode: null, reason: "Resume My Supermix." };
  if (input.current?.audio_url && !input.current.completed) return { source: "episode", episode: input.current, reason: "Pick up where you left off." };
  const drive = input.drives.find(d => d.episode?.audio_url);
  if (drive?.episode) return { source: "episode", episode: drive.episode, reason: `Your prepared ${drive.minutes}-minute drive is ready.` };
  if (input.queueFirst?.audio_url) return { source: "episode", episode: input.queueFirst, reason: "First in your queue." };
  const fresh = input.fresh[0];
  if (fresh) return { source: "episode", episode: fresh, reason: `Fresh today from ${fresh.station_name}.` };
  return { source: null, episode: null, reason: "Nothing is ready yet. Today's recordings will appear here as they finish." };
}

export const listenerFeedbackInput = z.object({
  rating: z.enum(["up", "down"]).nullable().optional(),
  difficulty: z.enum(["too_easy", "too_hard"]).nullable().optional(),
}).strict().refine(v => v.rating !== undefined || v.difficulty !== undefined);
export const listenerRemakeInput = z.object({ request_id: z.string().uuid().optional() }).strict();
export const listenerRating = (value: string | null | undefined) => value === "more" ? "up" as const : value === "less" ? "down" as const : null;
export const listenerDifficulty = (value: string | null | undefined) => value === "too_easy" || value === "too_hard" ? value : null;
export const listenerBookStartInput = z.object({ mode: z.enum(["normal", "deep"]), chapter: z.number().int().min(1).max(150).optional() }).strict();
export const listenerChapterImportInput = z.object({ mode: z.enum(["normal", "deep"]) }).strict();
