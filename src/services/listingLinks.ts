import type { Place } from './types'

export type ListingLink = { label: string; url: string; short: string }

/** Deep-links open the live listing site at the scouted coordinates; stoop never scrapes listings. */
export function listingLinks(place: Pick<Place, 'lat' | 'lng'>): ListingLink[] {
  const { lat, lng } = place
  const query = `${lat},${lng}`
  return [
    { label: 'Zillow', short: 'Zillow', url: `https://www.zillow.com/homes/renting/${lat},${lng}_zm/` },
    { label: 'Google Maps', short: 'Google', url: `https://www.google.com/maps/search/?api=1&query=${query}` },
    { label: 'Rightmove', short: 'Rightmove', url: `https://www.rightmove.co.uk/property-to-rent/search.html?searchLocation=${encodeURIComponent(query)}` },
    { label: 'MagicBricks', short: 'MagicBricks', url: `https://www.magicbricks.com/property-for-rent/residential-real-estate?locality=${encodeURIComponent(query)}` }
  ]
}
