import { createClient, type Session } from "@supabase/supabase-js";

const getSupabaseUrl = (): string => {
  try {
    if (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPABASE_URL) {
      return String(import.meta.env.VITE_SUPABASE_URL);
    }
  } catch {}
  try {
    if (typeof process !== "undefined" && process?.env?.VITE_SUPABASE_URL) {
      return String(process.env.VITE_SUPABASE_URL);
    }
  } catch {}
  return "";
};

const getSupabaseKey = (): string => {
  try {
    if (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY) {
      return String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
    }
  } catch {}
  try {
    if (typeof process !== "undefined" && process?.env?.VITE_SUPABASE_PUBLISHABLE_KEY) {
      return String(process.env.VITE_SUPABASE_PUBLISHABLE_KEY);
    }
  } catch {}
  return "";
};

const supabaseUrl = getSupabaseUrl().trim();
const supabaseAnonKey = getSupabaseKey().trim();

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Supabase n’est pas configuré. Renseignez VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY.",
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const SESSION_REQUIRED_MESSAGE =
  "Votre connexion n’est plus active. Reconnectez-vous pour continuer.";
export const SESSION_EXPIRED_MESSAGE = "Votre session a expiré. Reconnectez-vous pour continuer.";

export const isActiveSupabaseSession = (session: Session | null): session is Session =>
  Boolean(
    session?.user?.id &&
    session.access_token &&
    (!session.expires_at || session.expires_at > Math.floor(Date.now() / 1000)),
  );

export async function requireActiveSupabaseSession(): Promise<Session> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    console.error("Session check failed:", error);
    throw new Error("Impossible de vérifier votre connexion. Réessayez dans quelques instants.");
  }

  if (!session?.user?.id || !session.access_token) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    throw new Error(SESSION_REQUIRED_MESSAGE);
  }

  if (!isActiveSupabaseSession(session)) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    throw new Error(SESSION_EXPIRED_MESSAGE);
  }

  return session;
}
