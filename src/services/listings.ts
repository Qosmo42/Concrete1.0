import { PUBLIC_LISTINGS } from '../data/publicListings'
import type { Currency, SavedListing } from '../appTypes'

export type ListingSource = 'RentCast Live' | 'Public Dataset'
export type Listing = {
  id: string
  title: string
  address: string
  lat: number
  lng: number
  monthlyPrice: number
  currency: Currency
  beds: number
  baths: number
  sqft?: number
  source: ListingSource
  sourceDetail?: string
  asOf?: string
  listingUrl?: string
  imageUrl?: string
  stateCode?: string
}
export type ListingsResult = {
  listings: Listing[]
  mode: 'rentcast-live' | 'public-dataset' | 'unavailable'
  note: string
  radiusM: number
}

const RENTCAST_PROXY_ENDPOINT = '/api/listings'
const RENTCAST_CACHE_PREFIX = 'stoop:rentcast:v2:'
const RENTCAST_CACHE_TTL = 24 * 60 * 60 * 1000
const SAVED_LISTINGS_KEY = 'stoop_saved_listings_v1'
const rentcastCacheKey = (lat: number, lng: number) => `${RENTCAST_CACHE_PREFIX}${lat.toFixed(2)},${lng.toFixed(2)}`
const storage = (kind: 'session' | 'local') => {
  try { return kind === 'session' ? globalThis.sessionStorage : globalThis.localStorage } catch { return null }
}

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180
  const lat1 = a.lat * Math.PI / 180, lat2 = b.lat * Math.PI / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(h)))
}

/** U.S. bounds fallback: Nominatim's country code is authoritative when present. */
export function isUsLocation(place: { countryCode?: string | null; lat: number; lng: number }) {
  if (place.countryCode) return place.countryCode.trim().toLowerCase() === 'us'
  return place.lat >= 18 && place.lat <= 72 && place.lng >= -180 && place.lng <= -66
}

export function publicListingsNear(center: { lat: number; lng: number }, radiusM = 16000) {
  return PUBLIC_LISTINGS.filter(listing => distanceM(center, listing) <= radiusM)
    .sort((a, b) => distanceM(center, a) - distanceM(center, b))
}

export function loadSavedListings(localStorage?: Storage | null): SavedListing[] {
  try {
    const raw = (localStorage ?? storage('local'))?.getItem(SAVED_LISTINGS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is SavedListing => !!item && typeof item === 'object' && typeof (item as SavedListing).listing?.id === 'string' && typeof (item as SavedListing).result?.score === 'number').slice(-3)
  } catch { return [] }
}
export function saveSavedListings(items: SavedListing[], localStorage?: Storage | null) {
  try { (localStorage ?? storage('local'))?.setItem(SAVED_LISTINGS_KEY, JSON.stringify(items.slice(-3))) } catch { /* private mode */ }
}

type RentCastRow = {
  id?: string | number
  addressLine1?: string
  addressLine2?: string | null
  city?: string
  state?: string
  zipCode?: string
  latitude?: number
  longitude?: number
  price?: number
  bedrooms?: number
  bathrooms?: number
  squareFootage?: number
  listedDate?: string
  imageUrl?: string
  image?: string
}
type RentCastProxyPayload = { source?: 'rentcast' | 'fallback' | 'error'; listings?: RentCastRow[] }
const CURATED_PHOTOS = [
  'https://images.unsplash.com/photo-1501594907352-04cda38ebc29?auto=format&fit=crop&w=900&q=75',
  'https://images.unsplash.com/photo-1521747116042-5a810fda9664?auto=format&fit=crop&w=900&q=75',
  'https://images.unsplash.com/photo-1449034446853-66c86144b0ad?auto=format&fit=crop&w=900&q=75',
  'https://images.unsplash.com/photo-1522083165195-3424ed129620?auto=format&fit=crop&w=900&q=75',
  'https://images.unsplash.com/photo-1485871981521-5b1fd3805eee?auto=format&fit=crop&w=900&q=75',
  'https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=900&q=75'
]

/** Curated architectural fallback matched by city + bedroom count; the UI still falls back to an OSM map tile on error. */
export function curatedListingImage(city = '', beds = 1) {
  const seed = [...`${city.toLowerCase()}-${beds}`].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return CURATED_PHOTOS[seed % CURATED_PHOTOS.length]
}

/** Normalize real RentCast rows returned by our server proxy. Never runs in the browser against RentCast directly. */
export function mapRentCastRows(rows: RentCastRow[]): Listing[] {
  return rows.flatMap(row => {
    const lat = Number(row.latitude), lng = Number(row.longitude), price = Number(row.price)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(price) || price <= 0) return []
    const address = [row.addressLine1, row.addressLine2, [row.city, row.state, row.zipCode].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    const photo = typeof row.imageUrl === 'string' && row.imageUrl ? row.imageUrl : typeof row.image === 'string' && row.image ? row.image : curatedListingImage(row.city, Number(row.bedrooms ?? 1))
    return [{
      id: `rentcast-${row.id ?? `${lat.toFixed(5)}-${lng.toFixed(5)}`}`,
      title: row.addressLine1 || 'Active rental', address: address || 'RentCast active listing',
      lat, lng, monthlyPrice: Math.round(price), currency: '$' as Currency,
      beds: Number(row.bedrooms ?? 0), baths: Number(row.bathrooms ?? 0), sqft: row.squareFootage,
      source: 'RentCast Live' as const, sourceDetail: 'RentCast live long-term rental API via server proxy',
      asOf: row.listedDate ?? new Date().toISOString().slice(0, 10), stateCode: row.state, imageUrl: photo
    }]
  })
}

