import { cachedJson } from './http'
import { fbiBaselineForState, type StateSafetyBaseline } from '../data/fbiStateSafety'

export type SafetyBar = { label: string; count: number }
export type SafetyPoint = { lat: number; lng: number }
export type SafetyCity = 'nyc' | 'sf' | 'other'
export type CitySafetyReport = {
  city: SafetyCity
  live: boolean
  sourceLabel: string
  sourceUrl: string
  asOf: string
  summary: string
  totalNearby?: number
  /** Real incident coordinates returned by the live NYPD/SFPD feeds, used by the WebGL safety heatmap. */
  points: SafetyPoint[]
  categories: SafetyBar[]
  bias: SafetyBar[]
  trend: SafetyBar[]
  borough?: string
  notice?: string
  partial: string[]
  baseline?: StateSafetyBaseline
}

export const OTHER_US_SAFETY_NOTICE = 'Live street-level police open data is active for NYC & San Francisco; other US cities coming soon.'
export const FBI_CDE_URL = 'https://cde.ucr.cjis.gov/'
const NYC_HATE_URL = 'https://data.cityofnewyork.us/resource/bqiq-cu78.json?$limit=200&$order=record_create_date%20DESC'
const NYC_COMPLAINTS_BASE = 'https://data.cityofnewyork.us/resource/5uac-w243.json'
const SF_INCIDENTS_BASE = 'https://data.sfgov.org/resource/wg3w-h783.json'
const NYC_OPEN_DATA = 'https://data.cityofnewyork.us/Public-Safety/NYPD-Complaints-Historic/5uac-w243'
const SF_OPEN_DATA = 'https://data.sfgov.org/Public-Safety/SFPD-Incident-Reports-2018-to-Present/wg3w-h783'

type UnknownRow = Record<string, unknown>
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const titleCase = (value: string) => value.toLowerCase().replace(/\b\w/g, char => char.toUpperCase()).replace(/\bAnti-/g, 'Anti-')

/** Count real rows by a string field; never fabricates missing categories. */
export function aggregateCounts(rows: UnknownRow[], field: string, limit = 6): SafetyBar[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const raw = text(row[field])
    if (!raw || raw === '(null)' || raw.toLowerCase() === 'unknown') continue
    const label = titleCase(raw)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, limit)
}

export function monthlyTrend(rows: UnknownRow[], fields: string[], limit = 6): SafetyBar[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const raw = fields.map(field => text(row[field])).find(Boolean) ?? ''
    const month = raw.match(/^\d{4}-\d{2}/)?.[0]
    if (month) counts.set(month, (counts.get(month) ?? 0) + 1)
  }
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-limit).map(([month, count]) => ({ label: month.slice(5) + '/' + month.slice(2, 4), count }))
}

export function detectLiveCity(center: { lat: number; lng: number }): SafetyCity {
  if (center.lat >= 40.49 && center.lat <= 40.93 && center.lng >= -74.27 && center.lng <= -73.68) return 'nyc'
  if (center.lat >= 37.70 && center.lat <= 37.84 && center.lng >= -122.52 && center.lng <= -122.35) return 'sf'
  return 'other'
}

export function nycBoroughFromLabel(label = ''): string | undefined {
  const lower = label.toLowerCase()
  if (/staten island|\brichmond\b/.test(lower)) return 'Staten Island'
  if (/manhattan|new york county/.test(lower)) return 'Manhattan'
  if (/brooklyn|\bkings\b/.test(lower)) return 'Brooklyn'
  if (/queens/.test(lower)) return 'Queens'
  if (/bronx/.test(lower)) return 'Bronx'
  return undefined
}

const BOROUGH_MATCH: Record<string, { county: string; patrol: string }> = {
  Manhattan: { county: 'NEW YORK', patrol: 'MANHATTAN' }, Brooklyn: { county: 'KINGS', patrol: 'BKLYN' }, Queens: { county: 'QUEENS', patrol: 'QUEENS' },
  Bronx: { county: 'BRONX', patrol: 'BRONX' }, 'Staten Island': { county: 'RICHMOND', patrol: 'STATEN' }
}

