import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { z } from "zod";

export const Route = createFileRoute("/api/public/jobs/podcast-refresh")({
  server: { handlers: { POST: async ({ request }) => {
    const authFailure = await authenticateCronRequest(request);
    if (authFailure) return authFailure;
    try { z.object({}).strict().parse(await request.json()); }
    catch { return Response.json({ ok: false }, { status: 400 }); }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { launchDailyPodcastRefresh } = await import("@/lib/podcast-refresh.server");
    try {
      return Response.json(await launchDailyPodcastRefresh(supabaseAdmin), { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      console.error("Daily podcast check unavailable");
      return Response.json({ ok: false }, { status: 500 });
    }
  } } },
});