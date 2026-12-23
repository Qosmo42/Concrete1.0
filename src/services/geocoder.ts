import { cachedJson } from './http'
import type { Place } from './types'

export async function searchAddress(query: string, signal?: AbortSignal): Promise<Place[]> {
  const normalized = query.trim()
  if (!normalized) return []
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(normalized)}`
  const rows = await cachedJson<{ lat: string; lon: string; display_name: string; address?: Record<string, string> }[]>(url, { signal, headers: { Accept: 'application/json' } })
  const seen = new Set<string>()
  return rows.flatMap((row, i) => {
    const a = row.address ?? {}
    const first = row.display_name.split(',')[0]?.trim() ?? ''
    const looksLikeStreet = !!(a.house_number || a.road) || /\b(road|street|st\.?|rd\.?|avenue|ave\.?|lane|ln\.?|drive|dr\.?|boulevard|blvd\.?|marg)\b/i.test(first) || /^\d+\s/.test(first)
    // Most specific locality first (e.g. Koregaon Park, not its broader suburb Ghorpuri); fall back to OSM address parts for street addresses.
    const areaLabel = !looksLikeStreet && first && first.length <= 48 ? first : (a.neighbourhood || a.quarter || a.suburb || a.city_district || a.hamlet || a.village || a.town || a.city || a.county || first)
    const key = row.display_name.trim().toLowerCase().replace(/\s+/g, ' ')
    if (seen.has(key)) return []
    seen.add(key)
    return [{ id: `osm-${row.lat}-${row.lon}-${i}`, label: row.display_name, lat: +row.lat, lng: +row.lon, areaLabel, countryCode: a.country_code, stateCode: a.state_code || a['ISO3166-2-lvl4']?.split('-').pop() }]
  })
}

/** Formats a Nominatim reverse result as a human place name, e.g. “Kondhwa · Pune”. */
export function reversePlaceName(address: Record<string, string> = {}, fallback = '') {
  const primary = address.neighbourhood || address.suburb || address.quarter || address.residential || address.hamlet || address.village || address.town || address.city_district || address.road || address.name || fallback.split(',')[0]?.trim() || ''
  const city = address.city || address.town || address.county || address.state_district || ''
  const label = primary && city && primary.toLowerCase() !== city.toLowerCase() ? `${primary} · ${city}` : primary || city || fallback
  return { label, areaLabel: primary || city || fallback }
}

/** Reverse-geocodes a dropped map pin so headers show a real street / neighborhood instead of coordinates. */
export async function reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<Place | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat}&lon=${lng}`
  const row = await cachedJson<{ display_name?: string; address?: Record<string, string>; error?: string }>(url, { signal, headers: { Accept: 'application/json' } })
  if (!row || row.error) return null
  const { label, areaLabel } = reversePlaceName(row.address ?? {}, row.display_name ?? '')
  if (!label) return null
  return { id: `pin-${lat.toFixed(5)}-${lng.toFixed(5)}`, label, areaLabel, lat, lng, countryCode: row.address?.country_code, stateCode: row.address?.state_code || row.address?.['ISO3166-2-lvl4']?.split('-').pop() }
}
