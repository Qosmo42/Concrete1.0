import { describe, expect, it, vi } from "vitest";
import { candidateInput } from "@/lib/music";
import { editMusicCandidate } from "@/lib/music.functions";

// Exercise the real handler's write rules; transport/auth middleware are not invoked in this unit test.
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
  return builder;
} }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/lib/radio-access-middleware", () => ({ requireRadioOwner: {} }));

describe("edited music provenance", () => {
  for (const origin of ["spotify_library", "csv_import"]) {
    it(`keeps the authoritative ${origin} retention boundary despite caller source input`, async () => {
      const owner = "00000000-0000-4000-8000-000000000001";
      const id = "00000000-0000-4000-8000-000000000002";
      const update = vi.fn(); const eq = vi.fn();
      const q = { select: () => q, update: (fields: unknown) => { update(fields); return q; }, eq: (...args: unknown[]) => { eq(...args); return q; }, single: async () => ({ data: { id, source: origin, source_id: "original-provider-id" }, error: null }), maybeSingle: async () => ({ data: { id, source: origin, source_id: "original-provider-id" }, error: null }) };
      const data = { ...candidateInput.parse({ title: "Edited fixture song", artist: "Fixture artist", source: "user_input" }), id };
      const handle = editMusicCandidate as unknown as (input: unknown) => Promise<unknown>;
      await handle({ context: { supabase: { from: () => q }, userId: owner }, data });
      expect(update).toHaveBeenCalledWith(expect.objectContaining({
        source: origin === "spotify_library" ? "spotify_library" : "user_input",
        source_id: origin === "spotify_library" ? "original-provider-id" : null,
        spotify_id: null, resolution_status: "unresolved",
      }));
      expect(eq).toHaveBeenCalledWith("user_id", owner);
      expect(eq).toHaveBeenCalledWith("id", id);
    });
  }
});