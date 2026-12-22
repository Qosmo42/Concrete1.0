import 'server-only'

export type Admin = {
  id: 'admin-1' | 'admin-2'
  email: string
  passwordHash: string
}

export type AuthConfig = {
  admins: readonly [Admin, Admin]
  secret: Uint8Array
}

const BCRYPT_HASH = /^\$2[aby]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_SECRET_LENGTH = 32

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

let cached: { key: string; result: AuthConfig | null } | undefined

function readAdmin(index: 1 | 2, problems: string[]): Admin | null {
  const rawEmail = process.env[`ADMIN_${index}_EMAIL`] ?? ''
  const passwordHash = (process.env[`ADMIN_${index}_PASSWORD_HASH`] ?? '').trim()
  const email = normalizeEmail(rawEmail)

  if (!email) problems.push(`ADMIN_${index}_EMAIL não definido.`)
  else if (!EMAIL.test(email)) problems.push(`ADMIN_${index}_EMAIL não é um email válido.`)

  if (!passwordHash) {
    problems.push(`ADMIN_${index}_PASSWORD_HASH não definido (em arquivos .env, escape cada "$" como "\\$").`)
  } else if (!BCRYPT_HASH.test(passwordHash)) {
    problems.push(`ADMIN_${index}_PASSWORD_HASH não é um hash bcrypt válido (em arquivos .env, escape cada "$" como "\\$").`)
  }

  return email && EMAIL.test(email) && BCRYPT_HASH.test(passwordHash)
    ? { id: `admin-${index}`, email, passwordHash }
    : null
}

/**
 * Reads and validates the authentication environment. Returns null when the
 * configuration is incomplete or invalid, so callers can fail closed.
 */
export function getAuthConfig(): AuthConfig | null {
  const key = [
    process.env.ADMIN_1_EMAIL, process.env.ADMIN_1_PASSWORD_HASH,
    process.env.ADMIN_2_EMAIL, process.env.ADMIN_2_PASSWORD_HASH,
    process.env.SESSION_SECRET,
  ].join('\u0000')
  if (cached?.key === key) return cached.result

  const problems: string[] = []
  const admin1 = readAdmin(1, problems)
  const admin2 = readAdmin(2, problems)
  const secret = process.env.SESSION_SECRET ?? ''

  if (!secret) problems.push('SESSION_SECRET não definido.')
  else if (secret.length < MIN_SECRET_LENGTH) problems.push(`SESSION_SECRET deve ter pelo menos ${MIN_SECRET_LENGTH} caracteres.`)

  if (admin1 && admin2 && admin1.email === admin2.email) {
    problems.push('ADMIN_1_EMAIL e ADMIN_2_EMAIL não podem ser iguais.')
  }

  let result: AuthConfig | null = null
  if (problems.length) {
    console.error(`[auth] Configuração de autenticação inválida:\n- ${problems.join('\n- ')}`)
  } else {
    result = { admins: [admin1!, admin2!], secret: new TextEncoder().encode(secret) }
  }

  cached = { key, result }
  return result
}

export function isAuthConfigured() {
  return getAuthConfig() !== null
}
