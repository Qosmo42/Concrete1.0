import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
// Hourly background pass so stations are prepared and sent to the home PC without opening the app.
export const Route = createFileRoute("/api/public/jobs/station-readiness")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const owner = await supabaseAdmin
          .from("user_roles")
          .select("user_id")
          .eq("role", "source_owner")
          .maybeSingle();
        if (owner.error || !owner.data)
          return Response.json(
            { ok: true, skipped: true },
            { headers: { "Cache-Control": "private, no-store" } },
          );
        const { ensureStationsReady } = await import("@/lib/station-programs.server");
        const userId = owner.data.user_id;
        const work = (async () => {
          const result = await ensureStationsReady(supabaseAdmin, userId, true).catch(() => {
            console.error("Background station readiness unavailable");
            return { filled: [] as string[] };
          });
          const { preparePreferredDrives } = await import("@/lib/radio-preparation.server");
          await preparePreferredDrives(supabaseAdmin, userId).catch(() =>
            console.error("Background drive preparation unavailable"),
          );
          await (await import("@/lib/music.server")).refreshScheduledMusic(supabaseAdmin,userId).catch(() => console.error("Background music refresh unavailable"));
          await (await import("@/lib/music-discovery.server")).discoverNewMusic(supabaseAdmin, userId).catch((e) => console.error("Background music discovery unavailable", { code: e instanceof Error ? e.message.slice(0, 40) : "unknown" }));
          return result;
        })();
        let keepAlive: ((p: Promise<unknown>) => void) | undefined;
        const runtimeBuiltin = "cloudflare:workers";
        try {
          keepAlive = (
            (await import(/* @vite-ignore */ runtimeBuiltin)) as typeof import("cloudflare:workers")
          ).waitUntil;
        } catch {
          /* dev */
        }
        if (keepAlive) {
          keepAlive(work);
          return Response.json(
            { ok: true, accepted: true },
            { status: 202, headers: { "Cache-Control": "private, no-store" } },
          );
        }
        return Response.json(
          { ok: true, ...(await work) },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      },
    },
  },
});
