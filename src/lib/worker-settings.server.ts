import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { workerPreferenceInput, type WorkerPreference } from "./worker-settings";
/**
 * What the web's Pause / Resume worker and "Upcoming episodes to preload" do: save the preference, then refresh preloads.
 * The web calls it as the signed-in owner; a verified linked device passes `service` with the privileged client.
 */
export async function saveWorkerPreference(db: SupabaseClient<Database>, userId: string, input: WorkerPreference, service = false) {
  const change = workerPreferenceInput.parse(input);
  const saved = await db.from("profiles").update({
    ...(change.worker_paused !== undefined ? { worker_paused: change.worker_paused } : {}),
    ...(change.worker_preload_count !== undefined ? { worker_preload_count: change.worker_preload_count } : {}),
  }).eq("id", userId);
  if (saved.error) throw new Error("Your worker preference could not be saved.");
  const preload = service ? await db.rpc("worker_preload_internal", { u: userId }) : await db.rpc("worker_preload");
  if (preload.error) throw new Error("Your worker preference was saved, but upcoming episodes could not be refreshed.");
}
