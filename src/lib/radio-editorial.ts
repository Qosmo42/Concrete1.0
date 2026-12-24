import { z } from "zod";
export const feedbackInput = z
  .object({ episodeId: z.string().uuid(), value: z.enum(["more", "less", "too_easy", "too_hard"]) })
  .strict();
export const preparationInput = z
  .object({
    minutes: z
      .array(
        z.union([
          z.literal(10),
          z.literal(20),
          z.literal(30),
          z.literal(45),
          z.literal(60),
          z.literal(90),
        ]),
      )
      .min(1)
      .max(4),
  })
  .strict();
export const remakeInput = z
  .object({ episodeId: z.string().uuid(), requestId: z.string().uuid() })
  .strict();
export type FeedbackValue = z.infer<typeof feedbackInput>["value"];
export const feedbackDimension = (value: FeedbackValue) =>
  value === "more" || value === "less" ? "preference" : "difficulty";
export function lessonCycle(day: string, topics: string[]) {
  const index = Math.floor(Date.parse(`${day}T12:00:00Z`) / 86400000);
  return {
    part: (((index % 3) + 3) % 3) + 1,
    topic: topics[Math.floor(index / 3) % Math.max(1, topics.length)] ?? "everyday science",
    challenge:
      [
        "patterns",
        "mental arithmetic",
        "deduction",
        "estimation",
        "word logic",
        "spatial reasoning",
        "general knowledge",
      ][((index % 7) + 7) % 7] ?? "logic",
  };
}
// Conservative screening, not a guarantee of factual accuracy. Never record unsafe formatting or assistant chatter.
export function screenScript(script: string, station: string, previous: string[] = []) {
  const issues: string[] = [];
  if (script.trim().length < 80) issues.push("empty_script");
  if (script.length > 36000) issues.push("script_too_long");
  if (/https?:\/\/|```|^\s*#{1,6}\s|^\s*[-*]\s/m.test(script)) issues.push("unspoken_format");
  if (
    /as an ai|how can i help|i can help you|i cannot assist|i can't assist|send me|let me know if/i.test(
      script,
    )
  )
    issues.push("assistant_chatter");
  if (station === "technology" && script.trim().split(/\s+/).length < 450) issues.push("technology_show_too_short");
  if (station === "brain" && !/take a moment/i.test(script)) issues.push("missing_thinking_pause");
  const normalized = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  if (previous.some((p) => normalized(p) === normalized(script))) issues.push("repeated_edition");
  const paragraphs = script
    .split(/\n\s*\n/)
    .map(normalized)
    .filter((p) => p.length > 180);
  if (new Set(paragraphs).size < paragraphs.length) issues.push("repeated_passage");
  return issues;
}
export function preparationLabel(state: string | null, hasAudio: boolean, job?: string | null) {
  if (hasAudio) return "Ready to listen";
  if (state === "uncertain") return "Preparation interrupted · review before retrying";
  if (state === "blocked") return "Preparation paused · check AI access or credits";
  if (state === "generating") return "Writing your program";
  if (state === "failed") return "Preparation needs attention";
  if (job === "leased") return "Home PC is recording";
  if (job === "queued") return "Waiting for home PC";
  if (state === "ready" && !job) return "Script ready · narration request pending";
  if (job === "failed") return "Recording failed · retry available";
  return "Scheduled for preparation";
}

export async function remakeEpisodeId(owner: string, episode: string, request: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`radio-remake:${owner}:${episode}:${request}`),
  );
  const hex = Array.from(new Uint8Array(hash))
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
