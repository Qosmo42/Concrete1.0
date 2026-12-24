import { describe, expect, it } from 'vitest'
import { friendlyError } from './errors'

describe('friendlyError', () => {
  it('hides raw database details', () => {
    const msg = friendlyError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "secret_table_pkey"',
    })
    expect(msg).toBe('That already exists.')
    expect(msg).not.toMatch(/secret_table/)
  })

  it('maps permission errors', () => {
    expect(friendlyError({ code: '42501', message: 'permission denied for table x' })).toMatch(
      /permission/,
    )
  })

  it('passes through auth errors written for users', () => {
    expect(friendlyError({ name: 'AuthApiError', message: 'Invalid login credentials' })).toBe(
      'Invalid login credentials',
    )
  })

  it('shows app validation errors', () => {
    expect(friendlyError(new Error('Images must be 5 MB or smaller.'))).toBe(
      'Images must be 5 MB or smaller.',
    )
  })

  it('falls back for unknown errors', () => {
    expect(friendlyError({ code: 'XX000', message: 'internal detail' })).toBe(
      'Something went wrong. Please try again.',
    )
    expect(friendlyError(null)).toBe('Something went wrong. Please try again.')
  })

  it('explains network failures', () => {
    expect(friendlyError(new TypeError('Failed to fetch'))).toMatch(/reach the server/)
  })
})
