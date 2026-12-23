import { cachedJson } from './http'
import type { Building, LatLng, NoiseSource, OSMWay, OSMPark, POI, Place, RouteEnvironment } from './types'

// Live-verified order: the edge mirror is currently the most reliable first hop; the primary and Kumi remain automatic fallbacks.
export const OVERPASS_ENDPOINTS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter']
const haversine = (a: LatLng, b: LatLng) => {
  const r = 6371000, dLat = (b.lat-a.lat)*Math.PI/180, dLng = (b.lng-a.lng)*Math.PI/180
  const x = Math.sin(dLat/2)**2 + Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2
  return 2*r*Math.asin(Math.sqrt(x))
}
export const DEFAULT_SCAN_RADIUS_M = 600
export const EXPANDED_SCAN_RADIUS_M = 1500
export const ADAPTIVE_PLACE_THRESHOLD = 12
/** Broader OSM taxonomy tuned for global + India neighborhood density. */
export const poiRules: Record<string, { key: string; values: string[] }[]> = {
  cafe: [{ key: 'amenity', values: ['cafe'] }, { key: 'shop', values: ['bakery', 'coffee', 'tea', 'pastry'] }],
  restaurant: [{ key: 'amenity', values: ['restaurant', 'fast_food', 'food_court', 'ice_cream'] }],
  bar: [{ key: 'amenity', values: ['pub', 'bar'] }],
  grocery: [{ key: 'shop', values: ['supermarket', 'convenience', 'greengrocer', 'general', 'department_store', 'mall', 'grocery'] }, { key: 'amenity', values: ['pharmacy'] }],
  park: [{ key: 'leisure', values: ['park', 'garden', 'playground', 'nature_reserve', 'recreation_ground'] }],
  transit: [{ key: 'highway', values: ['bus_stop'] }, { key: 'public_transport', values: ['platform', 'stop_position', 'station'] }, { key: 'railway', values: ['station', 'subway_entrance', 'tram_stop'] }],
  gym: [{ key: 'leisure', values: ['fitness_centre'] }],
  hospital: [{ key: 'amenity', values: ['hospital', 'clinic'] }]
}
export function buildPoiQuery(center: LatLng, radiusM: number) {
  const valuesFor = (key: string) => [...new Set(Object.values(poiRules).flat().filter(rule => rule.key === key).flatMap(rule => rule.values))]
  const lines = ['amenity', 'shop', 'leisure', 'public_transport', 'railway', 'highway'].map(key => `    nwr[${key}~"^(${valuesFor(key).join('|')})$"](around:${radiusM},${center.lat},${center.lng});`).join('\n')
  return `[out:json][timeout:20];(\n${lines}\n  );out center 700;`
}
const noiseFilters = [
  ['motorway', 'highway=motorway|highway=trunk|highway=primary'],
  ['secondary', 'highway=secondary'],
  ['rail', 'railway=rail'],
  ['bar', 'amenity=bar|amenity=pub']
]
type OverpassElement = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; geometry?: { lat: number; lon: number }[]; tags?: Record<string, string> }

