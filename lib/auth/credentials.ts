import 'server-only'
import bcrypt from 'bcryptjs'
import { normalizeEmail, type Admin, type AuthConfig } from '@/lib/auth/config'

// Compared against when the email is unknown, so response time does not reveal
// which emails are administrators. It matches no real password.
const DUMMY_HASH = '$2b$12$RR0Sb0U/dzfJrs5xNGNKTe3g5QSlYZewTkp6bu0454pGIpfhI2wkK'

export async function verifyCredentials(config: AuthConfig, email: string, password: string): Promise<Admin | null> {
  const normalized = normalizeEmail(email)
  const admin = config.admins.find((entry) => entry.email === normalized)
  const matches = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH)
  return admin && matches ? admin : null
}

// Simple in-memory throttle against password guessing. It is per instance,
// which fits the single-replica deployment described in the README.
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5
const MAX_ENTRIES = 10_000
const failures = new Map<string, { count: number; firstAt: number }>()

function prune(now: number) {
  for (const [key, entry] of failures) {
    if (now - entry.firstAt > WINDOW_MS) failures.delete(key)
  }
}

export function isThrottled(keys: string[]) {
  const now = Date.now()
  return keys.some((key) => {
    const entry = failures.get(key)
    return Boolean(entry && now - entry.firstAt <= WINDOW_MS && entry.count >= MAX_FAILURES)
  })
}

export function recordFailure(keys: string[]) {
  const now = Date.now()
  if (failures.size >= MAX_ENTRIES) prune(now)
  for (const key of keys) {
    const entry = failures.get(key)
    if (!entry || now - entry.firstAt > WINDOW_MS) failures.set(key, { count: 1, firstAt: now })
    else entry.count += 1
  }
}

export function clearFailures(keys: string[]) {
  for (const key of keys) failures.delete(key)
}
