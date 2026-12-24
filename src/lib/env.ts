import { parseEnv, type AppEnv } from './env-check'

export type { AppEnv } from './env-check'

/**
 * Only import this (directly or via `@/lib/supabase`) from code that runs after main.tsx has
 * confirmed `checkEnv(...).ok`. Everything else (welcome/setup screen) must not import it.
 */
export const env: AppEnv = parseEnv(import.meta.env as Record<string, string | undefined>)
