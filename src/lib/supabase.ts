import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { env } from './env'

/**
 * The single Supabase client for the app. Types come from `npm run db:types`, so table
 * and column names are checked at compile time.
 *
 * All authorization happens in Postgres (Row Level Security). Anything the UI hides
 * (e.g. the admin page) must ALSO be enforced by a policy — the UI is not a security boundary.
 */
export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
})

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
export type AppRole = Database['public']['Enums']['app_role']
