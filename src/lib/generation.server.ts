import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { spokenSegments } from "./worker";
/** A request ID was reused with a different title, script, station or privacy. */
export class NarrationRequestReused extends Error {}
/**
 * Saves a final script and queues it for the home PC. The web calls it as the signed-in owner.
 * A verified linked device passes `service` with the privileged client; its request ID makes a retry return the first episode.
 */
export async function createNarration(
  db: SupabaseClient<Database>,
  userId: string,
  input: {
    title: string;
    script: string;
    stationId: string;
    privacy: "general" | "personal" | "confidential";
  },
  service?: { requestId?: string },
) {
  if (!spokenSegments(input.script).some(s => s.text.length >= 20))
    return { ok: false as const, message: "Add at least 20 characters of spoken text to your script." };
  const script = { p_title: input.title, p_script: input.script, p_station: input.stationId, p_privacy: input.privacy };
  const result = service
    ? await db.rpc("worker_finalize_script_internal", { u: userId, ...script, ...(service.requestId ? { p_request: service.requestId } : {}) })
    : await db.rpc("worker_finalize_script", script);
  if (result.error?.code === "RM409") throw new NarrationRequestReused("This request was already used for a different episode.");
  if (result.error) throw new Error("Your episode could not be queued. Your script is still here.");
  return { ok: true as const, episodeId: result.data, message: "Your script is saved and waiting for your home PC. Open your library to Play now." };
}
