import { cachedJson } from './http'
import type { LatLng, POI } from './types'

export type PlacePhoto =
  | { kind: 'photo'; url: string; title: string; pageUrl?: string; credit: string }
  | { kind: 'map'; url: string; attribution: string; lat: number; lng: number }

/** Crisp OpenStreetMap street-tile thumbnail used whenever no trustworthy Wikimedia photo exists. */
export function mapThumbnail(lat: number, lng: number, zoom = 16): Extract<PlacePhoto, { kind: 'map' }> {
  const n = 2 ** zoom, x = Math.floor((lng + 180) / 360 * n), latRad = lat * Math.PI / 180
  const y = Math.floor((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2 * n)
  return { kind: 'map', url: `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`, attribution: '© OpenStreetMap contributors', lat, lng }
}

type NearbyCandidate = { id: string; title: string; url: string; lat: number; lng: number; pageUrl?: string; credit: string }
type WikiPage = { pageid?: number; title?: string; coordinates?: { lat: number; lon: number }[]; thumbnail?: { source?: string } }
type CommonsPage = { pageid?: number; title?: string; coordinates?: { lat: number; lon: number }[]; imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; mime?: string; extmetadata?: Record<string, { value?: string }> }[] }
type GeoItem = { pageid: number; title: string; lat: number; lon: number; dist?: number }

const distanceM = (a: LatLng, b: LatLng) => { const r = 6371000, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180, x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2; return 2 * r * Math.asin(Math.sqrt(x)) }
const stripHtml = (value: string) => value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim()
const EVENT_TITLE = /(march|parade|festival|meetup|conference|bootcamp|swag|protest|rally|concert|wedding|portrait|selfie|group photo|dsc_|img_|\bday \d)/i
const GENERIC = new Set(['the', 'and', 'cafe', 'coffee', 'restaurant', 'restaurants', 'kitchen', 'bar', 'pub', 'park', 'garden', 'gardens', 'house', 'shop', 'store', 'food', 'grill', 'bistro', 'express', 'brewery', 'brewhouse', 'roasters', 'company', 'india', 'indian', 'london', 'san', 'francisco', 'bengaluru', 'pune', 'green', 'space', 'playground', 'grounds', 'ground', 'open', 'area', 'small', 'neighborhood', 'neighbourhood', 'local'])
function nameTokens(name: string) { return name.toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9]+/).filter(token => token.length >= 3 && !GENERIC.has(token)).slice(0, 5) }

/**
 * Distinct, attribution-aware matching for real geotagged Wikimedia photos.
 * Direct OSM tags always win; nearby images are assigned once each, preferring place-name matches.
 */
export function matchNearbyPhotos(pois: POI[], candidates: NearbyCandidate[], used: Set<string> = new Set()): Record<string, PlacePhoto> {
  const pairs: { poi: POI; candidate: NearbyCandidate; distance: number; score: number }[] = []
  for (const poi of pois) {
    if (used.has(poi.id)) continue
    const tokens = nameTokens(poi.name)
    for (const candidate of candidates) {
      if (used.has(candidate.id) || EVENT_TITLE.test(candidate.title)) continue
      const d = distanceM(poi, candidate), title = candidate.title.toLowerCase(), titleMatch = tokens.some(token => title.includes(token)), isPark = poi.category === 'park' || poi.category === 'garden'
      const closeEnough = isPark ? d <= 380 : d <= 55
      const matchedRange = titleMatch && d <= (isPark ? 650 : 350)
      if (!closeEnough && !matchedRange) continue
      pairs.push({ poi, candidate, distance: d, score: d - (titleMatch ? 220 : 0) })
    }
  }
  pairs.sort((a, b) => a.score - b.score)
  const result: Record<string, PlacePhoto> = {}
  for (const { poi, candidate } of pairs) {
    if (result[poi.id] || used.has(candidate.id)) continue
    used.add(candidate.id); used.add(poi.id)
    result[poi.id] = { kind: 'photo', url: candidate.url, title: candidate.title, pageUrl: candidate.pageUrl, credit: candidate.credit }
  }
  return result
}

