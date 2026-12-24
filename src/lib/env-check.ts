/**
 * Reads and validates the two public settings the frontend needs.
 *
 * SECURITY: everything in a `VITE_*` variable is bundled into the app and can be read by
 * anyone who downloads it. Only the Supabase URL and the *publishable* (or legacy anon)
 * key belong here. A secret / service_role key bypasses all Row Level Security, so this
 * module refuses to start if one is supplied by mistake.
 */
export interface AppEnv {
  supabaseUrl: string
  supabaseKey: string
}

type RawEnv = Record<string, string | undefined>

function decodeJwtRole(key: string): string | undefined {
  const parts = key.split('.')
  if (parts.length !== 3) return undefined
  try {
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    return (JSON.parse(json) as { role?: string }).role
  } catch {
    return undefined
  }
}

export function parseEnv(raw: RawEnv): AppEnv {
  const supabaseUrl = raw.VITE_SUPABASE_URL?.trim()
  const supabaseKey = raw.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. ' +
        'For local development run `npm run db:start` then `npm run env:local`. ' +
        'For a hosted project see docs/supabase-cloud.md.',
    )
  }

  let url: URL
  try {
    url = new URL(supabaseUrl)
  } catch {
    throw new Error(`VITE_SUPABASE_URL is not a valid URL: ${supabaseUrl}`)
  }
  const isLocal = ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
    throw new Error(
      'VITE_SUPABASE_URL must use https:// (plain http is only allowed for localhost).',
    )
  }

  if (supabaseKey.startsWith('sb_secret_') || decodeJwtRole(supabaseKey) === 'service_role') {
    throw new Error(
      'VITE_SUPABASE_PUBLISHABLE_KEY is a SECRET key. Never ship it in the frontend: it bypasses ' +
        'all security rules. Use the publishable (sb_publishable_...) or anon key instead, and ' +
        'rotate the secret key if this build was ever shared.',
    )
  }

  return { supabaseUrl: url.origin, supabaseKey }
}

export type EnvCheck =
  { ok: true; env: AppEnv } | { ok: false; kind: 'missing' | 'invalid' | 'secret'; message: string }

/** Non-throwing version used at startup to decide between the app and the setup screen. */
export function checkEnv(raw: RawEnv): EnvCheck {
  try {
    return { ok: true, env: parseEnv(raw) }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    const kind = message.includes('SECRET')
      ? 'secret'
      : message.startsWith('Missing')
        ? 'missing'
        : 'invalid'
    return { ok: false, kind, message }
  }
}
