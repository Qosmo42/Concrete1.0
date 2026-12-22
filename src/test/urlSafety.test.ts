import { describe, expect, it } from 'vitest'
import { safeExternalHref, validateHttpsUrl } from '../lib/urlSafety'

describe('urlSafety', () => {
  it('accepts valid HTTPS base URLs and strips trailing slashes, query, and hash', () => {
    const res = validateHttpsUrl('https://demo.trycloudflare.com///?token=abc#top')
    expect(res).toEqual({ ok: true, url: 'https://demo.trycloudflare.com' })
  })

  it('rejects empty, HTTP, embedded-credential, and private/local addresses', () => {
    expect(validateHttpsUrl('').ok).toBe(false)
    expect(validateHttpsUrl('http://example.com').ok).toBe(false)
    expect(validateHttpsUrl('https://user:pass@example.com').ok).toBe(false)
    expect(validateHttpsUrl('https://localhost:8000').ok).toBe(false)
    expect(validateHttpsUrl('https://127.0.0.1').ok).toBe(false)
    expect(validateHttpsUrl('https://192.168.1.10').ok).toBe(false)
    expect(validateHttpsUrl('https://10.0.0.5').ok).toBe(false)
    expect(validateHttpsUrl('https://172.16.0.1').ok).toBe(false)
    expect(validateHttpsUrl('https://box.local').ok).toBe(false)
  })

  it('validates external links while preserving safe query strings and blocking javascript:', () => {
    expect(safeExternalHref('https://kaggle.com/kernels/welcome?src=https%3A%2F%2Fexample.com#x')).toBe(
      'https://kaggle.com/kernels/welcome?src=https%3A%2F%2Fexample.com',
    )
    expect(safeExternalHref('javascript:alert(1)')).toBeNull()
    expect(safeExternalHref('http://kaggle.com')).toBeNull()
    expect(safeExternalHref('https://user:pw@kaggle.com')).toBeNull()
  })
})