export function parseNycHate(rows: UnknownRow[], borough?: string): SafetyBar[] {
  const match = borough ? BOROUGH_MATCH[borough] : undefined
  const scoped = match ? rows.filter(row => {
    const county = text(row.county).toUpperCase(), patrol = text(row.patrol_borough_name).toUpperCase()
    return county === match.county || patrol.includes(match.patrol)
  }) : rows
  return aggregateCounts(scoped, 'bias_motive_description', 7)
}

export function parseNycComplaints(rows: UnknownRow[]): SafetyBar[] {
  return aggregateCounts(rows, 'ofns_desc', 7)
}

export function parseSfIncidents(rows: UnknownRow[]): SafetyBar[] {
  return aggregateCounts(rows, 'incident_category', 7)
}

const finiteNumber = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || !value.trim()) return null
  const parsed = Number(value.trim())
  return Number.isFinite(parsed) ? parsed : null
}

/** Extract only coordinates actually present in official records. Invalid rows are skipped, never guessed. */
export function parseSafetyPoints(rows: UnknownRow[], options: { latField?: string; lngField?: string; pointField?: string; order?: 'latlng' | 'lnglat' }): SafetyPoint[] {
  const points: SafetyPoint[] = []
  for (const row of rows) {
    let lat: number | null = null
    let lng: number | null = null
    if (options.latField && options.lngField) {
      lat = finiteNumber(row[options.latField])
      lng = finiteNumber(row[options.lngField])
    }
    if ((lat == null || lng == null) && options.pointField) {
      const raw = text(row[options.pointField])
      const numbers = raw.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []
      if (numbers.length >= 2 && numbers.every(Number.isFinite)) {
        if (options.order === 'lnglat') { lng = numbers[0]; lat = numbers[1] }
        else { lat = numbers[0]; lng = numbers[1] }
      }
    }
    if (lat != null && lng != null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) points.push({ lat, lng })
  }
  return points
}

export function parseNycComplaintPoints(rows: UnknownRow[]): SafetyPoint[] {
  return parseSafetyPoints(rows, { latField: 'latitude', lngField: 'longitude', pointField: 'lat_lon', order: 'latlng' })
}

export function parseNycHatePoints(rows: UnknownRow[], borough?: string): SafetyPoint[] {
  const match = borough ? BOROUGH_MATCH[borough] : undefined
  const scoped = match ? rows.filter(row => {
    const county = text(row.county).toUpperCase(), patrol = text(row.patrol_borough_name).toUpperCase()
    return county === match.county || patrol.includes(match.patrol)
  }) : rows
  return parseSafetyPoints(scoped, { latField: 'latitude', lngField: 'longitude', pointField: 'lat_lon', order: 'latlng' })
}

export function parseSfPoints(rows: UnknownRow[]): SafetyPoint[] {
  return parseSafetyPoints(rows, { latField: 'latitude', lngField: 'longitude', pointField: 'point', order: 'lnglat' })
}

function inferStateCode(label = '') {
  const lower = label.toLowerCase()
  const names = ['alabama','alaska','arizona','arkansas','california','colorado','connecticut','delaware','district of columbia','florida','georgia','hawaii','idaho','illinois','indiana','iowa','kansas','kentucky','louisiana','maine','maryland','massachusetts','michigan','minnesota','mississippi','missouri','montana','nebraska','nevada','new hampshire','new jersey','new mexico','new york','north carolina','north dakota','ohio','oklahoma','oregon','pennsylvania','rhode island','south carolina','south dakota','tennessee','texas','utah','vermont','virginia','washington','west virginia','wisconsin','wyoming']
  return names.find(name => new RegExp(`(?:^|[,\\s])${name}(?:$|[,\\s])`).test(lower)) ?? (lower.includes('nyc') || lower.includes('brooklyn') || lower.includes('manhattan') ? 'new york' : lower.includes('san francisco') ? 'california' : undefined)
}

