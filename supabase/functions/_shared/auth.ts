import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export interface AuthContext {
  supabase: SupabaseClient;
  user: User;
}

/**
 * Creates a user-scoped Supabase client using the caller's Bearer JWT so
 * Postgres Row Level Security (RLS) is strictly enforced on every operation.
 */
export async function requireAuthenticatedClient(req: Request): Promise<AuthContext> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey =
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ||
    Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !anonKey) {
    throw new HttpError('Server authentication configuration is incomplete.', 500);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new HttpError('Please sign in to continue.', 401);
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new HttpError('Your session is invalid or has expired. Please sign in again.', 401);
  }

  return { supabase, user: data.user };
}

export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export function isValidUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}
