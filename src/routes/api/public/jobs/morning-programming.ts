import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { morningWindow } from "@/lib/morning-programming";
export const Route = createFileRoute("/api/public/jobs/morning-programming")({
  server: { handlers: { POST: async ({ request }) => {
    const authFailure = await authenticateCronRequest(request);
    if (authFailure) return authFailure;
    if (request.headers.get("content-length") && Number(request.headers.get("content-length")) > 100) return Response.json({ ok: false }, { status: 400 });
    try {
      const body: unknown = await request.json();
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length) return Response.json({ ok: false }, { status: 400 });
    } catch { return Response.json({ ok: false }, { status: 400 }); }
    if (!morningWindow().due) return Response.json({ ok: true, skipped: true }, { headers: { "Cache-Control": "private, no-store" } });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { prepareScheduledMorning } = await import("@/lib/morning-programming.server");
    // Register before starting work. Published Workers keep the bounded batch alive after the acknowledgment.
    let keepAlive: ((promise: Promise<unknown>) => void) | undefined;
    const runtimeBuiltin = "cloudflare:workers";
    try { keepAlive = (await import(/* @vite-ignore */ runtimeBuiltin) as typeof import("cloudflare:workers")).waitUntil; } catch { /* Node development has no Workers builtin; await work there. */ }
    const work = prepareScheduledMorning(supabaseAdmin).catch(() => { console.error("Scheduled morning batch unavailable"); return { ok: false }; });
    if (keepAlive) { keepAlive(work); return Response.json({ ok: true, accepted: true }, { status: 202, headers: { "Cache-Control": "private, no-store" } }); }
    return Response.json(await work, { headers: { "Cache-Control": "private, no-store" } });
  } } },
});