async function query(endpoint: string, q: string, signal?: AbortSignal, timeoutMs = 12000) {
  return cachedJson<{ elements: OverpassElement[] }>(endpoint, {
    method: 'POST', body: `data=${encodeURIComponent(q)}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal, timeoutMs
  })
}

export async function fetchWithFallback(queryText: string, endpoints = OVERPASS_ENDPOINTS, fetcher = query, signal?: AbortSignal) {
  let lastError: unknown
  for (const endpoint of endpoints) {
    try { return await fetcher(endpoint, queryText, signal) } catch (error) { lastError = error }
  }
  throw lastError
}

function elementsToFeatures(elements: OverpassElement[], center: LatLng, maxDistance = DEFAULT_SCAN_RADIUS_M) {
  return elements.flatMap(element => {
    const lat = element.lat ?? element.center?.lat, lng = element.lon ?? element.center?.lon
    if (lat == null || lng == null) return []
    const distance = haversine(center, { lat, lng })
    if (distance > maxDistance) return []
    const tags = element.tags ?? {}
    const matched = Object.entries(poiRules).find(([, rules]) => rules.some(rule => rule.values.includes(tags[rule.key] ?? '')))?.[0]
    if (!matched || (matched === 'bar' && !tags.name)) return []
    return [{ id: `${element.type}/${element.id}`, name: tags.name ?? (matched === 'park' ? 'Green space' : matched[0].toUpperCase()+matched.slice(1)), category: matched, lat, lng, distanceM: Math.round(distance), cuisine: tags.cuisine, kind: tags.amenity ?? tags.leisure ?? tags.shop ?? tags.highway ?? tags.railway ?? tags.public_transport, wikipedia: tags.wikipedia, wikidata: tags.wikidata, image: tags.image, wikimediaCommons: tags.wikimedia_commons }]
  }).sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0))
}

export async function fetchBuildings(center: LatLng, signal?: AbortSignal): Promise<Building[]> {
  const q = `[out:json][timeout:20];way["building"](around:350,${center.lat},${center.lng});out geom 300;`
  const data = await fetchWithFallback(q, OVERPASS_ENDPOINTS, query, signal)
  return data.elements.flatMap(element => {
    if (!element.geometry?.length) return []
    const tags = element.tags ?? {}
    return [{ id:`${element.type}/${element.id}`, coordinates: element.geometry.map(point => [point.lon, point.lat] as [number, number]), height: Number(tags['building:levels'] ?? 1) * 3.2 + 4 }]
  })
}

export async function fetchScoutOSM(center: LatLng, signal?: AbortSignal): Promise<{ poi: POI[]; noise: NoiseSource[]; noiseHeat: NoiseSource[]; availability: { poi: boolean; noise: boolean }; partial: string[]; radiusM: number }> {
  const noiseQuery = `[out:json][timeout:20];(
    way[highway~"^(motorway|trunk|primary|secondary)$"](around:1500,${center.lat},${center.lng});
    way[railway="rail"](around:1500,${center.lat},${center.lng});
    way[amenity~"^(bar|pub)$"](around:1500,${center.lat},${center.lng});
  );out center 180;`
  const [firstPoi, noiseData] = await Promise.allSettled([
    fetchWithFallback(buildPoiQuery(center, DEFAULT_SCAN_RADIUS_M), OVERPASS_ENDPOINTS, query, signal),
    fetchWithFallback(noiseQuery, OVERPASS_ENDPOINTS, query, signal)
  ])
  if (firstPoi.status === 'rejected' && noiseData.status === 'rejected') throw firstPoi.reason
  const partial: string[] = []
  let poi = firstPoi.status === 'fulfilled' ? elementsToFeatures(firstPoi.value.elements, center, DEFAULT_SCAN_RADIUS_M) : []
  let radiusM = DEFAULT_SCAN_RADIUS_M
  if (firstPoi.status === 'rejected') partial.push('OSM amenity feed busy — walkability not scored')
  else if (poi.length < ADAPTIVE_PLACE_THRESHOLD) {
    // Residential / suburban areas: expand once to a 1.5 km scan for honest local density.
    try {
      const expanded = await fetchWithFallback(buildPoiQuery(center, EXPANDED_SCAN_RADIUS_M), OVERPASS_ENDPOINTS, query, signal)
      poi = elementsToFeatures(expanded.elements, center, EXPANDED_SCAN_RADIUS_M); radiusM = EXPANDED_SCAN_RADIUS_M
    } catch { partial.push('Expanded 1.5 km scan unavailable — showing 600m results') }
  }
  const noiseHeat = noiseData.status === 'fulfilled' ? noiseData.value.elements.flatMap(element => {
    const lat = element.center?.lat, lng = element.center?.lon
    if (lat == null || lng == null) return []
    const distanceM = Math.round(haversine(center,{lat,lng}))
    if (distanceM > EXPANDED_SCAN_RADIUS_M) return []
    const tags = element.tags ?? {}
    const matched = noiseFilters.find(([,f]) => f.split('|').some(expr => { const [key,value] = expr.split('='); return tags[key] === value }))
    if (!matched) return []
    const type = matched[0] === 'motorway' ? 'major road' : matched[0] === 'secondary' ? 'arterial' : matched[0]
    return [{ id: `${element.type}/${element.id}`, name: tags.name ?? type, type, distanceM, lat, lng }]
  }).sort((a,b)=>a.distanceM-b.distanceM).slice(0, 180) : []
  // Quiet-sleep scoring remains a strict 250m measurement; the wider list feeds only the live noise/traffic heatmap.
  const noise = noiseHeat.filter(item => item.distanceM <= 250)
  if (noiseData.status === 'rejected') partial.push('OSM noise feed busy — quiet sleep not scored')
  return { poi, noise, noiseHeat, availability: { poi: firstPoi.status === 'fulfilled', noise: noiseData.status === 'fulfilled' }, partial, radiusM }
}

/** Real cafés, restaurants and parks inside the Fair Zone, sorted by distance from its centre. */
export async function fetchFairVenues(center: LatLng, radiusM: number, signal?: AbortSignal): Promise<POI[]> {
  const r = Math.round(radiusM)
  const q = `[out:json][timeout:20];(
    nwr[amenity~"^(cafe|restaurant)$"](around:${r},${center.lat},${center.lng});
    nwr[leisure~"^(park|garden)$"](around:${r},${center.lat},${center.lng});
  );out center 160;`
  const data = await fetchWithFallback(q, OVERPASS_ENDPOINTS, query, signal)
  return data.elements.flatMap(element => {
    const lat = element.lat ?? element.center?.lat
    const lng = element.lon ?? element.center?.lon
    const tags = element.tags ?? {}
    if (lat == null || lng == null || !tags.name) return []
    const distanceM = Math.round(haversine(center, { lat, lng }))
    if (distanceM > r) return []
    const category = tags.amenity === 'cafe' ? 'cafe' : tags.amenity === 'restaurant' ? 'restaurant' : 'park'
    return [{ id: `${element.type}/${element.id}`, name: tags.name, category, lat, lng, distanceM }]
  }).sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0)).slice(0, 36)
}

function toWay(element: OverpassElement, kind: string): OSMWay | null {
  if (!element.geometry || element.geometry.length < 2) return null
  return {
    id: `${element.type}/${element.id}`,
    name: element.tags?.name ?? kind.replaceAll('_', ' '),
    kind,
    coordinates: element.geometry.map(point => [point.lon, point.lat] as [number, number])
  }
}

/**
 * Fetches the real road/path/park geometry inside the combined route bounding box.
 * One compact Overpass query keeps Calm Walk responsive; OSRM and Open-Meteo are settled
 * separately, so an OSM outage degrades only the geometry-based metrics.
 */
export async function fetchRouteEnvironment(routes: { coordinates: [number, number][] }[], signal?: AbortSignal): Promise<RouteEnvironment> {
  const coords = routes.flatMap(route => route.coordinates)
  if (!coords.length) throw new Error('No route coordinates for environment query')
  const lngs = coords.map(c => c[0]), lats = coords.map(c => c[1])
  const meanLat = (Math.min(...lats) + Math.max(...lats)) / 2
  const padLat = 180 / 111320
  const padLng = padLat / Math.max(0.2, Math.cos(meanLat * Math.PI / 180))
  const bbox = `${(Math.min(...lats) - padLat).toFixed(6)},${(Math.min(...lngs) - padLng).toFixed(6)},${(Math.max(...lats) + padLat).toFixed(6)},${(Math.max(...lngs) + padLng).toFixed(6)}`
  const q = `[out:json][timeout:25];
way[highway~"^(motorway|trunk|primary|secondary)$"](${bbox})->.roads;
way[highway~"^(footway|path|pedestrian|living_street)$"](${bbox})->.paths;
way[leisure~"^(park|garden)$"](${bbox})->.parks;
.roads out geom 1200;
.paths out geom 1200;
.parks out geom 300;`
  try {
    // Heavy route-bbox geometry fails fast across the same three-mirror pool.
    const envEndpoints = OVERPASS_ENDPOINTS
    const data = await fetchWithFallback(q, envEndpoints, (endpoint, text, sig) => query(endpoint, text, sig, 12000), signal)
    const highways: OSMWay[] = [], footpaths: OSMWay[] = [], parks: OSMPark[] = []
    for (const element of data.elements) {
      const tags = element.tags ?? {}
      if (element.type === 'way' && tags.highway) {
        const way = toWay(element, tags.highway); if (!way) continue
        if (/^(motorway|trunk|primary|secondary)$/.test(tags.highway)) highways.push(way)
        else if (/^(footway|path|pedestrian|living_street)$/.test(tags.highway)) footpaths.push(way)
      } else if (element.type === 'way' && (tags.leisure === 'park' || tags.leisure === 'garden') && element.geometry && element.geometry.length >= 4) {
        parks.push({ id: `${element.type}/${element.id}`, name: tags.name ?? 'Park / garden', kind: tags.leisure, ring: element.geometry.map(point => [point.lon, point.lat] as [number, number]) })
      }
    }
    return { highways, footpaths, parks, available: { highways: true, footpaths: true, parks: true }, partial: [] }
  } catch {
    return { highways: [], footpaths: [], parks: [], available: { highways: false, footpaths: false, parks: false }, partial: ['OSM route geometry busy — highway & green metrics not scored; OSRM walking routes are live'] }
  }
}

/** Real named OSM neighbourhoods around a searched area, used for guided pocket ranking. */
export async function fetchNeighborhoodPockets(center: LatLng, radiusM = 7000, signal?: AbortSignal): Promise<Place[]> {
  const q = `[out:json][timeout:20];nwr["place"~"^(suburb|neighbourhood|quarter|hamlet)$"](around:${Math.round(radiusM)},${center.lat},${center.lng});out center 80;`
  const data = await fetchWithFallback(q, OVERPASS_ENDPOINTS, query, signal)
  const seen = new Set<string>()
  return data.elements.flatMap(element => {
    const lat = element.lat ?? element.center?.lat, lng = element.lon ?? element.center?.lon, name = element.tags?.name?.trim()
    if (lat == null || lng == null || !name) return []
    const key = name.toLowerCase(); if (seen.has(key)) return []; seen.add(key)
    return [{ id: `pocket-${element.type}-${element.id}`, label: name, areaLabel: name, lat, lng, distanceM: Math.round(haversine(center, { lat, lng })) }]
  }).sort((a, b) => (a as Place & { distanceM?: number }).distanceM! - (b as Place & { distanceM?: number }).distanceM!).slice(0, 12)
}

export type WalkDestination = Place & { kind: 'park' | 'water' | 'quiet'; distanceM: number }

/** Named parks, waterfronts and quiet neighbourhood pockets for the Calm Walk recommender. */
export async function fetchWalkDestinations(center: LatLng, radiusM: number, signal?: AbortSignal): Promise<WalkDestination[]> {
  const r = Math.round(Math.max(500, Math.min(9000, radiusM)))
  const q = `[out:json][timeout:20];(
    nwr[leisure~"^(park|garden|nature_reserve)$"](around:${r},${center.lat},${center.lng});
    nwr[natural~"^(water|beach)$"](around:${r},${center.lat},${center.lng});
    node[place~"^(neighbourhood|quarter|suburb)$"](around:${r},${center.lat},${center.lng});
  );out center 180;`
  const data = await fetchWithFallback(q, OVERPASS_ENDPOINTS, query, signal)
  const seen = new Set<string>()
  return data.elements.flatMap(element => {
    const lat = element.lat ?? element.center?.lat, lng = element.lon ?? element.center?.lon, tags = element.tags ?? {}, name = tags.name?.trim()
    if (lat == null || lng == null || !name) return []
    const kind: WalkDestination['kind'] = tags.leisure ? 'park' : tags.natural ? 'water' : 'quiet'
    const key = `${kind}:${name.toLowerCase()}`; if (seen.has(key)) return []; seen.add(key)
    return [{ id: `walk-${element.type}-${element.id}`, label: name, areaLabel: name, lat, lng, kind, distanceM: Math.round(haversine(center, { lat, lng })) }]
  }).filter(item => item.distanceM <= r).sort((a, b) => a.distanceM - b.distanceM)
}
