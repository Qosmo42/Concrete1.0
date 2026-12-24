import { describe, expect, it } from 'vitest'
import { safeRedirectPath, safeUrl } from './safe-url'

describe('safeUrl', () => {
  it.each([
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
    ['http://example.com', 'http://example.com/'],
    ['/notes/1', '/notes/1'],
    ['  https://example.com  ', 'https://example.com/'],
  ])('allows %s', (input, expected) => {
    expect(safeUrl(input)).toBe(expected)
  })

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '//evil.example',
    '/\\evil.example',
    'https://trusted.example@evil.example',
    'mailto:a@example.com',
    'notaurl',
    '',
    42,
    null,
  ])('blocks %s', (input) => {
    expect(safeUrl(input)).toBeUndefined()
  })

  it('allows mailto only when asked', () => {
    expect(safeUrl('mailto:a@example.com', { allowMailto: true })).toBe('mailto:a@example.com')
  })

  it('can reject relative paths', () => {
    expect(safeUrl('/x', { allowRelative: false })).toBeUndefined()
  })
})

describe('safeRedirectPath', () => {
  it('keeps same-site paths', () => expect(safeRedirectPath('/notes')).toBe('/notes'))
  it.each(['https://evil.example', '//evil.example', 'javascript:alert(1)', undefined])(
    'falls back for %s',
    (input) => expect(safeRedirectPath(input, '/home')).toBe('/home'),
  )
})
