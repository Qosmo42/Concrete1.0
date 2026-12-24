import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hasRadioOwnerAccess } from "@/lib/radio-access";

describe("Single-owner access", () => {
  it("allows only an affirmative server-verified owner result", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const db = { rpc } as unknown as SupabaseClient<Database>;
    expect(await hasRadioOwnerAccess(db)).toBe(true);
    expect(rpc).toHaveBeenCalledWith("is_radio_owner");
  });
  it("rejects another signed-in account", async () => {
    const db = { rpc: vi.fn().mockResolvedValue({ data: false, error: null }) } as unknown as SupabaseClient<Database>;
    expect(await hasRadioOwnerAccess(db)).toBe(false);
  });
  it("fails closed if verification is unavailable", async () => {
    const db = { rpc: vi.fn().mockResolvedValue({ data: true, error: { message: "Unavailable" } }) } as unknown as SupabaseClient<Database>;
    expect(await hasRadioOwnerAccess(db)).toBe(false);
  });
  it("claims ownership only through the verified server operation", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    const db = { rpc } as unknown as SupabaseClient<Database>;
    expect(await hasRadioOwnerAccess(db, true)).toBe(false);
    expect(rpc).toHaveBeenCalledWith("claim_radio_owner");
  });
});