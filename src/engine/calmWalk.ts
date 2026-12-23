import type { AirQuality, LatLng, POI, RouteEnvironment, Weather } from '../services/types'
import type { OSRMRoute } from '../services/osrm'

export type CalmRoute = {
  route: OSRMRoute
  score: number
  durationMin: number
  distanceKm: number
  /** Share of sampled route points within 60m of an OSM major road, 0..1, or null if OSM roads were unavailable. */
  highwayExposure: number | null
  /** Combined park + quiet-path proximity, 0..1, or null when both OSM layers were unavailable. */
  greenProximity: number | null
  parkProximity: number | null
  quietPathShare: number | null
  summary: string
}
export type WalkAdvisory = { tone: 'emerald' | 'amber' | 'crimson' | 'slate'; headline: string; detail: string; aqiLabel: string; uvLabel: string }

const HIGHWAY_BUFFER_M = 60
const PARK_BUFFER_M = 120
const FOOTPATH_BUFFER_M = 35
const clamp01 = (n: number) => Math.max(0, Math.min(1, n))

type XY = { x: number; y: number }
function projector(origin: LatLng) {
  const mPerLng = 111320 * Math.cos(origin.lat * Math.PI / 180)
  return (p: LatLng): XY => ({ x: (p.lng - origin.lng) * mPerLng, y: (p.lat - origin.lat) * 111320 })
}

/** Even-distance sampling along a route so long straight segments and dense vertices count equally. */
export function sampleRoute(coordinates: [number, number][], maxSamples = 72): LatLng[] {
  if (coordinates.length <= 2) return coordinates.map(([lng, lat]) => ({ lat, lng }))
  const points = coordinates.map(([lng, lat]) => ({ lat, lng }))
  const lengths: number[] = []
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    const d = Math.hypot((b.lng - a.lng) * 111320 * Math.cos(a.lat * Math.PI / 180), (b.lat - a.lat) * 111320)
    lengths.push(d); total += d
  }
  if (total === 0) return [points[0]]
  const count = Math.max(2, Math.min(maxSamples, points.length))
  const samples: LatLng[] = []
  let seg = 0, walked = 0
  for (let i = 0; i < count; i++) {
    const target = (total * i) / (count - 1)
    while (seg < lengths.length - 1 && walked + lengths[seg] < target) { walked += lengths[seg]; seg++ }
    const t = lengths[seg] === 0 ? 0 : Math.max(0, Math.min(1, (target - walked) / lengths[seg]))
    const a = points[seg], b = points[Math.min(seg + 1, points.length - 1)]
    samples.push({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t })
  }
  return samples
}

function pointSegmentDistance(p: XY, a: XY, b: XY) {
  const dx = b.x - a.x, dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}
function distanceToLines(p: XY, lines: XY[][]) {
  let min = Infinity
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const d = pointSegmentDistance(p, line[i - 1], line[i]); if (d < min) min = d
  }
  return min
}
function pointInRing(p: XY, ring: XY[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / ((b.y - a.y) || 1e-9) + a.x) inside = !inside
  }
  return inside
}
function distanceToParks(p: XY, rings: XY[][]) {
  let min = Infinity
  for (const ring of rings) {
    if (ring.length >= 3 && pointInRing(p, ring)) return 0
    const d = distanceToLines(p, [ring]); if (d < min) min = d
  }
  return min
}

export function scoreCalmRoute(route: OSRMRoute, environment: RouteEnvironment, air: AirQuality | null): CalmRoute {
  const samples = sampleRoute(route.coordinates)
  const mid = samples[Math.floor(samples.length / 2)] ?? { lat: 0, lng: 0 }
  const project = projector(mid)
  const points = samples.map(project)
  const highways = environment.highways.map(w => w.coordinates.map(([lng, lat]) => project({ lat, lng })))
  const footpaths = environment.footpaths.map(w => w.coordinates.map(([lng, lat]) => project({ lat, lng })))
  const parks = environment.parks.map(p => p.ring.map(([lng, lat]) => project({ lat, lng })))

  const highwayExposure = environment.available.highways
    ? points.filter(p => highways.length > 0 && distanceToLines(p, highways) <= HIGHWAY_BUFFER_M).length / points.length : null
  const parkProximity = environment.available.parks
    ? points.filter(p => parks.length > 0 && distanceToParks(p, parks) <= PARK_BUFFER_M).length / points.length : null
  const quietPathShare = environment.available.footpaths
    ? points.filter(p => footpaths.length > 0 && distanceToLines(p, footpaths) <= FOOTPATH_BUFFER_M).length / points.length : null
  let greenProximity: number | null = null
  if (parkProximity != null && quietPathShare != null) greenProximity = 0.75 * parkProximity + 0.25 * quietPathShare
  else if (parkProximity != null) greenProximity = parkProximity
  else if (quietPathShare != null) greenProximity = quietPathShare

  // Neutral 0.5 is used only for unavailable feeds, and never shown as a measured zero.
  const roadCalm = highwayExposure == null ? 0.5 : 1 - highwayExposure
  const greenCalm = greenProximity == null ? 0.5 : greenProximity
  const airCalm = air ? clamp01(1 - Math.max(0, air.aqi - 25) / 100) : 0.5
  const speedCalm = clamp01(1 - route.durationS / (6 * 3600))
  const score = Math.round(100 * (0.42 * roadCalm + 0.32 * greenCalm + 0.16 * airCalm + 0.10 * speedCalm))
  return {
    route, score,
    durationMin: +(route.durationS / 60).toFixed(1),
    distanceKm: +(route.distanceM / 1000).toFixed(2),
    highwayExposure, greenProximity, parkProximity, quietPathShare,
    summary: `${score}/100 calm · ${highwayExposure == null ? 'road exposure n/a' : `${Math.round(highwayExposure * 100)}% near major roads`} · ${greenProximity == null ? 'green proximity n/a' : `${Math.round(greenProximity * 100)}% green/quiet proximity`}`
  }
}

