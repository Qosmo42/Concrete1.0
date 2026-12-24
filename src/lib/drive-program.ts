import { stationFor } from "./radio";

export type DriveSegment = { stationId: string; title: string; transcript: string };

// Spoken words per minute at 1x; the budget scales with the saved other-content speed.
export const DRIVE_WORDS_PER_MINUTE = 150;

export async function driveProgramEpisodeId(owner: string, day: string, minutes: number, mode: string, segmentIds: string[], speed = 1) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`drive-program:v2:${owner}:${day}:${minutes}:${mode}:${speed}:${segmentIds.join(",")}`));
  const hex = Array.from(new Uint8Array(hash)).map(n => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function clipWords(text: string, limit: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= limit) return words.join(" ");
  const cut = words.slice(0, limit).join(" ");
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > cut.length * 0.4 ? cut.slice(0, end + 1) : "";
}

const openers = ["First up", "Next", "Coming up", "Now", "After that", "And then"];

// One continuous show: intro, segments with natural hand-offs, and a sign-off, sized to the drive.
export function composeDriveProgram(segments: DriveSegment[], minutes: number, speed: number) {
  const budget = Math.floor(minutes * DRIVE_WORDS_PER_MINUTE * Math.min(3, Math.max(0.5, speed)));
  const intro = `Welcome to your ${minutes}-minute MickeyRadio drive. Here's what's on the way.`;
  const outro = "That's your drive. Enjoy the rest of your day.";
  let left = budget - intro.split(/\s+/).length - outro.split(/\s+/).length;
  const parts: string[] = [intro];
  segments.forEach((segment, i) => {
    const lead = `${openers[Math.min(i, openers.length - 1)]}, from ${stationFor(segment.stationId).name}: ${segment.title}.`;
    const room = left - lead.split(/\s+/).length;
    if (room < 40) return;
    const body = clipWords(segment.transcript, room);
    if (!body) return;
    parts.push(`${lead}\n${body}`);
    left -= lead.split(/\s+/).length + body.split(/\s+/).length;
  });
  if (parts.length === 1) return null;
  parts.push(outro);
  return parts.join("\n\n");
}
