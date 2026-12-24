import { describe, expect, it } from 'vitest'
import { parseEnv } from './env-check'

const fakeJwt = (role: string) =>
  ['eyJhbGciOiJIUzI1NiJ9', btoa(JSON.stringify({ role })).replace(/=+$/, ''), 'sig'].join('.')

describe('parseEnv', () => {
  it('accepts a local URL and publishable key', () => {
    expect(
      parseEnv({
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321/',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
      }),
    ).toEqual({ supabaseUrl: 'http://127.0.0.1:54321', supabaseKey: 'sb_publishable_abc' })
  })

  it('accepts a legacy anon JWT', () => {
    expect(() =>
      parseEnv({
        VITE_SUPABASE_URL: 'https://abc.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: fakeJwt('anon'),
      }),
    ).not.toThrow()
  })

  it('throws a helpful error when values are missing', () => {
    expect(() => parseEnv({})).toThrow(/npm run env:local/)
  })

  it('rejects plain http for non-local hosts', () => {
    expect(() =>
      parseEnv({
        VITE_SUPABASE_URL: 'http://abc.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
      }),
    ).toThrow(/https/)
  })

  it.each([['sb_secret_abc'], [fakeJwt('service_role')]])('rejects secret key %s', (key) => {
    expect(() =>
      parseEnv({
        VITE_SUPABASE_URL: 'https://abc.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: key,
      }),
    ).toThrow(/SECRET/)
  })
})
