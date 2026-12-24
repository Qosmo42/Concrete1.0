import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { profilePreferencesPatch, type ProfilePreferencesPatch } from "./profile";
type Db = SupabaseClient<Database>;
/** The three "Your profile" fields, always scoped to the given owner. */
export async function readProfilePreferences(db: Db, userId: string) {
  const row = await db.from("profiles").select("display_name,interests,spanish_level").eq("id", userId).maybeSingle();
  if (row.error || !row.data) throw new Error("Your preferences could not be loaded.");
  return row.data;
}
/** What the web's Save preferences does: only the supplied fields change, and only on the owner's row. */
export async function saveProfilePreferences(db: Db, userId: string, input: ProfilePreferencesPatch) {
  const change = profilePreferencesPatch.parse(input);
  const saved = await db.from("profiles").update({
    ...(change.display_name !== undefined ? { display_name: change.display_name } : {}),
    ...(change.interests !== undefined ? { interests: change.interests } : {}),
    ...(change.spanish_level !== undefined ? { spanish_level: change.spanish_level } : {}),
  }).eq("id", userId);
  if (saved.error) throw new Error("Your preferences could not be saved.");
}
