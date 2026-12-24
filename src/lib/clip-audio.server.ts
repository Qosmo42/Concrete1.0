// Reads a bounded byte range of the owner's own stored episode audio. Not caller-supplied:
// the URL comes from a validated feed enclosure, and every hop is re-checked against private hosts.
const MAX_EXCERPT = 4 * 1024 * 1024;
export function isPublicAudioUrl(raw: string) {
  let u: URL; try { u = new URL(raw); } catch { return false; }
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  if (h === "localhost" || !h.includes(".") || /\.(local|internal|localhost|lan|home|corp)$/.test(h)) return false;
  if (/^[\d.]+$/.test(h) || h.includes(":")) return false; // no IP literals
  return true;
}
async function rangeFetch(url: string, range: string) {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    if (!isPublicAudioUrl(current)) return null;
    const res = await fetch(current, { headers: { Range: range }, redirect: "manual", credentials: "omit" });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) { await res.body?.cancel(); current = new URL(loc, current).toString(); continue; }
    return res;
  }
  return null;
}
async function readBounded(res: Response) {
  const reader = res.body?.getReader(); if (!reader) return null;
  const chunks: Uint8Array[] = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_EXCERPT) { await reader.cancel(); break; } chunks.push(value); }
  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}
export async function fetchEpisodeExcerpt(audioUrl: string, position: number, duration: number): Promise<File | null> {
  if (!(duration > 0)) return null;
  try {
    const probe = await rangeFetch(audioUrl, "bytes=0-0"); if (!probe) return null;
    const total = Number(probe.headers.get("content-range")?.split("/")[1] ?? (probe.status === 200 ? probe.headers.get("content-length") : 0));
    await probe.body?.cancel(); if (!total) return null;
    const start = Math.floor(total * Math.max(0, position - 20) / duration);
    const end = Math.min(total - 1, Math.ceil(total * Math.min(duration, position + 25) / duration), start + MAX_EXCERPT - 1);
    const part = await rangeFetch(audioUrl, `bytes=${start}-${end}`);
    if (!part || part.status !== 206) { await part?.body?.cancel(); return null; }
    const blob = await readBounded(part);
    return blob?.size ? new File([blob], "clip.mp3", { type: "audio/mpeg" }) : null;
  } catch { return null; }
}

// Highlighting needs measured frame times, never proportional byte offsets.
export async function fetchTimedEpisodeExcerpt(audioUrl: string, position: number, duration: number) {
  const { clipWindow } = await import("./listening-clips");
  const { readTimedMp3 } = await import("./clip-mp3");
  const window = clipWindow(position, duration);
  const response = await rangeFetch(audioUrl, "bytes=0-67108863");
  if (!response?.body || (response.status !== 200 && response.status !== 206)) { await response?.body?.cancel(); return null; }
  if (response.status === 206 && !/^bytes 0-/.test(response.headers.get("content-range") ?? "")) { await response.body.cancel(); return null; }
  return readTimedMp3(response.body, window.start, window.end);
}
