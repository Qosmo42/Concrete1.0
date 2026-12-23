/** Local-only account + session persistence. No passwords, no server, no tracking. */
export type HomePrecision = 'area' | 'exact'
export type HomeLocation = { id: string; label: string; areaLabel: string; lat: number; lng: number; precision: HomePrecision }
export type StoredAccount = { email: string; firstName: string; home: HomeLocation | null; createdAt: number }
export type Session = { kind: 'account' | 'guest'; email?: string; firstName: string; home: HomeLocation | null; createdAt: number }

export const ACCOUNTS_KEY = 'stoop_accounts'
export const SESSION_KEY = 'stoop_session'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const normalizeEmail = (email: string) => email.trim().toLowerCase()

function defaultStorage(): Storage | null {
  try { return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage } catch { return null }
}
function read<T>(key: string, fallback: T, storage?: Storage | null): T {
  try { const raw = (storage ?? defaultStorage())?.getItem(key); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback }
}
function write(key: string, value: unknown, storage?: Storage | null) {
  try { (storage ?? defaultStorage())?.setItem(key, JSON.stringify(value)) } catch { /* private mode / quota: app still works for this tab */ }
}
function remove(key: string, storage?: Storage | null) {
  try { (storage ?? defaultStorage())?.removeItem(key) } catch { /* ignore */ }
}

export function loadAccounts(storage?: Storage | null): StoredAccount[] {
  const accounts = read<unknown>(ACCOUNTS_KEY, [], storage)
  if (!Array.isArray(accounts)) return []
  return accounts.filter((a): a is StoredAccount => !!a && typeof a === 'object' && typeof (a as StoredAccount).email === 'string' && typeof (a as StoredAccount).firstName === 'string').map(a => ({ email: normalizeEmail(a.email), firstName: a.firstName, home: a.home ?? null, createdAt: a.createdAt ?? 0 }))
}
export function saveAccounts(accounts: StoredAccount[], storage?: Storage | null) { write(ACCOUNTS_KEY, accounts, storage) }
export function loadSession(storage?: Storage | null): Session | null {
  const session = read<Session | null>(SESSION_KEY, null, storage)
  if (!session || (session.kind !== 'account' && session.kind !== 'guest') || typeof session.firstName !== 'string') return null
  return session
}
export function saveSession(session: Session, storage?: Storage | null) { write(SESSION_KEY, session, storage) }

export type SignUpResult = { ok: true; session: Session; accounts: StoredAccount[] } | { ok: false; error: string }
export function signUpAccount(firstName: string, email: string, storage?: Storage | null): SignUpResult {
  const cleanName = firstName.trim().replace(/\s+/g, ' ')
  const cleanEmail = normalizeEmail(email)
  if (cleanName.length < 1) return { ok: false, error: 'Please enter your first name.' }
  if (!EMAIL_RE.test(cleanEmail)) return { ok: false, error: 'Enter a valid email address.' }
  const accounts = loadAccounts(storage)
  if (accounts.some(account => account.email === cleanEmail)) return { ok: false, error: 'This email already has a local account. Switch to Log In.' }
  const account: StoredAccount = { email: cleanEmail, firstName: cleanName, home: null, createdAt: Date.now() }
  const next = [...accounts, account]
  saveAccounts(next, storage)
  const session: Session = { kind: 'account', email: cleanEmail, firstName: cleanName, home: null, createdAt: Date.now() }
  saveSession(session, storage)
  return { ok: true, session, accounts: next }
}

export type LogInResult = { ok: true; session: Session } | { ok: false; error: string }
export function logInAccount(email: string, storage?: Storage | null): LogInResult {
  const cleanEmail = normalizeEmail(email)
  if (!EMAIL_RE.test(cleanEmail)) return { ok: false, error: 'Enter the email you signed up with.' }
  const account = loadAccounts(storage).find(item => item.email === cleanEmail)
  if (!account) return { ok: false, error: 'No local account found for that email. Sign up first, or continue as guest.' }
  const session: Session = { kind: 'account', email: account.email, firstName: account.firstName, home: account.home, createdAt: Date.now() }
  saveSession(session, storage)
  return { ok: true, session }
}

export function createGuestSession(home: HomeLocation, storage?: Storage | null): Session {
  const session: Session = { kind: 'guest', firstName: 'Guest', home, createdAt: Date.now() }
  saveSession(session, storage)
  return session
}

/** Persists the chosen home on the active session and, for accounts, on the local profile. */
export function setSessionHome(session: Session, home: HomeLocation, storage?: Storage | null): Session {
  const next: Session = { ...session, home }
  saveSession(next, storage)
  if (next.kind === 'account' && next.email) {
    const accounts = loadAccounts(storage).map(account => account.email === next.email ? { ...account, home } : account)
    saveAccounts(accounts, storage)
  }
  return next
}
export function logOut(storage?: Storage | null) { remove(SESSION_KEY, storage) }
export function initials(firstName: string) { return (firstName.trim()[0] ?? 'S').toUpperCase() }
