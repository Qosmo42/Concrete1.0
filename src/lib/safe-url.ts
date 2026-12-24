/**
 * URL sanitizing for anything a user (or the database) supplies that ends up in an
 * `href` or `src`. React escapes text, but it does NOT block `javascript:` or `data:`
 * URLs in attributes, which is one of the most common XSS holes in React apps.
 *
 * Rules: only http(s) and mailto (opt-in) absolute URLs, or same-site paths that start
 * with a single "/". Everything else (javascript:, data:, vbscript:, file:, protocol-
 * relative "//evil.com", control characters, ...) returns undefined.
 */
export interface SafeUrlOptions {
  /** Allow same-site paths like "/notes/1". Default true. */
  allowRelative?: boolean
  /** Allow mailto: links. Default false. */
  allowMailto?: boolean
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F\u2028\u2029]/

export function safeUrl(input: unknown, options: SafeUrlOptions = {}): string | undefined {
  const { allowRelative = true, allowMailto = false } = options
  if (typeof input !== 'string') return undefined
  const value = input.trim()
  if (!value || value.length > 2048 || CONTROL_CHARS.test(value)) return undefined

  if (value.startsWith('/')) {
    // "//host" and "/\\host" are protocol-relative URLs to another site.
    if (!allowRelative || value.startsWith('//') || value.startsWith('/\\')) return undefined
    return value
  }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  const allowed = ['http:', 'https:', ...(allowMailto ? ['mailto:'] : [])]
  if (!allowed.includes(url.protocol)) return undefined
  if (url.username || url.password) return undefined // "https://trusted.com@evil.com"
  return url.href
}

/** Same-site path for post-login redirects; anything else falls back (prevents open redirects). */
export function safeRedirectPath(input: unknown, fallback = '/'): string {
  const path = safeUrl(input, { allowRelative: true })
  return path && path.startsWith('/') ? path : fallback
}
