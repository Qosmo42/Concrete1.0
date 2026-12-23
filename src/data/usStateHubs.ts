import type { Place } from '../services/types'

/**
 * Primary urban residential metro center for each U.S. state + DC.
 *
 * Why this exists: Nominatim returns the geometric centroid of a state polygon when
 * a user searches by state name (e.g. "Ohio" -> rural cornfields near Croton/Appleton, OH).
 * Snapping state-only queries to the state's primary metro center ensures real live OSM
 * streets, groceries, transit, parks, and noise sources are inspected instead of farmland.
 */
export type StateHub = {
  code: string
  stateName: string
  city: string
  lat: number
  lng: number
}

export const US_STATE_HUBS: StateHub[] = [
  { code: 'AL', stateName: 'Alabama', city: 'Birmingham', lat: 33.5186, lng: -86.8104 },
  { code: 'AK', stateName: 'Alaska', city: 'Anchorage', lat: 61.2181, lng: -149.9003 },
  { code: 'AZ', stateName: 'Arizona', city: 'Phoenix', lat: 33.4484, lng: -112.074 },
  { code: 'AR', stateName: 'Arkansas', city: 'Little Rock', lat: 34.7465, lng: -92.2896 },
  { code: 'CA', stateName: 'California', city: 'San Francisco', lat: 37.7599, lng: -122.4268 },
  { code: 'CO', stateName: 'Colorado', city: 'Denver', lat: 39.7392, lng: -104.9903 },
  { code: 'CT', stateName: 'Connecticut', city: 'New Haven', lat: 41.3083, lng: -72.9279 },
  { code: 'DE', stateName: 'Delaware', city: 'Wilmington', lat: 39.7447, lng: -75.5484 },
  { code: 'DC', stateName: 'District of Columbia', city: 'Washington', lat: 38.9072, lng: -77.0369 },
  { code: 'FL', stateName: 'Florida', city: 'Miami', lat: 25.7617, lng: -80.1918 },
  { code: 'GA', stateName: 'Georgia', city: 'Atlanta', lat: 33.749, lng: -84.388 },
  { code: 'HI', stateName: 'Hawaii', city: 'Honolulu', lat: 21.3069, lng: -157.8583 },
  { code: 'ID', stateName: 'Idaho', city: 'Boise', lat: 43.615, lng: -116.2023 },
  { code: 'IL', stateName: 'Illinois', city: 'Chicago', lat: 41.8781, lng: -87.6298 },
  { code: 'IN', stateName: 'Indiana', city: 'Indianapolis', lat: 39.7684, lng: -86.1581 },
  { code: 'IA', stateName: 'Iowa', city: 'Des Moines', lat: 41.5868, lng: -93.625 },
  { code: 'KS', stateName: 'Kansas', city: 'Kansas City', lat: 39.1141, lng: -94.6275 },
  { code: 'KY', stateName: 'Kentucky', city: 'Louisville', lat: 38.2527, lng: -85.7585 },
  { code: 'LA', stateName: 'Louisiana', city: 'New Orleans', lat: 29.9511, lng: -90.0715 },
  { code: 'ME', stateName: 'Maine', city: 'Portland', lat: 43.6591, lng: -70.2568 },
  { code: 'MD', stateName: 'Maryland', city: 'Baltimore', lat: 39.2904, lng: -76.6122 },
  { code: 'MA', stateName: 'Massachusetts', city: 'Boston', lat: 42.3601, lng: -71.0589 },
  { code: 'MI', stateName: 'Michigan', city: 'Detroit', lat: 42.3314, lng: -83.0458 },
  { code: 'MN', stateName: 'Minnesota', city: 'Minneapolis', lat: 44.9778, lng: -93.265 },
  { code: 'MS', stateName: 'Mississippi', city: 'Jackson', lat: 32.2988, lng: -90.1848 },
  { code: 'MO', stateName: 'Missouri', city: 'St. Louis', lat: 38.627, lng: -90.1994 },
  { code: 'MT', stateName: 'Montana', city: 'Missoula', lat: 46.8721, lng: -113.994 },
  { code: 'NE', stateName: 'Nebraska', city: 'Omaha', lat: 41.2565, lng: -95.9345 },
  { code: 'NV', stateName: 'Nevada', city: 'Las Vegas', lat: 36.1699, lng: -115.1398 },
  { code: 'NH', stateName: 'New Hampshire', city: 'Manchester', lat: 42.9956, lng: -71.4548 },
  { code: 'NJ', stateName: 'New Jersey', city: 'Jersey City', lat: 40.7178, lng: -74.0431 },
  { code: 'NM', stateName: 'New Mexico', city: 'Albuquerque', lat: 35.0844, lng: -106.6504 },
  { code: 'NY', stateName: 'New York', city: 'New York City', lat: 40.7219, lng: -73.9872 },
  { code: 'NC', stateName: 'North Carolina', city: 'Charlotte', lat: 35.2271, lng: -80.8431 },
  { code: 'ND', stateName: 'North Dakota', city: 'Fargo', lat: 46.8772, lng: -96.7898 },
  { code: 'OH', stateName: 'Ohio', city: 'Columbus', lat: 39.9612, lng: -82.9988 },
  { code: 'OK', stateName: 'Oklahoma', city: 'Oklahoma City', lat: 35.4676, lng: -97.5164 },
  { code: 'OR', stateName: 'Oregon', city: 'Portland', lat: 45.5152, lng: -122.6784 },
  { code: 'PA', stateName: 'Pennsylvania', city: 'Philadelphia', lat: 39.9526, lng: -75.1652 },
  { code: 'RI', stateName: 'Rhode Island', city: 'Providence', lat: 41.824, lng: -71.4128 },
  { code: 'SC', stateName: 'South Carolina', city: 'Charleston', lat: 32.7765, lng: -79.9311 },
  { code: 'SD', stateName: 'South Dakota', city: 'Sioux Falls', lat: 43.546, lng: -96.7313 },
  { code: 'TN', stateName: 'Tennessee', city: 'Nashville', lat: 36.1627, lng: -86.7816 },
  { code: 'TX', stateName: 'Texas', city: 'Austin', lat: 30.2672, lng: -97.7431 },
  { code: 'UT', stateName: 'Utah', city: 'Salt Lake City', lat: 40.7608, lng: -111.891 },
  { code: 'VT', stateName: 'Vermont', city: 'Burlington', lat: 44.4759, lng: -73.2121 },
  { code: 'VA', stateName: 'Virginia', city: 'Richmond', lat: 37.5407, lng: -77.436 },
  { code: 'WA', stateName: 'Washington', city: 'Seattle', lat: 47.6062, lng: -122.3321 },
  { code: 'WV', stateName: 'West Virginia', city: 'Charleston', lat: 38.3498, lng: -81.6326 },
  { code: 'WI', stateName: 'Wisconsin', city: 'Madison', lat: 43.0731, lng: -89.4012 },
  { code: 'WY', stateName: 'Wyoming', city: 'Cheyenne', lat: 41.14, lng: -104.8202 }
]

