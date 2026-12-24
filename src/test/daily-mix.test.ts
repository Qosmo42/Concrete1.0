import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { dailyMixDay, dailyMixEpisodeId, dailyMixSources } from "@/lib/daily-mix";

const sources = vi.hoisted(() => ({ fetch: vi.fn(), owner: vi.fn() }));
vi.mock("@/lib/content-sources.server", () => ({ fetchSource: sources.fetch, requireSourceOwner: sources.owner }));
import { prepareDailyMix } from "@/lib/daily-mix.server";

function database() {
  const rows = new Map<string, Record<string, unknown>>();
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => ({ data: "job", error: null }));
  const db = {
    from: () => ({
      select: () => { let id = ""; const query = { eq: (column: string, value: string) => { if (column === "id") id = value; return query; }, maybeSingle: async () => ({ data: rows.get(id) ?? null, error: null }) }; return query; },
      upsert: async (row: Record<string, unknown>) => { const id = String(row["id"]); if (!rows.has(id)) rows.set(id, row); return { error: null }; },
    }), rpc,
  } as unknown as SupabaseClient<Database>;
  return { db, rows, rpc };
}

beforeEach(() => {
  sources.fetch.mockReset(); sources.owner.mockReset();
  sources.fetch.mockImplementation(async (source: string) => ({ title: source, script: "Real retrieved source facts only.", stationId: "morning", privacy: ["gmail", "calendar"].includes(source) ? "personal" : "general", links: [] }));
});

describe("Real daily mix", () => {
  it("uses calendar, weather, then news", () => {
    expect(dailyMixSources).toEqual(["calendar", "weather", "technology"]);
  });
  it("uses the owner's Eastern calendar date", () => {
    expect(dailyMixDay(new Date("2026-12-07T00:14:00Z"))).toBe("2026-12-06");
  });
  it("deduplicates by owner and day", async () => {
    const id = await dailyMixEpisodeId("owner", "2026-12-06");
    expect(await dailyMixEpisodeId("owner", "2026-12-06")).toBe(id);
    expect(await dailyMixEpisodeId("other", "2026-12-06")).not.toBe(id);
    expect(await dailyMixEpisodeId("owner", "2026-12-07")).not.toBe(id);
  });
  it("saves one combined file in source order and reuses it", async () => {
    const { db, rows, rpc } = database();
    sources.fetch.mockImplementation(async (source: string) => ({ title: source, script: `${source} facts.`, stationId: "morning", privacy: "general", links: [] }));
    const first = await prepareDailyMix(db, "owner");
    const second = await prepareDailyMix(db, "owner");
    expect(first.episodeIds).toHaveLength(1);
    expect(second.episodeIds).toEqual(first.episodeIds);
    expect(rows.size).toBe(1);
    expect(sources.fetch).toHaveBeenCalledTimes(3);
    expect(sources.fetch).toHaveBeenCalledWith("calendar", { headlineLimit: 5, meetingContext: true });
    const row = [...rows.values()][0]!;
    expect(row["transcript"]).toBe("calendar facts.\n\nweather facts.\n\ntechnology facts.");
    expect(row["privacy"]).toBe("personal");
    expect(rpc).toHaveBeenCalledWith("worker_enqueue", expect.objectContaining({ p_priority: "now", p_remake: false }));
  });
  it("queues at the web button's priority for a verified phone owner without a browser session", async () => {
    const { db, rpc } = database();
    const result = await prepareDailyMix(db, "owner", undefined, true);
    expect(result.episodeIds).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("worker_enqueue_internal", { u: "owner", eid: result.episodeIds[0], p_priority: "now", p_remake: false });
    expect(rpc.mock.calls.some(([name]) => name === "worker_enqueue")).toBe(false);
  });
  it("leaves out a failed source without inventing a substitute", async () => {
    const { db, rows } = database();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sources.fetch.mockImplementation(async (source: string) => { if (source === "weather") throw new Error("unavailable"); return { script: `${source} facts.`, stationId: "morning", links: [] }; });
    try {
      const result = await prepareDailyMix(db, "owner");
      expect(result.episodeIds).toHaveLength(1);
      expect(result.warnings).toHaveLength(1);
      expect([...rows.values()][0]!["transcript"]).not.toContain("weather");
      expect(JSON.stringify(log.mock.calls)).not.toContain("unavailable");
    } finally { log.mockRestore(); }
  });
  it("saves nothing when every source fails", async () => {
    const { db, rows } = database();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sources.fetch.mockRejectedValue(new Error("unavailable"));
    try {
      expect((await prepareDailyMix(db, "owner")).episodeIds).toEqual([]);
      expect(rows.size).toBe(0);
    } finally { log.mockRestore(); }
  });
  it("verifies ownership before retrieving personal facts", async () => {
    const { db } = database();
    sources.owner.mockRejectedValue(new Error("owner denied"));
    await expect(prepareDailyMix(db, "other")).rejects.toThrow("owner denied");
    expect(sources.fetch).not.toHaveBeenCalled();
  });
});
it("scheduled preparation uses only service-scoped preload enqueueing", async () => {
  const { db, rpc, rows } = database();
  await prepareDailyMix(db,"owner",{ day:"2026-12-07" });
  expect(rows.size).toBe(1);
  expect(rpc).toHaveBeenCalledWith("worker_enqueue_internal",expect.objectContaining({ u:"owner",p_priority:"preload",p_remake:false }));
  expect(rpc.mock.calls.some(([name])=>name==="worker_enqueue")).toBe(false);
});
