/** Advisory only. The host owns consent, identity, deduplication and transport. */
export interface StudioUsage {
  product: string
  hostname: string
  month: string
}

export interface StudioLicense {
  product: string
  domains: string[]
  plan: 'community' | 'annual'
  starts: string
  expires: string | null
}

export function studioUsage(product: string, hostname: string, date = new Date()): StudioUsage {
  return { product, hostname: hostname.toLowerCase(), month: date.toISOString().slice(0, 7) }
}

function decode(value: string) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

/** Verify an offline signed certificate with the issuer's pinned public key. */
export async function verifyLicense(token: string, publicKey: JsonWebKey, usage: StudioUsage, now = Date.now()) {
  try {
    const [body, signature, ...extra] = token.split('.')
    if (!body || !signature || extra.length) return 'invalid'
    const key = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'verify',
    ])
    const bytes = decode(body)
    if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, decode(signature), bytes)))
      return 'invalid'
    const cert: StudioLicense = JSON.parse(new TextDecoder().decode(bytes))
    if (!Array.isArray(cert.domains) || !['annual', 'community'].includes(cert.plan)) return 'invalid'
    if (cert.product !== usage.product || !cert.domains.includes(usage.hostname)) return 'mismatch'
    const start = Date.parse(cert.starts)
    const end = cert.expires === null && cert.plan === 'community' ? Infinity : Date.parse(cert.expires ?? '')
    if (!Number.isFinite(start) || !(end > start) || !Number.isFinite(now)) return 'invalid'
    if (now < start) return 'pending'
    if (now >= end) return 'expired'
    return cert.plan
  } catch {
    return 'invalid'
  }
}