async function fetchDirectTagged(pois: POI[], signal?: AbortSignal): Promise<Record<string, PlacePhoto>> {
  const result: Record<string, PlacePhoto> = {}
  // 1) Explicit OSM image / Wikimedia Commons tags → 400px Commons thumbnails.
  for (const poi of pois) {
    const raw = poi.wikimediaCommons || poi.image
    if (!raw) continue
    let file = ''
    if (/^https?:\/\//i.test(raw)) {
      const commonsMatch = raw.match(/\/File:([^?#]+)/i)
      if (commonsMatch) file = decodeURIComponent(commonsMatch[1]).replace(/ /g, '_')
      else if (/upload\.wikimedia\.org/i.test(raw)) { result[poi.id] = { kind: 'photo', url: raw, title: poi.name, pageUrl: raw, credit: 'Wikimedia Commons' }; continue }
    } else if (/^(File:|Image:)/i.test(raw)) file = raw.replace(/^(File:|Image:)/i, '').replace(/ /g, '_')
    if (!file) continue
    result[poi.id] = { kind: 'photo', url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=400`, title: file.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '), pageUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`, credit: 'Wikimedia Commons' }
  }
  // 2) OSM wikipedia tags → Wikipedia PageImages at 400px.
  const wikiPois = pois.filter(poi => !result[poi.id] && poi.wikipedia).slice(0, 10)
  const wikiGroups = new Map<string, POI[]>()
  for (const poi of wikiPois) { const raw = poi.wikipedia ?? '', m = raw.match(/^([a-z-]+):(.+)$/i), lang = m ? m[1].toLowerCase() : 'en', title = m ? m[2] : raw; wikiGroups.set(lang, [...(wikiGroups.get(lang) ?? []), { ...poi, wikipedia: title }]) }
  await Promise.allSettled([...wikiGroups.entries()].map(async ([lang, group]) => {
    const titles = group.map(poi => poi.wikipedia!).join('|')
    const data = await cachedJson<{ query?: { pages?: Record<string, WikiPage & { title: string; fullurl?: string }> } }>(`https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(titles)}&redirects=1&prop=pageimages|info&inprop=url&piprop=thumbnail&pithumbsize=400&format=json&origin=*`, { signal })
    const pages = Object.values(data.query?.pages ?? {}).filter(page => page.thumbnail?.source)
    for (const poi of group) { const wanted = poi.wikipedia!.replace(/ /g, '_').toLowerCase(); const page = pages.find(p => p.title.replace(/ /g, '_').toLowerCase() === wanted) ?? pages[0]; if (page?.thumbnail?.source) result[poi.id] = { kind: 'photo', url: page.thumbnail.source, title: page.title, pageUrl: page.fullurl ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`, credit: 'Wikipedia' } }
  }))
  // 3) OSM wikidata tags → Wikidata P18 → 400px Commons thumbnail.
  const wdPois = pois.filter(poi => !result[poi.id] && /^Q\d+$/i.test(poi.wikidata ?? '')).slice(0, 15), ids = [...new Set(wdPois.map(poi => poi.wikidata!.toUpperCase()))]
  if (ids.length) { try { const data = await cachedJson<{ entities?: Record<string, { claims?: { P18?: { mainsnak?: { datavalue?: { value?: unknown } } }[] } }> }>(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=claims&format=json&origin=*`, { signal }); for (const poi of wdPois) { const filename = data.entities?.[poi.wikidata!.toUpperCase()]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value; if (typeof filename !== 'string' || !filename) continue; const file = filename.replace(/ /g, '_'); result[poi.id] = { kind: 'photo', url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=400`, title: filename.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '), pageUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`, credit: 'Wikimedia Commons' } } } catch { /* fallback below */ } }
  return result
}

async function fetchNearbyCandidates(center: LatLng, signal?: AbortSignal) {
  const geoUrl = `https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gscoord=${center.lat}|${center.lng}&gsradius=1500&gsnamespace=6&gslimit=50&format=json&origin=*`
  const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${center.lat}|${center.lng}&ggsradius=1200&ggslimit=30&prop=coordinates|pageimages&piprop=thumbnail&pithumbsize=400&format=json&origin=*`
  const [geoResult, wikiResult] = await Promise.allSettled([cachedJson<{ query?: { geosearch?: GeoItem[] } }>(geoUrl, { signal }), cachedJson<{ query?: { pages?: Record<string, WikiPage> } }>(wikiUrl, { signal })])
  let commonsCandidates: NearbyCandidate[] = []
  const geo = geoResult.status === 'fulfilled' ? geoResult.value.query?.geosearch ?? [] : []
  if (geo.length) {
    try {
      const info = await cachedJson<{ query?: { pages?: Record<string, CommonsPage> } }>(`https://commons.wikimedia.org/w/api.php?action=query&pageids=${geo.map(item => item.pageid).join('|')}&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=400&format=json&origin=*`, { signal })
      commonsCandidates = geo.flatMap(item => { const page = info.query?.pages?.[String(item.pageid)], data = page?.imageinfo?.[0], title = item.title.replace(/^File:/i, ''), url = data?.thumburl ?? data?.url; if (!data || !url || !data.mime?.startsWith('image/') || data.mime.includes('svg')) return []; const artist = stripHtml(data.extmetadata?.Artist?.value ?? '').slice(0, 46); return [{ id: `commons-${item.pageid}`, title, url, lat: item.lat, lng: item.lon, pageUrl: data.descriptionurl, credit: artist ? `${artist} · Wikimedia Commons` : 'Wikimedia Commons' }] })
    } catch { /* geosearch alone is optional */ }
  }
  const wikiCandidates: NearbyCandidate[] = wikiResult.status === 'fulfilled' ? Object.values(wikiResult.value.query?.pages ?? {}).flatMap(page => { const coords = page.coordinates?.[0], url = page.thumbnail?.source, title = page.title; if (!coords || !url || !title) return []; return [{ id: `wiki-${page.pageid ?? title}`, title, url, lat: coords.lat, lng: coords.lon, pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, credit: 'Wikipedia' }] }) : []
  return { wikiCandidates, commonsCandidates }
}

/** Real zero-key place photos, cached per rounded area in sessionStorage. Never throws. */
export async function fetchGuidePhotos(center: LatLng, pois: POI[], signal?: AbortSignal): Promise<Record<string, PlacePhoto>> {
  const cacheKey = `stoop:guide-photos:${center.lat.toFixed(3)},${center.lng.toFixed(3)}:${pois.length}`
  try { const cached = sessionStorage.getItem(cacheKey); if (cached) { const parsed = JSON.parse(cached) as { at: number; value: Record<string, PlacePhoto> }; if (Date.now() - parsed.at < 6 * 60 * 60 * 1000) return parsed.value } } catch { /* ignore */ }
  const candidates = pois.filter(poi => ['cafe', 'restaurant', 'park'].includes(poi.category))
  if (!candidates.length) return {}
  const [directResult, nearbyResult] = await Promise.allSettled([fetchDirectTagged(candidates, signal), fetchNearbyCandidates(center, signal)])
  const direct = directResult.status === 'fulfilled' ? directResult.value : {}
  let found: Record<string, PlacePhoto> = direct
  if (nearbyResult.status === 'fulfilled') {
    const remaining = candidates.filter(poi => !direct[poi.id]), used = new Set<string>()
    const wiki = matchNearbyPhotos(remaining, nearbyResult.value.wikiCandidates, used), commons = matchNearbyPhotos(remaining, nearbyResult.value.commonsCandidates, used)
    found = { ...direct, ...wiki, ...commons }
  }
  try { sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), value: found })) } catch { /* quota */ }
  return found
}