const BY_NAME = new Map(US_STATE_HUBS.map(hub => [hub.stateName.toLowerCase(), hub]))

/**
 * If a geocoded place is a bare U.S. state centroid (e.g. "Ohio, United States"),
 * resolve it to that state's primary metro residential center so live OSM street,
 * transit, grocery, park, and noise scans hit real neighborhoods instead of farmland.
 */
export function resolveStateCentroidToMetro(place: Place): Place {
  const firstSegment = place.label.split(',')[0].trim().toLowerCase()
  const hub = BY_NAME.get(firstSegment)
  if (!hub) return place
  // Only snap state-level queries (e.g. "Ohio" or "Ohio, United States"), never a specific city like "New York, NY" when already near NYC
  const segments = place.label.split(',').map(s => s.trim().toLowerCase())
  const isBareState = segments.length <= 2 && (segments.length === 1 || segments[1] === 'united states' || segments[1] === 'usa' || segments[1] === 'us')
  if (!isBareState) return place
  return {
    ...place,
    id: `state-hub-${hub.code.toLowerCase()}`,
    label: `${hub.city}, ${hub.stateName}`,
    areaLabel: `${hub.city}, ${hub.code}`,
    lat: hub.lat,
    lng: hub.lng,
    countryCode: 'us',
    stateCode: hub.code
  }
}
