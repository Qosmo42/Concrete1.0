import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/public/jobs/podcast-refresh-feed")({
  server: { handlers: { POST: async ({ request }) => {
    const token = /^Bearer (prf_[0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) return Response.json({ ok: false }, { status: 401 });
    let id: string;
    try { id = z.object({ id: z.string().uuid() }).strict().parse(await request.json()).id; }
    catch { return Response.json({ ok: false }, { status: 400 }); }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { claimPodcastRefresh, finishPodcastRefresh } = await import("@/lib/podcast-refresh.server");
    try {
      const task = await claimPodcastRefresh(supabaseAdmin, id, token);
      if (!task) return Response.json({ ok: false }, { status: 401 });
      // One feed per invocation keeps the 20-second reader deadline plus bounded
      // import within the background window, regardless of subscription count.
      let keepAlive: ((promise: Promise<unknown>) => void) | undefined;
      const runtimeBuiltin = "cloudflare:workers";
      try { keepAlive = (await import(/* @vite-ignore */ runtimeBuiltin) as typeof import("cloudflare:workers")).waitUntil; } catch { /* Await work in Node development. */ }
      const work = finishPodcastRefresh(supabaseAdmin, task).catch(() => { console.error("Podcast check completion unavailable"); return { ok: false }; });
      if (keepAlive) {
        keepAlive(work);
        return Response.json({ ok: true, accepted: true }, { status: 202, headers: { "Cache-Control": "private, no-store" } });
      }
      return Response.json(await work, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      console.error("Podcast check task unavailable");
      return Response.json({ ok: false }, { status: 500 });
    }
  } } },
});