import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
export const Route = createFileRoute("/api/public/jobs/voice-note-delivery")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request); if (failure) return failure;
    const { retryPendingVoiceNotes } = await import("@/lib/mickeynotes-delivery.server");
    try { return Response.json(await retryPendingVoiceNotes(), { headers: { "Cache-Control": "private, no-store" } }); }
    catch { return Response.json({ ok: false, error: "Retry batch unavailable." }, { status: 503 }); }
  } } },
});
