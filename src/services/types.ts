export type LatLng = { lat: number; lng: number }
export type Place = { id: string; label: string; lat: number; lng: number; areaLabel?: string; countryCode?: string; stateCode?: string }
export type POI = { id: string; name: string; category: string; lat: number; lng: number; distanceM?: number; cuisine?: string; kind?: string; wikipedia?: string; wikidata?: string; image?: string; wikimediaCommons?: string }
export type NoiseSource = { id: string; name: string; type: string; distanceM: number; lat: number; lng: number }
export type Weather = { temperatureC: number; windKph: number; uvIndex: number; daylightHours: number }
export type AirQuality = { aqi: number; pm25: number; uvIndex?: number }
export type AirQualityHourly = { time: string[]; usAqi: number[]; pm25: number[]; uvIndex: number[]; temperatureC: number[] }
export type RouteGeoJSON = { type: 'Feature'; geometry: { type: 'LineString'; coordinates: [number, number][] }; properties: Record<string, unknown> }
export type Building = { id: string; coordinates: [number, number][]; height: number }
export type ScoutData = {
  place: Place
  poi: POI[]
  buildings: Building[]
  noise: NoiseSource[]
  /** Wider 1.5 km live OSM traffic/rail/bar points used only for the WebGL heatmap. */
  noiseHeat?: NoiseSource[]
  weather: Weather | null
  air: AirQuality | null
  wiki: { title: string; summary: string; url: string } | null
  partial: string[]
  scanRadiusM: number
}
/** A real OSM way with geometry as [lng, lat] pairs. */
export type OSMWay = { id: string; name: string; kind: string; coordinates: [number, number][] }
/** A closed OSM park/garden polygon. */
export type OSMPark = { id: string; name: string; kind: string; ring: [number, number][] }
export type RouteEnvironment = {
  highways: OSMWay[]
  footpaths: OSMWay[]
  parks: OSMPark[]
  available: { highways: boolean; footpaths: boolean; parks: boolean }
  partial: string[]
}
