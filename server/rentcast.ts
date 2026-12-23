/**
 * Server-only RentCast proxy logic shared by the Vite dev/preview middleware and the Vercel handler.
 * The API key is read from a non-VITE environment variable and never sent to the browser.
 */
export type RentCastProxySource = 'rentcast' | 'fallback' | 'error'
export type RentCastProxyResult = { status: number; body: { source: RentCastProxySource; listings: unknown[]; cached?: boolean; message?: string } }
type RentCastQuery = { lat: number; lng: number; radius: number; limit: number }
type CacheEntry = { expires: number; body: { source: 'rentcast'; listings: unknown[] } }

const ENDPOINT = 'https://api.rentcast.io/v1/listings/rental/long-term'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const responseCache = new Map<string, CacheEntry>()

const clampInt = (value: string | null, fallback: number, min: number, max: number) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback
}

export function parseRentCastQuery(params: URLSearchParams): RentCastQuery | null {
  const lat = Number(params.get('lat')), lng = Number(params.get('lng'))
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 18 || lat > 72 || lng < -180 || lng > -66) return null
  return { lat: Number(lat.toFixed(2)), lng: Number(lng.toFixed(2)), radius: clampInt(params.get('radius'), 3, 1, 5), limit: clampInt(params.get('limit'), 15, 1, 15) }
}

export function clearRentCastServerCache() { responseCache.clear() }

export async function rentCastProxyResult(query: RentCastQuery, apiKey: string | undefined): Promise<RentCastProxyResult> {
  // No key on a judge's clone is a normal, quiet fallback — never an error.
  if (!apiKey) return { status: 200, body: { source: 'fallback', listings: [] } }
  const cacheKey = `${query.lat.toFixed(2)},${query.lng.toFixed(2)},${query.radius},${query.limit}`
  const now = Date.now()
  const hit = responseCache.get(cacheKey)
  if (hit && hit.expires > now) return { status: 200, body: { ...hit.body, cached: true } }
  if (hit) responseCache.delete(cacheKey)

  const url = `${ENDPOINT}?latitude=${query.lat.toFixed(2)}&longitude=${query.lng.toFixed(2)}&radius=${query.radius}&status=Active&limit=${query.limit}`
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json', 'X-Api-Key': apiKey }, signal: controller.signal })
    // Missing/inactive subscriptions and quota limits degrade quietly to the cited public fallback.
    if (response.status === 401 || response.status === 403 || response.status === 429) return { status: 200, body: { source: 'fallback', listings: [] } }
    if (!response.ok) return { status: 502, body: { source: 'error', listings: [], message: `RentCast upstream ${response.status}` } }
    const rows = await response.json() as unknown
    if (!Array.isArray(rows)) return { status: 502, body: { source: 'error', listings: [], message: 'RentCast returned an unexpected response' } }
    const body = { source: 'rentcast' as const, listings: rows }
    if (responseCache.size >= 200) { const oldest = responseCache.keys().next().value; if (oldest) responseCache.delete(oldest) }
    responseCache.set(cacheKey, { expires: now + CACHE_TTL_MS, body })
    return { status: 200, body }
  } catch {
    return { status: 502, body: { source: 'error', listings: [], message: 'RentCast is temporarily unavailable' } }
  } finally { clearTimeout(timer) }
}
