import 'server-only'

const SECRET_VARIABLES = ['GOOGLE_GENERATIVE_AI_API_KEY', 'OPENROUTER_API_KEY', 'TRELLO_API_KEY', 'TRELLO_API_TOKEN', 'SESSION_SECRET', 'ADMIN_1_PASSWORD_HASH', 'ADMIN_2_PASSWORD_HASH']

function redactSecrets(value: string) {
  let output = value
  for (const name of SECRET_VARIABLES) {
    const secret = process.env[name]?.trim()
    if (secret) output = output.replaceAll(secret, '[REDACTED]')
  }
  return output
}

/**
 * Logs AI metadata in every environment. Never pass the task text, the
 * generated response or raw provider errors, which may quote them.
 */
export function logAi(level: 'info' | 'warn' | 'error', event: string, details: Record<string, unknown>) {
  console[level](`[ai] ${event} ${redactSecrets(JSON.stringify(details))}`)
}
