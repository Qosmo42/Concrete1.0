import { isCaptivateEpisodeUrl, isCaptivateMediaUrl } from "./captivate-download";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { downloadLinkInput } from "./captivate-download";
import { MAX_AUDIO_DOWNLOAD_BYTES } from "./audio-downloads";

// Only a fixed Captivate HEAD request: never fetch an arbitrary enclosure or follow redirects.
export async function resolveCaptivateDownload(source: string): Promise<string | null> {
  if (!isCaptivateEpisodeUrl(source)) return null;
  try {
    const response = await fetch(source, { method: "HEAD", redirect: "manual", credentials: "omit", signal: AbortSignal.timeout(10000) });
    const location = response.headers.get("location");
    await response.body?.cancel();
    return [301, 302, 303, 307, 308].includes(response.status) && location && isCaptivateMediaUrl(location) ? location : null;
  } catch { return null; }
}

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const failure = (status: number) => Response.json({ error: "Audio download unavailable." }, { status, headers: privateHeaders });

export async function streamCaptivateDownload(source: string, signal: AbortSignal): Promise<Response> {
  const direct = await resolveCaptivateDownload(source);
  if (!direct || signal.aborted) return failure(502);
  const upstream = await fetch(direct, { method: "GET", redirect: "manual", credentials: "omit", signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]) });
  const length = Number(upstream.headers.get("content-length"));
  if (upstream.status !== 200 || !upstream.body || upstream.headers.get("content-type")?.split(";")[0]?.trim() !== "audio/mpeg" || !Number.isSafeInteger(length) || length <= 0 || length > MAX_AUDIO_DOWNLOAD_BYTES) {
    await upstream.body?.cancel(); return failure(length > MAX_AUDIO_DOWNLOAD_BYTES ? 413 : 502);
  }
  const reader = upstream.body.getReader(); let bytes = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          if (bytes !== length) throw new Error("Incomplete audio.");
          controller.close(); return;
        }
        bytes += chunk.value.byteLength;
        if (bytes > length || bytes > MAX_AUDIO_DOWNLOAD_BYTES) throw new Error("Oversized audio.");
        controller.enqueue(chunk.value);
      } catch {
        await reader.cancel().catch(() => {}); controller.error(new Error("Audio download interrupted."));
      }
    },
    cancel: reason => reader.cancel(reason),
  });
  // Stream only; never buffer audio or forward provider cookies/redirects.
  return new Response(stream, { headers: { ...privateHeaders, "Content-Type": "audio/mpeg", "Content-Length": String(length) } });
}

export async function handleCaptivateDownload(request: Request, episodeId: string): Promise<Response> {
  const token = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token || token.split(".").length !== 3) return failure(401);
  if (!downloadLinkInput.safeParse({ episodeId }).success) return failure(400);
  try {
    const url = process.env["SUPABASE_URL"], key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) return failure(503);
    const db = createClient<Database>(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false, storage: undefined } });
    const verified = await db.auth.getClaims(token);
    const userId = verified.data?.claims.sub;
    if (verified.error || !userId) return failure(401);
    const owner = await db.rpc("is_radio_owner");
    if (owner.error || owner.data !== true) return failure(403);
    const row = await db.from("episodes").select("audio_url,publisher").eq("id", episodeId).eq("user_id", userId).eq("is_sample", false).maybeSingle();
    if (row.error) return failure(503);
    if (!row.data?.publisher || !row.data.audio_url || !isCaptivateEpisodeUrl(row.data.audio_url)) return failure(400);
    return await streamCaptivateDownload(row.data.audio_url, request.signal);
  } catch { return failure(502); }
}