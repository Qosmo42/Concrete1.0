// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { editClip, deleteClip } from "@/lib/listening-clips.server";
import { removePodcastSubscription, refreshPodcastSubscription, podcastInboxRows, PodcastNotFound } from "@/lib/podcast-player.server";

const owner = "00000000-0000-4000-8000-000000000001", id = "00000000-0000-4000-8000-000000000002";
function fake(result: unknown) {
  const filters: [string, unknown][] = []; const ops: string[] = [];
  const q: Record<string, unknown> = { then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve) };
  for (const key of ["select", "update", "delete", "order", "range", "not", "maybeSingle"]) q[key] = (...args: unknown[]) => { ops.push(key); void args; return q; };
  q["eq"] = (k: string, v: unknown) => { filters.push([k, v]); return q; };
  const from = vi.fn(() => q);
  return { db: { from } as unknown as SupabaseClient<Database>, filters, ops, from };
}
describe("Helpers shared by the web app and the Android listener", () => {
  it("scope clip edits and deletes to the given owner", async () => {
    const edit = fake({ data: null, error: null }); expect(await editClip(edit.db, owner, id, { note: "n" })).toBeNull();
    expect(edit.filters).toEqual([["id", id], ["user_id", owner]]);
    const remove = fake({ data: null, error: null }); await deleteClip(remove.db, owner, id);
    expect(remove.from).toHaveBeenCalledWith("listening_clips"); expect(remove.filters).toEqual([["id", id], ["user_id", owner]]);
  });
  it("scope subscription removal, refresh and inbox reads to the given owner", async () => {
    const remove = fake({ data: null, error: null }); await removePodcastSubscription(remove.db, owner, id); expect(remove.filters).toEqual([["id", id], ["user_id", owner]]);
    const missing = fake({ data: null, error: null });
    await expect(refreshPodcastSubscription(missing.db, owner, id)).rejects.toBeInstanceOf(PodcastNotFound); expect(missing.filters).toEqual([["id", id], ["user_id", owner]]);
    const inbox = fake({ data: [], error: null, count: 0 }); expect(await podcastInboxRows(inbox.db, owner, { state: "new", page: 0 })).toEqual({ rows: [], count: 0 });
    expect(inbox.filters).toEqual([["user_id", owner], ["inbox_state", "new"]]);
  });
});
