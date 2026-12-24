import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { completionItem, failureItem, MAX_AUDIO_BYTES, spokenSegments, workerRequests, type WorkerAction } from "./worker";
import type { Json } from "@/integrations/supabase/types";

export function tokenHash(value: string) { return createHash("sha256").update(value).digest("hex"); }
export function mintWorkerToken() { return `rmw_${randomBytes(32).toString("hex")}`; }
export function uploadSignature(secret: string, owner: string, job: string, attempt: string, expires: number) {
  return createHmac("sha256", secret).update(`${owner}:${job}:${attempt}:${expires}`).digest("hex");
}
export function validSignature(actual: string, expected: string) {
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
class WorkerError extends Error { constructor(public status: number, message: string) { super(message); } }
async function authenticate(request: Request) {
  const token = /^Bearer (rmw_[a-f0-9]{64})$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token) throw new WorkerError(401, "Invalid or revoked worker token.");
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const result = await db.from("worker_tokens").select("id,user_id").eq("token_hash", tokenHash(token)).is("revoked_at", null).maybeSingle();
  if (result.error) throw new WorkerError(503, "Worker authentication is temporarily unavailable.");
  if (!result.data) throw new WorkerError(401, "Invalid or revoked worker token.");
  return { db, token: result.data };
}
const noStore = { "Cache-Control": "private, no-store" };
async function jsonBody(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new WorkerError(415, "Send application/json.");
  if (!request.body) throw new WorkerError(400, "Missing JSON body.");
  const reader = request.body.getReader();
  const decoder = new TextDecoder(); let text = "", size = 0;
  while (true) {
    const { value, done } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > 65536) { await reader.cancel(); throw new WorkerError(413, "JSON exceeds 64 KiB."); }
    text += decoder.decode(value, { stream: true });
  }
  return JSON.parse(text + decoder.decode()) as unknown;
}
const claimedJob = z.object({
  job_id: z.string().uuid(), attempt_id: z.string().uuid(), kind: z.literal("tts"), priority: z.enum(["now", "preload"]),
  episode_id: z.string().uuid(), title: z.string(), created_at: z.string(), voice: z.string(), speed: z.coerce.number(),
  script: z.string(), storage_path: z.string(), lease_token: z.string(), lease_expires_at: z.string(), deadline_at: z.string(),
});
const claimedResponse = z.object({ jobs: z.array(claimedJob), next_poll_seconds: z.number() });

export async function handleWorker(request: Request, action: WorkerAction) {
  try {
    const { db, token } = await authenticate(request);
    const data = workerRequests[action].parse(await jsonBody(request));
    const secret = process.env["RMW_UPLOAD_SIGNING_KEY"];
    if (action === "claim" && !secret) throw new WorkerError(503, "Audio uploads are not configured.");
    if (action === "complete" || action === "fail") {
      const items = "items" in data ? data.items : [];
      const results: Json[] = [];
      // Keep object metadata checks bounded and sequential, not ten parallel fetches.
      for (const raw of items) {
        const parsed = (action === "complete" ? completionItem : failureItem).safeParse(raw);
        if (!parsed.success) {
          const id = z.object({ job_id: z.string().uuid() }).safeParse(raw);
          results.push({ job_id: id.success ? id.data.job_id : null, status: "invalid" });
          continue;
        }
        let item: Json = { ...parsed.data };
        if (action === "complete" && "storage_path" in parsed.data) {
          const row = await db.from("audio_jobs").select("storage_path,voice").eq("id", parsed.data.job_id).eq("user_id", token.user_id).maybeSingle();
          if (row.error) throw new WorkerError(503, "Job verification is temporarily unavailable.");
          let bytes = 0;
          if (row.data?.storage_path === parsed.data.storage_path && row.data.voice === parsed.data.voice) {
            const info = await db.storage.from("radio-audio").info(parsed.data.storage_path);
            if (info.error && !["400", "404"].includes(String("statusCode" in info.error ? info.error.statusCode : "")))
              throw new WorkerError(503, "File verification is temporarily unavailable; retry this completion with the same key.");
            if (!info.error && info.data && info.data.contentType === "audio/mpeg" && info.data.size === parsed.data.bytes && info.data.size <= MAX_AUDIO_BYTES) bytes = info.data.size;
          }
          item = { ...parsed.data, verified_bytes: bytes };
        }
        const result = await db.rpc("worker_operate", { p_token: token.id, p_action: action, p_data: { items: [item] } });
        if (result.error) throw new WorkerError(503, "Job update is temporarily unavailable; retry with the same idempotency key.");
        const parsedResult = z.object({ results: z.array(z.object({ job_id: z.string(), status: z.string() })) }).parse(result.data);
        results.push(...parsedResult.results);
      }
      return Response.json({ version: "v1", results }, { headers: noStore });
    }
    const result = await db.rpc("worker_operate", { p_token: token.id, p_action: action, p_data: data as Json });
    if (result.error) throw new WorkerError(503, "Worker operation is temporarily unavailable.");
    if (action === "claim") {
      const response = claimedResponse.parse(result.data);
      const base = new URL(request.url).origin;
      const jobs = response.jobs.map(j => {
        const expires = Math.floor((Date.parse(j.deadline_at) + 30 * 60_000) / 1000);
        const url = new URL(`${base}/api/public/ai-worker/v1/upload/${j.job_id}/${j.attempt_id}`);
        url.searchParams.set("expires", String(expires));
        url.searchParams.set("signature", uploadSignature(secret!, token.user_id, j.job_id, j.attempt_id, expires));
        return {
          job_id: j.job_id, attempt_id: j.attempt_id, kind: j.kind, priority: j.priority,
          episode_id: j.episode_id, title: j.title, created_at: j.created_at, lease_token: j.lease_token,
          input: { voice: j.voice, speed: j.speed, segments: spokenSegments(j.script), format: "mp3", bitrate_kbps: 64 },
          upload: { url: url.toString(), method: "PUT", storage_path: j.storage_path, content_type: "audio/mpeg", expires_at: new Date(expires * 1000).toISOString() },
          lease_expires_at: j.lease_expires_at, deadline_at: j.deadline_at,
        };
      });
      return Response.json({ version: "v1", jobs, next_poll_seconds: response.next_poll_seconds }, { headers: noStore });
    }
    const payload = z.record(z.string(), z.unknown()).parse(result.data);
    return Response.json({ version: "v1", ...payload }, { headers: noStore });
  } catch (error) { return workerError(error); }
}
function workerError(error: unknown) {
  const status = error instanceof WorkerError ? error.status : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 500;
  // Never log bodies, Authorization, signed upload URLs, or private scripts.
  if (status >= 500) console.error("Home worker request failed", { status });
  return Response.json({ version: "v1", ok: false, error: error instanceof WorkerError ? error.message : status === 400 ? "Invalid request." : "Worker operation failed." }, { status, headers: noStore });
}

