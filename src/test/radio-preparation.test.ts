// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { preparePreferredDrives } from "@/lib/radio-preparation.server";
const mock = vi.hoisted(() => ({ build: vi.fn() }));
vi.mock("@/lib/drive.server", () => ({ buildOwnerDrive: mock.build }));
function fixture(minutes = [20], paused = false) {
  const from = vi.fn((table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      single: async () => ({ data: { worker_paused: paused }, error: null }),
      maybeSingle: async () => ({ data: { minutes }, error: null }),
    };
    return q;
  });
  return { db: { from } as unknown as SupabaseClient<Database>, from };
}
beforeEach(() => {
  mock.build.mockReset();
  mock.build.mockResolvedValue({ program_episode_id: "recording" });
});
describe("automatic drive preparation", () => {
  it("prepares chosen lengths once as preload without touching playback or queue", async () => {
    const f = fixture([20, 30]);
    expect(await preparePreferredDrives(f.db, "owner")).toEqual({ prepared: 2, paused: false });
    expect(mock.build).toHaveBeenCalledTimes(2);
    expect(mock.build).toHaveBeenCalledWith(
      f.db,
      "owner",
      { minutes: 30, mode: "Daily Mix" },
      { service: true, background: true },
    );
    expect(f.from.mock.calls.map(([table]) => table)).toEqual([
      "profiles",
      "radio_preparation_preferences",
    ]);
  });
  it("respects the home-PC pause before any generation or job requests", async () => {
    const f = fixture([20], true);
    expect(await preparePreferredDrives(f.db, "owner")).toEqual({ prepared: 0, paused: true });
    expect(mock.build).not.toHaveBeenCalled();
  });
  it("bounds and deduplicates automatic inventory", async () => {
    await preparePreferredDrives(fixture([20, 20, 30, 45, 60, 90]).db, "owner");
    expect(mock.build).toHaveBeenCalledTimes(4);
  });
});
