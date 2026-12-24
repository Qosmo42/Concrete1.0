import { z } from "zod";
import type { Episode } from "./radio";

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const version = z.literal("v1");
const lease = z.object({ job_id: z.string().uuid(), lease_token: z.string().regex(/^[a-f0-9]{64}$/) });
export const workerRequests = {
  heartbeat: z.object({ version, model: z.literal("kokoro"), app_version: z.string().trim().min(1).max(100) }),
  claim: z.object({ version, max: z.number().int().min(1).max(10), kinds: z.array(z.literal("tts")).length(1), priorities: z.array(z.enum(["now", "preload"])).min(1).max(2).refine(v => new Set(v).size === v.length) }),
  renew: z.object({ version, leases: z.array(lease).min(1).max(10) }),
  release: z.object({ version, leases: z.array(lease).min(1).max(10) }),
  complete: z.object({ version, items: z.array(z.unknown()).min(1).max(10) }),
  fail: z.object({ version, items: z.array(z.unknown()).min(1).max(10) }),
};
const resultItem = lease.extend({ idempotency_key: z.string().trim().min(1).max(128) });
export const completionItem = resultItem.extend({
  storage_path: z.string().min(1).max(300), duration_seconds: z.number().finite().positive().max(86400),
  bytes: z.number().int().min(1024).max(MAX_AUDIO_BYTES), voice: z.literal("af_heart"),
});
export const failureItem = resultItem.extend({ error: z.string().trim().min(1).max(1000), retryable: z.boolean() });
export type WorkerAction = keyof typeof workerRequests;

/** Only spoken prose crosses the worker boundary; section breaks become pauses. */
export function spokenSegments(script: string): { text: string; pause_after_ms: number }[] {
  const prose = script
    .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\((?:pause|music|sfx|sound effect|laughs?|whisper|applause|stage direction)[^)]*\)/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/^\s*(?:---+|\*\*\*+|___+)\s*$/gm, "\n\n")
    .replace(/^\s*#{1,6}\s*/gm, "\n\n")
    .replace(/^\s*(?:[-*+] |\d+[.)] |>\s*)/gm, "")
    .replace(/[*_`~]/g, "");
  const parts = prose.split(/\n\s*\n/).map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  // A spoken thinking cue needs a real audio boundary, even inside a paragraph.
  const segments = parts.flatMap(text => {
    const result: { text: string; pause_after_ms: number }[] = [];
    const cue = /\bTake a moment\b\s*[.!?…]*(?:\s*[.…]+)*/gi;
    let start = 0;
    for (const match of text.matchAll(cue)) {
      result.push({ text: (text.slice(start, match.index) + "Take a moment.").trim(), pause_after_ms: 3000 });
      start = match.index + match[0].length;
    }
    const remaining = text.slice(start).trim();
    if (remaining) result.push({ text: remaining, pause_after_ms: 600 });
    return result;
  });
  // Bound the payload without dropping any spoken content.
  if (segments.length > 128) segments.splice(127, segments.length - 127, { text: segments.slice(127).map(s => s.text).join(" "), pause_after_ms: 0 });
  const last = segments.at(-1);
  if (last) last.pause_after_ms = 0;
  return segments;
}

export function audioStatusLabel(e: Episode, now = Date.now()) {
  if (e.audioStatus === "failed") return "Audio failed";
  if (e.audioStatus === "making") return "Making audio…";
  if (e.audioStatus === "waiting" || !e.audio) {
    const limit = e.jobPriority === "now" ? 2 * 60_000 : 12 * 3600_000;
    if (e.jobQueuedAt && now - Date.parse(e.jobQueuedAt) >= limit) return "Home PC hasn't picked this up";
    return "Waiting for home PC";
  }
  return "Ready";
}