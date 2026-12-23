import { fetchScoutOSM } from './overpass'
import { fetchAir, fetchWeather } from './openMeteo'
import { fetchWiki } from './wiki'
import type { Place, ScoutData } from './types'

export type LoadedPlace = { data: ScoutData; availability: { poi: boolean; noise: boolean } }

/** Loads the same live block feeds used by Scout Street without touching UI state. */
export async function fetchPlaceData(target: Place, options: { includeWiki?: boolean; signal?: AbortSignal } = {}): Promise<LoadedPlace> {
  const { signal, includeWiki = false } = options
  const [osm, weather, air, wiki] = await Promise.allSettled([
    fetchScoutOSM(target, signal), fetchWeather(target, signal), fetchAir(target, signal), includeWiki ? fetchWiki(target, signal) : Promise.resolve(null)
  ])
  const data: ScoutData = { place: target, poi: [], buildings: [], noise: [], weather: null, air: null, wiki: null, partial: [], scanRadiusM: 600 }
  let availability = { poi: false, noise: false }
  if (osm.status === 'fulfilled') { data.poi = osm.value.poi; data.noise = osm.value.noise; data.noiseHeat = osm.value.noiseHeat; data.scanRadiusM = osm.value.radiusM; availability = osm.value.availability; data.partial.push(...osm.value.partial) }
  else data.partial.push('Overpass busy — live amenities unavailable')
  if (weather.status === 'fulfilled') data.weather = weather.value; else data.partial.push('Weather unavailable')
  if (air.status === 'fulfilled') data.air = air.value; else data.partial.push('AQI unavailable')
  if (includeWiki) { if (wiki.status === 'fulfilled') data.wiki = wiki.value; else data.partial.push('Wikipedia unavailable') }
  return { data, availability }
}