export function chooseRoutes(routes: OSRMRoute[], environment: RouteEnvironment, air: AirQuality | null) {
  if (!routes.length) throw new Error('No OSRM routes to compare')
  const scored = routes.map(route => scoreCalmRoute(route, environment, air))
  const fastest = scored.reduce((a, b) => a.route.durationS <= b.route.durationS ? a : b)
  const calmest = scored.reduce((a, b) => b.score > a.score || (b.score === a.score && b.route.durationS < a.route.durationS) ? b : a)
  return { scored, fastest, calmest, hasAlternative: scored.length > 1, sameRoute: calmest === fastest }
}

function aqiBand(aqi: number) {
  if (aqi <= 50) return { label: 'Good', tone: 'emerald' as const }
  if (aqi <= 100) return { label: 'Moderate', tone: 'amber' as const }
  if (aqi <= 150) return { label: 'Unhealthy for sensitive groups', tone: 'crimson' as const }
  if (aqi <= 200) return { label: 'Unhealthy', tone: 'crimson' as const }
  return { label: 'Very unhealthy', tone: 'crimson' as const }
}
function uvBand(uv: number) {
  if (uv < 3) return { label: 'Low', tone: 'emerald' as const }
  if (uv < 6) return { label: 'Moderate', tone: 'amber' as const }
  if (uv < 8) return { label: 'High', tone: 'amber' as const }
  if (uv < 11) return { label: 'Very high', tone: 'crimson' as const }
  return { label: 'Extreme', tone: 'crimson' as const }
}

/** Plain-English advisory grounded in the live Open-Meteo readings. */
export function walkAdvisory(air: AirQuality | null, weather: Weather | null): WalkAdvisory {
  const uv = air?.uvIndex ?? weather?.uvIndex ?? null
  const aqiLabel = air ? `${air.aqi} · ${aqiBand(air.aqi).label}` : 'Unavailable'
  const uvLabel = uv == null ? 'Unavailable' : `${uv} · ${uvBand(uv).label}`
  const readings = [
    air ? `US AQI ${air.aqi}` : 'AQI unavailable',
    air ? `PM2.5 ${air.pm25} µg/m³` : null,
    uv != null ? `UV ${uv}` : 'UV unavailable',
    weather ? `${weather.temperatureC}°C` : null
  ].filter(Boolean).join(' · ')
  if (!air && uv == null) return { tone: 'slate', headline: 'Live air & UV feeds are busy', detail: `${readings}. No air or UV claim is being made.`, aqiLabel, uvLabel }
  const aqi = air?.aqi ?? 0
  const uvValue = uv ?? 0
  let tone: WalkAdvisory['tone'] = 'emerald'
  if (aqi > 100 || uvValue >= 8) tone = 'crimson'
  else if (aqi > 50 || uvValue >= 6) tone = 'amber'
  let headline = 'Good air & low UV — a comfortable walk window'
  if (aqi > 150) headline = 'Air is unhealthy — keep this walk short and easy'
  else if (aqi > 100) headline = 'Air is unhealthy for sensitive groups — take it easier'
  else if (uvValue >= 8) headline = 'Very high UV — seek shade and cover up'
  else if (aqi > 50 && uvValue >= 6) headline = 'Moderate air & high UV — ease the pace and seek shade'
  else if (aqi > 50) headline = 'Moderate air — sensitive walkers may prefer to take it easier'
  else if (uvValue >= 6) headline = 'High UV — choose shade and sun protection'
  else if (uvValue >= 3) headline = 'Good air · moderate UV — enjoy with some sun cover'
  return { tone, headline, detail: `${readings} · Open-Meteo live`, aqiLabel, uvLabel }
}
