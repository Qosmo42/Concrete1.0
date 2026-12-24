import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";

export async function hasRadioOwnerAccess(db: SupabaseClient<Database>, claim = false) {
  const result = await db.rpc(claim ? "claim_radio_owner" : "is_radio_owner");
  return !result.error && result.data === true;
}

export async function resolveRadioOwner() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return await hasRadioOwnerAccess(supabase, true) ? data.user : null;
}