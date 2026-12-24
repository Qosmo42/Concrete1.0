/**
 * Turns API/database errors into messages that are safe to show users.
 * Raw Postgres errors can reveal table, column and constraint names, which helps an
 * attacker map the schema, so they are logged (in development only) instead of shown.
 */
interface ErrorLike {
  name?: string
  code?: string
  message?: string
  status?: number
}

const DB_MESSAGES: Record<string, string> = {
  '42501': "You don't have permission to do that.",
  '23505': 'That already exists.',
  '23503': 'That item is still in use or no longer exists.',
  '23514': 'Some of the values are invalid.',
  '22001': 'One of the values is too long.',
  '22P02': 'Some of the values are invalid.',
  P0002: 'Not found.',
  PGRST116: 'Not found.',
  PGRST301: 'Your session has expired. Please sign in again.',
}

export function friendlyError(error: unknown): string {
  if (import.meta.env.DEV) console.error(error)
  if (!error || typeof error !== 'object') return 'Something went wrong. Please try again.'
  const e = error as ErrorLike

  if (e.name === 'TypeError' && /fetch|network|load failed/i.test(e.message ?? '')) {
    return "Can't reach the server. Check your connection and try again."
  }
  // Supabase Auth errors (wrong password, weak password, rate limit...) are written for users.
  if (typeof e.name === 'string' && e.name.startsWith('Auth') && e.message) {
    return e.message
  }
  if (e.code && DB_MESSAGES[e.code]) return DB_MESSAGES[e.code]
  // Errors we create ourselves in the app (validation) are safe to show.
  if (e.name === 'Error' && e.message && !e.code) return e.message
  return 'Something went wrong. Please try again.'
}
