import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireRadioOwner } from "./radio-access-middleware";
import { workerPreferenceInput } from "./worker-settings";

export const createWorkerToken = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).handler(async ({ context }) => {
  const { mintWorkerToken, tokenHash } = await import("./worker.server");
  const token = mintWorkerToken();
  const result = await context.supabase.rpc("worker_token_manage", { p_action: "create", p_hash: tokenHash(token) });
  if (result.error) throw new Error("Your worker token could not be created.");
  return { token };
});
export const revokeWorkerToken = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).handler(async ({ context }) => {
  const result = await context.supabase.rpc("worker_token_manage", { p_action: "revoke" });
  if (result.error) throw new Error("Your worker token could not be revoked.");
  return { ok: true };
});
export const enqueueWorkerEpisode = createServerFn({ method: "POST" }).middleware([requireRadioOwner])
  .inputValidator(z.object({ episodeId: z.string().uuid(), priority: z.enum(["now", "preload"]), remake: z.boolean().default(false) }))
  .handler(async ({ data, context }) => {
    const episode = await context.supabase.from("episodes").select("audio_status,audio_path").eq("id", data.episodeId).single();
    if (episode.error) throw new Error("This episode is not available to your account.");
    const result = await context.supabase.rpc("worker_enqueue", { p_episode: data.episodeId, p_priority: data.priority, p_remake: data.remake || (episode.data.audio_status === "failed" && !episode.data.audio_path) });
    if (result.error) throw new Error("This episode could not be queued for your home PC.");
    return { ok: true, jobId: result.data };
  });
export const saveWorkerSettings = createServerFn({ method: "POST" }).middleware([requireRadioOwner])
  .inputValidator(workerPreferenceInput)
  .handler(async ({ data, context }) => {
    const { saveWorkerPreference } = await import("./worker-settings.server");
    await saveWorkerPreference(context.supabase, context.userId, data);
    return { ok: true };
  });
