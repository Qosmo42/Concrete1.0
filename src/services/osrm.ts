import { cachedJson } from './http'
import type { LatLng } from './types'
export type OSRMRoute = { distanceM: number; durationS: number; coordinates: [number, number][] }
export type TravelMode = 'walk' | 'drive' | 'cycle'

/**
 * OSRM public routing hosts.
 * - Drive: router.project-osrm.org (car profile).
 * - Walk / Cycle: FOSSGIS routed-foot / routed-bike. The OSRM demo server silently serves
 *   car times for every profile, so we do NOT relabel those as walking or cycling.
 */
export function routingBase(mode: TravelMode) {
  if (mode === 'walk') return 'https://routing.openstreetmap.de/routed-foot'
  if (mode === 'cycle') return 'https://routing.openstreetmap.de/routed-bike'
  return 'https://router.project-osrm.org'
}

const coord = (p: LatLng) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`
type ApiRoute = { distance: number; duration: number; geometry: { coordinates: [number, number][] } }

export async function fetchRoutes(from: LatLng, to: LatLng, mode: TravelMode = 'drive', signal?: AbortSignal): Promise<OSRMRoute[]> {
  const url = `${routingBase(mode)}/route/v1/driving/${coord(from)};${coord(to)}?overview=full&geometries=geojson&alternatives=true&steps=false`
  const data = await cachedJson<{ code?: string; message?: string; routes?: ApiRoute[] }>(url, { signal })
  if (data.code !== 'Ok' || !data.routes?.length) throw new Error(data.message || 'OSRM returned no route')
  return data.routes.map(route => ({ distanceM: route.distance, durationS: route.duration, coordinates: route.geometry.coordinates }))
}

export async function fetchMatrix(mode: TravelMode, origins: LatLng[], destinations: LatLng[], signal?: AbortSignal): Promise<number[][]> {
  if (!origins.length || !destinations.length) throw new Error('OSRM matrix needs origins and destinations')
  const url = `${routingBase(mode)}/table/v1/driving/${[...origins, ...destinations].map(coord).join(';')}?sources=${origins.map((_, i) => i).join(';')}&destinations=${destinations.map((_, i) => i + origins.length).join(';')}`
  const data = await cachedJson<{ code?: string; message?: string; durations?: (number | null)[][] }>(url, { signal })
  if (data.code !== 'Ok' || !data.durations) throw new Error(data.message || 'OSRM returned no duration matrix')
  return data.durations.map(row => row.map(value => value == null || !Number.isFinite(value) ? Number.POSITIVE_INFINITY : value))
}