export async function handleWorkerUpload(request: Request, jobId: string, attemptId: string) {
  try {
    const { db, token } = await authenticate(request);
    z.string().uuid().parse(jobId); z.string().uuid().parse(attemptId);
    const url = new URL(request.url);
    const expires = z.coerce.number().int().positive().parse(url.searchParams.get("expires"));
    const secret = process.env["RMW_UPLOAD_SIGNING_KEY"];
    if (!secret || expires * 1000 <= Date.now() || !validSignature(url.searchParams.get("signature") ?? "", uploadSignature(secret, token.user_id, jobId, attemptId, expires))) throw new WorkerError(403, "Upload signature is invalid or expired.");
    const row = await db.from("audio_jobs").select("state,attempt_id,deadline_at,storage_path,worker_token_id").eq("id", jobId).eq("user_id", token.user_id).maybeSingle();
    if (row.error) throw new WorkerError(503, "Job verification is temporarily unavailable.");
    const j = row.data;
    if (!j || j.attempt_id !== attemptId || j.state !== "leased" || j.worker_token_id !== token.id || !j.deadline_at || !j.storage_path || Math.floor((Date.parse(j.deadline_at) + 30 * 60_000) / 1000) !== expires) throw new WorkerError(409, "Upload attempt is stale.");
    if (request.headers.get("content-type") !== "audio/mpeg") throw new WorkerError(415, "Send raw MP3 bytes as audio/mpeg.");
    const size = Number(request.headers.get("content-length"));
    if (size && (size < 1024 || size > MAX_AUDIO_BYTES)) throw new WorkerError(413, "MP3 must be between 1 KiB and 25 MiB.");
    if (!request.body) throw new WorkerError(400, "Missing MP3 body.");
    let received = 0;
    const stream = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > MAX_AUDIO_BYTES) throw new Error("Upload too large");
        controller.enqueue(chunk);
      },
      flush() { if (received < 1024) throw new Error("Upload too small"); },
    }));
    const uploaded = await db.storage.from("radio-audio").upload(j.storage_path, stream, { contentType: "audio/mpeg", upsert: false, duplex: "half" });
    if (uploaded.error) {
      // Retrying the same signed PUT never overwrites an already stored recording.
      const existing = await db.storage.from("radio-audio").info(j.storage_path);
      if (existing.data && !existing.error && (existing.data.size ?? 0) >= 1024)
        return Response.json({ version: "v1", ok: true, duplicate: true, storage_path: j.storage_path, bytes: existing.data.size }, { headers: noStore });
      throw new WorkerError(received > MAX_AUDIO_BYTES || received < 1024 ? 413 : 503, "Upload was not accepted; retry this upload while its attempt is current.");
    }
    return Response.json({ version: "v1", ok: true, storage_path: j.storage_path, bytes: received }, { headers: noStore });
  } catch (error) { return workerError(error); }
}