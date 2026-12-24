import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireRadioOwner } from "./radio-access-middleware";
export const pullContentSource = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(z.object({ source: z.enum(["gmail", "calendar", "weather", "technology"]) }))
  .handler(async ({ data, context }) => {
    const { requireSourceOwner, fetchSource } = await import("./content-sources.server");
    try {
      if (data.source === "gmail" || data.source === "calendar")
        await requireSourceOwner(context.supabase, context.userId);
      const draft = await fetchSource(data.source);
      const saved = await context.supabase
        .from("source_drafts")
        .insert({
          user_id: context.userId,
          source: data.source,
          title: draft.title,
          script: draft.script,
          station_id: draft.stationId,
          privacy: draft.privacy,
          source_links: draft.links,
        })
        .select("*")
        .single();
      if (saved.error) throw saved.error;
      return {
        ok: true as const,
        draft: saved.data,
        message: "Source retrieved. Review the script before generating audio.",
      };
    } catch (error) {
      return {
        ok: false as const,
        message: `${data.source}: ${error instanceof Error ? error.message : "Source unavailable."}`,
      };
    }
  });
export const listSourceDrafts = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    const result = await context.supabase
      .from("source_drafts")
      .select("*")
      .order("fetched_at", { ascending: false })
      .limit(12);
    if (result.error) throw result.error;
    return result.data;
  });
export const narrateSourceDraft = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(
    z.object({
      draftId: z.string().uuid(),
      title: z.string().trim().min(1).max(120),
      script: z.string().trim().min(20).max(1800),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await context.supabase
      .from("source_drafts")
      .select("*")
      .eq("id", data.draftId)
      .single();
    if (row.error || !row.data) throw new Error("Source draft is not available to this account.");
    const { createNarration } = await import("./generation.server");
    return createNarration(context.supabase, context.userId, {
      title: data.title,
      script: data.script,
      stationId: row.data.station_id,
      privacy: row.data.privacy === "general" ? "general" : "personal",
    });
  });
