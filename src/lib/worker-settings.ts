// Client-safe rules for the Home worker panel in Settings, shared by the web and the phone.
import { z } from "zod";
export const workerPreloadChoices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const workerPreferenceInput = z.object({
  worker_paused: z.boolean(),
  worker_preload_count: z.number().int().refine(n => workerPreloadChoices.some(c => c === n)),
}).strict().partial().refine(v => Object.keys(v).length > 0);
export type WorkerPreference = z.infer<typeof workerPreferenceInput>;
/** The panel's two status lines. `heartbeat` is the already formatted last check-in, or null when there is none. */
export function workerStatusText(hasToken: boolean, heartbeat: string | null) {
  return { title: hasToken ? "Worker token active" : "No worker token yet", detail: heartbeat ? `Last heartbeat: ${heartbeat}` : "Home PC has not checked in yet." };
}
