import { z } from "zod";
export const clipInput = z.object({ id: z.string().uuid(), episodeId: z.string().uuid(), position: z.number().finite().min(0).max(172800) });
export const clipEditInput = z.object({ id: z.string().uuid(), note: z.string().max(4000) });
export const clipIdInput = z.object({ id: z.string().uuid() });
export const clipListInput = z.object({ page: z.number().int().min(0).max(10000).default(0), archived: z.boolean().default(false) });
export const clipArchiveInput = z.object({ id: z.string().uuid(), archived: z.boolean() });
export function clipWindow(position: number, duration = 0) {
  const at = Math.max(0, position);
  const start = Math.round(Math.max(0, at - 15) * 1000) / 1000;
  const end = Math.round((duration > at ? Math.min(duration, at + 30) : at + 30) * 1000) / 1000;
  return { start, end };
}/** Picks the script text around a clip by its share of the duration, snapped to sentence edges. */
export function scriptAroundClip(script: string, position: number, duration: number, span = 450) {
  const text = script.replace(/\s+/g, " ").trim(); if (!text || !(duration > 0)) return "";
  const at = Math.round(Math.min(1, Math.max(0, position / duration)) * text.length);
  let start = Math.max(0, at - span), end = Math.min(text.length, at + span);
  const s = text.lastIndexOf(". ", start + 80); if (start > 0 && s > start - 200 && s >= 0) start = s + 2;
  const e = text.indexOf(". ", end - 80); if (end < text.length && e >= 0 && e < end + 200) end = e + 1;
  return (start > 0 ? "…" : "") + text.slice(start, end).trim() + (end < text.length ? "…" : "");
}
