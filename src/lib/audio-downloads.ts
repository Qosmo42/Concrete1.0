import type { Episode } from "./radio";
import { isCaptivateEpisodeUrl } from "./captivate-download";

export const DOWNLOAD_RETENTION_DAYS = 7;
export const MAX_AUDIO_DOWNLOAD_BYTES = 256 * 1024 * 1024;
export const MAX_AUDIO_CACHE_BYTES = 1024 * 1024 * 1024;
const prefix = "mickeyradio-audio-v1-";
export type DownloadStatus = "saved" | "downloading" | "streaming" | "expired";
export type DownloadRecord = { id: string; version: string; bytes: number; playedAt: number | null; expired: boolean };
const key = (id: string) => new Request(`https://mickeyradio-cache.invalid/audio/${encodeURIComponent(id)}`);
const cacheName = (owner: string) => `${prefix}${owner}`;
const metadata = (id: string, response: Response): DownloadRecord => ({ id, version: response.headers.get("X-Radio-Version") ?? "", bytes: Number(response.headers.get("X-Radio-Bytes") ?? 0), playedAt: response.headers.has("X-Radio-Played-At") ? Number(response.headers.get("X-Radio-Played-At")) : null, expired: response.headers.get("X-Radio-Expired") === "true" });
export function shouldExpireDownload(record: DownloadRecord, now: number, protectedIds: Set<string>, currentId: string | null, protectionComplete: boolean) {
  return protectionComplete && !record.expired && record.id !== currentId && !protectedIds.has(record.id) && record.playedAt !== null && Number.isFinite(record.playedAt) && now - record.playedAt >= DOWNLOAD_RETENTION_DAYS * 86400000;
}
export async function audioDownloadVersion(episode: Pick<Episode, "audio" | "audioVersion">) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(episode.audioVersion ?? episode.audio ?? ""));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}
export async function listAudioDownloads(owner: string) {
  const cache = await caches.open(cacheName(owner));
  const records: DownloadRecord[] = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (response) records.push(metadata(decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? ""), response));
  }
  return records;
}
export async function purgeAudioDownloads(owner?: string) {
  for (const name of await caches.keys()) if (name.startsWith(prefix) && (!owner || name !== cacheName(owner))) await caches.delete(name);
}
export async function downloadAudio(owner: string, episode: Episode, signal: AbortSignal, relay?: (episodeId: string, signal: AbortSignal) => Promise<Response>) {
  if (!episode.audio || episode.sample) throw new Error("Audio cannot be downloaded.");
  const cache = await caches.open(cacheName(owner));
  const version = await audioDownloadVersion(episode);
  const existing = await cache.match(key(episode.id));
  if (existing && metadata(episode.id, existing).version === version && !metadata(episode.id, existing).expired) return;
  let response: Response;
  try {
    response = await fetch(episode.audio, { credentials: "omit", mode: "cors", signal });
  } catch (error) {
    signal.throwIfAborted();
    if (!relay || !isCaptivateEpisodeUrl(episode.audio)) throw error;
    response = await relay(episode.id, signal);
    signal.throwIfAborted();
  }
  const type = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
  if (Number(response.headers.get("content-length")) > MAX_AUDIO_DOWNLOAD_BYTES) { await response.body?.cancel(); throw new Error("This audio file is too large to download."); }
  if (response.status !== 200 || !response.body || !(/^(audio\/|video\/mp4$|application\/octet-stream$|application\/ogg$)/.test(type))) {
    await response.body?.cancel(); throw new Error("This publisher does not allow local downloads.");
  }
  const reader = response.body.getReader(); const chunks: Uint8Array<ArrayBuffer>[] = []; let bytes = 0;
  try {
    while (true) {
      const next = await reader.read(); if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > MAX_AUDIO_DOWNLOAD_BYTES) throw new Error("This audio file is too large to download.");
      chunks.push(new Uint8Array(next.value));
    }
  } catch (error) { await reader.cancel(); throw error; }
  if (!bytes) throw new Error("The audio download was empty.");
  const used = (await listAudioDownloads(owner)).filter(r => r.id !== episode.id).reduce((n, r) => n + r.bytes, 0);
  if (used + bytes > MAX_AUDIO_CACHE_BYTES) throw new Error("Local audio storage is full.");
  signal.throwIfAborted();
  const headers = { "Content-Type": type, "Content-Length": String(bytes), "X-Radio-Bytes": String(bytes), "X-Radio-Version": version };
  await cache.put(key(episode.id), new Response(new Blob(chunks, { type }), { headers }));
  if (signal.aborted) { await cache.delete(key(episode.id)); signal.throwIfAborted(); }
}
export async function localAudioUrl(owner: string, episode: Episode) {
  const response = await (await caches.open(cacheName(owner))).match(key(episode.id));
  if (!response || metadata(episode.id, response).expired) return null;
  if (episode.audioVersion && metadata(episode.id, response).version !== await audioDownloadVersion(episode)) return null;
  return URL.createObjectURL(await response.blob());
}
export async function markDownloadPlayed(owner: string, id: string, at = Date.now()) {
  const cache = await caches.open(cacheName(owner)); const response = await cache.match(key(id));
  if (!response || metadata(id, response).expired || response.headers.has("X-Radio-Played-At")) return;
  const headers = new Headers(response.headers); headers.set("X-Radio-Played-At", String(at));
  await cache.put(key(id), new Response(response.body, { headers }));
}
export async function expireAudioDownloads(owner: string, protectedIds: Set<string>, currentId: string | null | (() => string | null), protectionComplete: boolean, now = Date.now()) {
  const cache = await caches.open(cacheName(owner));
  const activeId = () => typeof currentId === "function" ? currentId() : currentId;
  for (const record of await listAudioDownloads(owner)) if (shouldExpireDownload(record, now, protectedIds, activeId(), protectionComplete)) {
    const original = await cache.match(key(record.id));
    if (!original || !shouldExpireDownload(record, now, protectedIds, activeId(), protectionComplete)) continue;
    // A tiny tombstone prevents a played item still in the queue from downloading again.
    await cache.put(key(record.id), new Response(null, { headers: { "X-Radio-Version": record.version, "X-Radio-Played-At": String(record.playedAt), "X-Radio-Bytes": "0", "X-Radio-Expired": "true" } }));
    if (protectedIds.has(record.id) || activeId() === record.id) await cache.put(key(record.id), original);
  }
}export async function localAudioBlob(owner: string, id: string) {
  const response = await (await caches.open(cacheName(owner))).match(key(id));
  return response ? response.blob() : null;
}
