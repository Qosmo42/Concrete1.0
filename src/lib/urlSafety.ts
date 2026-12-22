const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^\[::1\]$/,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /\.local$/i,
  /\.internal$/i,
]

export type UrlValidation = { ok: true; url: string } | { ok: false; reason: string }

/**
 * Validates external HTTPS endpoint URLs (e.g. a live Kaggle GPU API tunnel).
 * Rejects non-HTTPS schemes, embedded credentials, and private/local addresses.
 */
export function validateHttpsUrl(raw: string, label = 'URL'): UrlValidation {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: false, reason: `${label} is empty.` }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, reason: `${label} is not a valid URL.` }
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: `${label} must start with https://.` }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: `${label} must not contain embedded credentials.` }
  }
  if (PRIVATE_HOST_PATTERNS.some((re) => re.test(parsed.hostname))) {
    return { ok: false, reason: `${label} cannot point to a private or local address.` }
  }

  parsed.hash = ''
  parsed.search = ''
  const normalized = parsed.toString().replace(/\/+$/, '')
  return { ok: true, url: normalized }
}

/** Validates an href before rendering it as a clickable external link (preserves safe query strings). */
export function safeExternalHref(raw: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null
  if (!validateHttpsUrl(parsed.origin, 'Link').ok) return null
  parsed.hash = ''
  return parsed.search ? parsed.toString() : parsed.toString().replace(/\/+$/, '')
}