/**
 * Browser side of the secure proxy. The server owns the API key.
 * Results are cached in localStorage for 24 hours by coordinates rounded to 2 decimals.
 */
export async function fetchRentCastListings(center: { lat: number; lng: number }, signal?: AbortSignal): Promise<Listing[] | null> {
  const key = rentcastCacheKey(center.lat, center.lng), local = storage('local'), now = Date.now()
  try {
    const raw = local?.getItem(key)
    if (raw) {
      const cached = JSON.parse(raw) as { at: number; listings: Listing[] }
      if (now - cached.at < RENTCAST_CACHE_TTL && Array.isArray(cached.listings)) return cached.listings
    }
  } catch { /* malformed cache is ignored */ }
  const params = new URLSearchParams({ lat: center.lat.toFixed(2), lng: center.lng.toFixed(2), radius: '3', limit: '15' })
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 14000)
  const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  try {
    const response = await fetch(`${RENTCAST_PROXY_ENDPOINT}?${params}`, { headers: { Accept: 'application/json' }, signal: requestSignal })
    if (!response.ok) throw new Error(`Listings proxy ${response.status}`)
    const payload = await response.json() as RentCastProxyPayload
    if (payload.source !== 'rentcast') return null
    const listings = mapRentCastRows(Array.isArray(payload.listings) ? payload.listings : [])
    try { local?.setItem(key, JSON.stringify({ at: now, listings })) } catch { /* quota */ }
    return listings
  } finally { clearTimeout(timer) }
}

export async function fetchListings(center: { lat: number; lng: number; countryCode?: string | null }, options: { signal?: AbortSignal } = {}): Promise<ListingsResult> {
  if (!isUsLocation(center)) return { listings: [], mode: 'unavailable', radiusM: 0, note: 'Rental listings are currently available across all 50 US states.' }
  const publicNear = publicListingsNear(center)
  const unique = (...groups: Listing[][]) => {
    const seen = new Set<string>()
    return groups.flat().filter(item => { if (seen.has(item.id)) return false; seen.add(item.id); return true })
  }
  try {
    const live = await fetchRentCastListings(center, options.signal)
    if (live === null) {
      return publicNear.length
        ? { listings: publicNear, mode: 'public-dataset', radiusM: 16000, note: 'Cited public monthly-stay snapshot · nightly quote × 28. Live server feed is unavailable right now.' }
        : { listings: [], mode: 'unavailable', radiusM: 0, note: 'Live server feed is unavailable right now (not configured or subscription inactive). Zero-key snapshot covers San Francisco and New York.' }
    }
    const merged = unique(live, publicNear)
    if (live.length) return { listings: merged, mode: 'rentcast-live', radiusM: 4828, note: 'RentCast live active rentals via secure server proxy · cached up to 24 hours' }
    return publicNear.length
      ? { listings: publicNear, mode: 'public-dataset', radiusM: 16000, note: 'RentCast returned no active rentals nearby; showing the cited public monthly-stay snapshot.' }
      : { listings: [], mode: 'unavailable', radiusM: 4828, note: 'RentCast returned no active rentals nearby. Zero-key snapshot covers San Francisco and New York.' }
  } catch (error) {
    if (options.signal?.aborted) throw error
    return publicNear.length
      ? { listings: publicNear, mode: 'public-dataset', radiusM: 16000, note: 'Live listing feed busy — showing the cited public monthly-stay snapshot, not live MLS data.' }
      : { listings: [], mode: 'unavailable', radiusM: 0, note: 'Live listing feed busy right now — try again shortly. Nothing is invented.' }
  }
}

/** Live price-pill filter: budget applies only in the selected currency. */
export function filterListingsByBudget(listings: Listing[], maxMonthlyRent: number | null | undefined, currency: Currency) {
  if (maxMonthlyRent == null || !Number.isFinite(maxMonthlyRent) || maxMonthlyRent <= 0) return listings
  return listings.filter(listing => listing.currency === currency && listing.monthlyPrice <= maxMonthlyRent)
}

export function trueMonthlyCost(listing: Pick<Listing, 'monthlyPrice'>, roundTripFarePerWorkday?: number | null, workdaysPerMonth = 22) {
  const commute = roundTripFarePerWorkday != null && Number.isFinite(roundTripFarePerWorkday) && roundTripFarePerWorkday > 0
    ? Math.round(roundTripFarePerWorkday * workdaysPerMonth) : 0
  return { rent: Math.round(listing.monthlyPrice), commute, total: Math.round(listing.monthlyPrice + commute) }
}

export function sortListingsByTrueCost(listings: Listing[], roundTripFarePerWorkday?: number | null, workdaysPerMonth = 22) {
  return [...listings].sort((a, b) =>
    trueMonthlyCost(a, roundTripFarePerWorkday, workdaysPerMonth).total -
    trueMonthlyCost(b, roundTripFarePerWorkday, workdaysPerMonth).total)
}

export function pricePillLabel(listing: Pick<Listing, 'monthlyPrice' | 'currency'>) {
  const value = Math.round(listing.monthlyPrice)
  if (listing.currency === '₹' && value >= 1000) return `₹${Math.round(value / 1000)}k`
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)
  return `${listing.currency}${formatted}`
}
