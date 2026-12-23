import { cachedJson } from './http'
import type { AirQuality, AirQualityHourly, LatLng, Weather } from './types'

export async function fetchWeather(center: LatLng, signal?: AbortSignal): Promise<Weather> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}&current=temperature_2m,wind_speed_10m&daily=uv_index_max,daylight_duration&timezone=auto&forecast_days=1`
  const data = await cachedJson<{ current: { temperature_2m: number; wind_speed_10m: number }; daily: { uv_index_max: number[]; daylight_duration: number[] } }>(url, { signal })
  return { temperatureC: data.current.temperature_2m, windKph: data.current.wind_speed_10m, uvIndex: data.daily.uv_index_max[0], daylightHours: +(data.daily.daylight_duration[0] / 3600).toFixed(1) }
}
export async function fetchAir(center: LatLng, signal?: AbortSignal): Promise<AirQuality> {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${center.lat}&longitude=${center.lng}&current=us_aqi,pm2_5,uv_index&timezone=auto`
  const data = await cachedJson<{ current: { us_aqi: number; pm2_5: number; uv_index?: number } }>(url, { signal })
  return { aqi: data.current.us_aqi, pm25: data.current.pm2_5, uvIndex: data.current.uv_index }
}

export async function fetchAirHourly(center: LatLng, signal?: AbortSignal): Promise<AirQualityHourly> {
  const airUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${center.lat}&longitude=${center.lng}&hourly=us_aqi,pm2_5&forecast_days=1&timezone=auto`
  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}&hourly=temperature_2m,uv_index&forecast_days=1&timezone=auto`
  const [airResult, weatherResult] = await Promise.allSettled([
    cachedJson<{ hourly?: { time?: string[]; us_aqi?: (number | null)[]; pm2_5?: (number | null)[] } }>(airUrl, { signal }),
    cachedJson<{ hourly?: { time?: string[]; temperature_2m?: (number | null)[]; uv_index?: (number | null)[] } }>(weatherUrl, { signal })
  ])
  if (airResult.status === 'rejected') throw airResult.reason
  const data = airResult.value
  const time = data.hourly?.time ?? []
  const clean = (values: (number | null)[] | undefined) => values?.map(value => Number.isFinite(value as number) ? Number(value) : 0) ?? []
  if (!time.length) throw new Error('Open-Meteo hourly air unavailable')
  const weather = weatherResult.status === 'fulfilled' ? weatherResult.value.hourly : undefined
  const weatherTimes = weather?.time ?? []
  const aligned = (values: (number | null)[] | undefined) => {
    if (!values?.length) return []
    if (weatherTimes.length === time.length) return clean(values)
    return time.map(stamp => {
      const index = weatherTimes.indexOf(stamp)
      return index >= 0 && Number.isFinite(values[index] as number) ? Number(values[index]) : 0
    })
  }
  return { time, usAqi: clean(data.hourly?.us_aqi), pm25: clean(data.hourly?.pm2_5), uvIndex: aligned(weather?.uv_index), temperatureC: aligned(weather?.temperature_2m) }
}
