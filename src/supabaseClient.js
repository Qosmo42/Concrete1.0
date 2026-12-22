import { createClient } from "@supabase/supabase-js";

// Paste your Supabase Project URL below
const SUPABASE_URL = "https://zwshobwvvkgoklrvjlvs.supabase.co";

// Paste your Supabase Public (Publishable / Anon) Key below
const SUPABASE_PUBLIC_KEY = "sb_publishable_WgBywh0nilHGZJnSRQpVSg_LGzv1UlQ";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
