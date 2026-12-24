// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { morningWindow } from "@/lib/morning-programming";
const mock = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock("@/lib/daily-mix.server", () => ({ prepareDailyMix: mock.prepare }));
// Keep scheduling unit checks isolated from connected source reads and audio imports.
vi.mock("@/lib/station-programs.server", () => ({
  prepareStationProgram: vi.fn(async () => ({ episodeId: null })),
  ensureStationsReady: vi.fn(async () => ({ filled: [] })),
}));
vi.mock("@/lib/radio-preparation.server", () => ({ preparePreferredDrives: vi.fn(async () => ({ prepared: 1 })) }));
vi.mock("@/lib/chapter-walk.server", () => ({ prepareChapterWalkLineup: vi.fn(async () => []) }));
import { prepareScheduledMorning } from "@/lib/morning-programming.server";
function fixture(allowed = true, owner = "owner") {
  const rpc = vi.fn(async (name: string, _args: Record<string, unknown>) => ({ data: name === "morning_claim" ? allowed : true, error: null }));
  const single = vi.fn(async () => ({ data: owner ? { user_id: owner } : null, error: null }));
  const from = vi.fn(() => { const q = { select: () => q, eq: () => q, single }; return q; });
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, rpc, from };
}
beforeEach(() => { mock.prepare.mockReset(); mock.prepare.mockResolvedValue({ episodeIds: ["episode"], warnings: [] }); });
describe("Automatic 4 a.m. programming", () => {
  it("starts at 4 a.m. Eastern in winter and summer, never at the wrong UTC candidate", () => {
    expect(morningWindow(new Date("2026-12-07T09:00:00Z"))).toEqual({ due: true, day: "2026-12-07" });
    expect(morningWindow(new Date("2026-07-07T08:00:00Z"))).toEqual({ due: true, day: "2026-07-07" });
    expect(morningWindow(new Date("2026-12-07T08:00:00Z")).due).toBe(false);
    expect(morningWindow(new Date("2026-07-07T09:00:00Z")).due).toBe(false);
    expect(morningWindow(new Date("2026-12-07T09:15:00Z")).due).toBe(true);
    expect(morningWindow(new Date("2026-03-08T08:00:00Z")).due).toBe(true);
    expect(morningWindow(new Date("2026-11-01T09:00:00Z")).due).toBe(true);
  });
  it("does no database or source work outside the Eastern preparation window", async () => {
    const f = fixture();
    expect(await prepareScheduledMorning(f.db, new Date("2026-12-07T08:00:00Z"))).toEqual({ ok: true, skipped: true });
    expect(f.from).not.toHaveBeenCalled();expect(mock.prepare).not.toHaveBeenCalled();
  });
  it("resolves the pinned owner, claims at most three source tasks, and uses no user session", async () => {
    const f = fixture();await prepareScheduledMorning(f.db,new Date("2026-12-07T09:00:00Z"));
    expect(f.from).toHaveBeenCalledWith("user_roles");
    expect(mock.prepare).toHaveBeenCalledTimes(1);
    expect(mock.prepare).toHaveBeenCalledWith(f.db,"owner",{ day:"2026-12-07" });
    for (const source of ["calendar","weather","technology"]) {
      expect(f.rpc).toHaveBeenCalledWith("morning_claim",expect.objectContaining({ p_owner:"owner",p_day:"2026-12-07",p_source:source }));
      expect(f.rpc).toHaveBeenCalledWith("morning_finish",expect.objectContaining({ p_owner:"owner",p_episode:"episode",p_source:source }));
    }
  });
  it("skips completed or leased tasks instead of duplicating work",async () => {
    const f=fixture(false);await prepareScheduledMorning(f.db,new Date("2026-12-07T09:00:00Z"));
    expect(mock.prepare).not.toHaveBeenCalled();
    expect(f.rpc.mock.calls.every(([name])=>name==="morning_claim")).toBe(true);
  });
  it("fails closed without a pinned owner",async () => {
    const f=fixture(true,"");await expect(prepareScheduledMorning(f.db,new Date("2026-12-07T09:00:00Z"))).rejects.toThrow("owner is unavailable");
    expect(mock.prepare).not.toHaveBeenCalled();expect(f.rpc).not.toHaveBeenCalled();
  });
  it("records source failure without fabricated episodes or provider details",async () => {
    mock.prepare.mockResolvedValue({ episodeIds:[],warnings:["private upstream body"] });
    const f=fixture();expect((await prepareScheduledMorning(f.db,new Date("2026-12-07T09:00:00Z"))).ok).toBe(false);
    for(const [name,args] of f.rpc.mock.calls) if(name==="morning_finish") {expect(args).not.toHaveProperty("p_episode");expect(JSON.stringify(args)).not.toContain("private");}
  });
});
