import { describe, expect, it } from 'vitest'
import { ACCOUNTS_KEY, SESSION_KEY, createGuestSession, loadAccounts, loadSession, logInAccount, logOut, saveSession, setSessionHome, signUpAccount, type HomeLocation } from '../src/services/accounts'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return { get length() { return data.size }, clear: () => data.clear(), getItem: key => data.get(key) ?? null, key: index => Array.from(data.keys())[index] ?? null, removeItem: key => { data.delete(key) }, setItem: (key, value) => { data.set(key, String(value)) } }
}
const home: HomeLocation = { id: 'osm-1', label: 'Indiranagar', areaLabel: 'Indiranagar', lat: 12.9719, lng: 77.6412, precision: 'area' }

describe('local account persistence', () => {
  it('signs up locally, persists accounts + session, and logs back in after logout', () => {
    const storage = memoryStorage()
    const result = signUpAccount('  Garv ', 'Garv@Example.com ', storage)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.session).toMatchObject({ kind: 'account', email: 'garv@example.com', firstName: 'Garv', home: null })
    expect(JSON.parse(storage.getItem(ACCOUNTS_KEY) ?? '[]')).toHaveLength(1)
    expect(loadSession(storage)?.email).toBe('garv@example.com')
    logOut(storage)
    expect(loadSession(storage)).toBeNull()
    expect(loadAccounts(storage)).toHaveLength(1)
    const login = logInAccount('garv@example.com', storage)
    expect(login.ok).toBe(true)
    if (login.ok) expect(login.session.firstName).toBe('Garv')
  })
  it('persists the chosen home on both session and local account', () => {
    const storage = memoryStorage(); const signed = signUpAccount('Garv', 'garv@example.com', storage); if (!signed.ok) throw new Error('signup failed')
    const updated = setSessionHome(signed.session, home, storage)
    expect(updated.home?.areaLabel).toBe('Indiranagar')
    expect(loadSession(storage)?.home?.lat).toBe(12.9719)
    expect(loadAccounts(storage)[0].home?.label).toBe('Indiranagar')
    logOut(storage)
    const login = logInAccount('garv@example.com', storage)
    expect(login.ok && login.session.home?.areaLabel).toBe('Indiranagar')
  })
  it('validates duplicates, unknown emails and persists a guest demo session', () => {
    const storage = memoryStorage()
    expect(signUpAccount('', 'bad', storage)).toMatchObject({ ok: false })
    expect(signUpAccount('Garv', 'not-an-email', storage)).toMatchObject({ ok: false })
    expect(signUpAccount('Garv', 'garv@example.com', storage).ok).toBe(true)
    expect(signUpAccount('Other', 'garv@example.com', storage)).toMatchObject({ ok: false, error: expect.stringContaining('already') })
    expect(logInAccount('missing@example.com', storage)).toMatchObject({ ok: false })
    const guest = createGuestSession(home, storage)
    expect(guest.kind).toBe('guest'); expect(loadSession(storage)?.firstName).toBe('Guest'); expect(storage.getItem(SESSION_KEY)).toContain('guest')
  })
  it('survives malformed storage without throwing', () => {
    const storage = memoryStorage(); storage.setItem(ACCOUNTS_KEY, '{broken'); storage.setItem(SESSION_KEY, 'nope')
    expect(loadAccounts(storage)).toEqual([]); expect(loadSession(storage)).toBeNull()
    expect(() => saveSession(createGuestSession(home), storage)).not.toThrow()
  })
})
