import type { AirQuality, POI, ScoutData, Weather, Place } from './services/types'
import type { OSRMRoute, TravelMode } from './services/osrm'
import type { Listing } from './services/listings'
import type { FairSpotResult } from './engine/fairSpot'
import type { CalmRoute, WalkAdvisory } from './engine/calmWalk'
import type { LivabilityResult } from './engine/livability'

export type Mode = 'home' | 'scout' | 'fair' | 'calm'
export type Currency = '₹' | '$' | '£' | '€'
export type FairOrigin = Place & { letter: string; color: string }
export type FairOutcome = {
  result: FairSpotResult
  routes: { origin: FairOrigin; route: OSRMRoute | null; etaSeconds: number }[]
  venues: POI[]
  partial: string[]
  mode: TravelMode
  buildings?: never
}
export type CalmOutcome = {
  routes: OSRMRoute[]
  scored: CalmRoute[]
  fastest: CalmRoute
  calmest: CalmRoute
  hasAlternative: boolean
  sameRoute: boolean
  air: AirQuality | null
  weather: Weather | null
  advisory: WalkAdvisory
  partial: string[]
  mode: 'foot'
}
export type SavedPlace = { data: ScoutData; result: LivabilityResult; currency: Currency }
export type SavedListing = { listing: Listing; data: ScoutData; result: LivabilityResult }

export type FeedName = 'OSM' | 'OSRM' | 'Open-Meteo' | 'Wiki'
export type FeedState = 'live' | 'busy' | 'idle'
export type FeedStatus = Record<FeedName, FeedState>
export type CalmPreset = { id: string; city: string; title: string; start: Place; dest: Place }
export type FairPreset = { id: string; city: string; title: string; mode: TravelMode; origins: Omit<FairOrigin, 'letter' | 'color'>[] }