export async function fetchCitySafety(center: { lat: number; lng: number }, location: { stateCode?: string; label?: string } = {}, signal?: AbortSignal): Promise<CitySafetyReport> {
  const city = detectLiveCity(center)
  const baseline = fbiBaselineForState(location.stateCode) ?? fbiBaselineForState(inferStateCode(location.label))
  const base = { baseline, partial: [] as string[], points: [] as SafetyPoint[], categories: [] as SafetyBar[], bias: [] as SafetyBar[], trend: [] as SafetyBar[] }
  if (city === 'nyc') {
    const borough = nycBoroughFromLabel(location.label)
    const where = encodeURIComponent(`within_circle(lat_lon,${center.lat.toFixed(5)},${center.lng.toFixed(5)},1000)`)
    const complaintsUrl = `${NYC_COMPLAINTS_BASE}?$limit=150&$order=cmplnt_fr_dt%20DESC&$where=${where}`
    const [hate, complaints] = await Promise.allSettled([cachedJson<UnknownRow[]>(NYC_HATE_URL, { signal, timeoutMs: 12000 }), cachedJson<UnknownRow[]>(complaintsUrl, { signal, timeoutMs: 12000 })])
    const partial: string[] = []
    if (hate.status === 'rejected') partial.push('NYPD hate-crime feed busy')
    if (complaints.status === 'rejected') partial.push('NYPD nearby complaints feed busy')
    const bias = hate.status === 'fulfilled' ? parseNycHate(hate.value, borough) : []
    const categories = complaints.status === 'fulfilled' ? parseNycComplaints(complaints.value) : []
    const live = hate.status === 'fulfilled' || complaints.status === 'fulfilled'
    const points = [
      ...(complaints.status === 'fulfilled' ? parseNycComplaintPoints(complaints.value) : []),
      ...(hate.status === 'fulfilled' ? parseNycHatePoints(hate.value, borough) : [])
    ]
    return { ...base, city, live, points, sourceLabel: 'NYPD Open Data', sourceUrl: NYC_OPEN_DATA, asOf: 'Recent reports · refreshed live', borough, bias, categories, totalNearby: complaints.status === 'fulfilled' ? complaints.value.length : undefined, summary: live ? `Real NYPD reports${borough ? ` in ${borough}` : ' citywide'}: up to 200 latest hate-crime records and complaints within 1 km.` : 'NYPD open data is busy — showing the statewide FBI baseline instead; no numbers are invented.', notice: live ? undefined : 'NYPD Open Data is temporarily busy. Try again in a moment.', partial }
  }
  if (city === 'sf') {
    const where = encodeURIComponent(`within_circle(point,${center.lat.toFixed(5)},${center.lng.toFixed(5)},800)`)
    const url = `${SF_INCIDENTS_BASE}?$limit=150&$order=incident_datetime%20DESC&$where=${where}`
    try {
      const rows = await cachedJson<UnknownRow[]>(url, { signal, timeoutMs: 12000 })
      return { ...base, city, live: true, points: parseSfPoints(rows), sourceLabel: 'SFPD Open Data', sourceUrl: SF_OPEN_DATA, asOf: 'Recent reports · refreshed live', categories: parseSfIncidents(rows), trend: monthlyTrend(rows, ['incident_datetime', 'incident_date', 'report_datetime']), totalNearby: rows.length, summary: 'Real SFPD incident reports within 800 m, grouped by the department’s incident categories.' }
    } catch (error) {
      if (signal?.aborted) throw error
      return { ...base, city, live: false, sourceLabel: 'SFPD Open Data', sourceUrl: SF_OPEN_DATA, asOf: 'Feed unavailable', summary: 'SFPD Open Data is busy — showing the statewide FBI baseline instead; no numbers are invented.', notice: 'SFPD Open Data is temporarily busy. Try again in a moment.', partial: ['SFPD incident feed busy'] }
    }
  }
  return { ...base, city, live: false, sourceLabel: 'FBI Crime Data Explorer', sourceUrl: FBI_CDE_URL, asOf: '2024 statewide baseline', summary: 'Street-level police feeds are live in NYC & San Francisco. Elsewhere stoop shows the cited statewide FBI baseline.', notice: OTHER_US_SAFETY_NOTICE }
}
