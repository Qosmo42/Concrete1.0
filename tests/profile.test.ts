import { afterEach, describe, expect, jest, test } from '@jest/globals'
import { readFileSync } from 'node:fs'
import { readTheme, resolveTheme, saveTheme, THEME_KEY } from '../src/lib/preferences'
import { profile } from '../src/profile'

describe('theme preferences', () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

  afterEach(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })

  test.each([
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    [null, true, 'dark'],
    ['unknown', false, 'light'],
  ])('resolves saved value %s with system dark %s', (saved, systemDark, expected) => {
    expect(resolveTheme(saved, systemDark)).toBe(expected)
  })

  test('reads and saves the preference using the theme key', () => {
    const storage = {
      getItem: jest.fn((_key: string) => 'dark'),
      setItem: jest.fn<(key: string, value: string) => void>(),
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })

    expect(readTheme()).toBe('dark')
    saveTheme('light')
    expect(storage.getItem).toHaveBeenCalledWith(THEME_KEY)
    expect(storage.setItem).toHaveBeenCalledWith(THEME_KEY, 'light')
  })

  test('handles unavailable storage', () => {
    const unavailable = () => { throw new Error('Storage unavailable') }
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: unavailable, setItem: unavailable },
    })

    expect(readTheme()).toBeNull()
    expect(() => saveTheme('dark')).not.toThrow()
  })
})

test('the profile includes three distinct skills and contact details', () => {
  expect(profile.skills).toHaveLength(3)
  expect(new Set(profile.skills.map((skill) => skill.name)).size).toBe(3)
  expect(profile.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)
  expect(new URL(profile.portfolio).protocol).toBe('https:')
  expect(profile.portfolio).toBe('https://destura.abacus.ph/')
  expect(new URL(profile.linkedin).hostname).toBe('www.linkedin.com')
})

test('the downloadable résumé is a PDF', () => {
  expect(readFileSync('src/assets/galileon-destura-resume.pdf').subarray(0, 5).toString()).toBe('%PDF-')
})
