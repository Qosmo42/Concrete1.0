import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, Footprints, PanelLeftClose, PanelLeftOpen, Search, Users } from 'lucide-react'
import TopBar from './components/TopBar'
import MapCanvas, { type CameraRequest, type MapListing } from './components/MapCanvas'
import HomePanel from './components/HomePanel'
import GuidedScoutPanel from './components/GuidedScoutPanel'
import GuidedFairPanel from './components/GuidedFairPanel'
import GuidedCalmPanel, { type WalkMapPick } from './components/GuidedCalmPanel'
import CalmWalkPanel from './components/CalmWalkPanel'
import CompareDrawer from './components/CompareDrawer'
import ProvenancePill from './components/ProvenancePill'
import Onboarding from './components/Onboarding'
import UtilityPill from './components/UtilityPill'
import PlaceDetailCard from './components/PlaceDetailCard'
import SpatialHud, { type CompareTarget } from './components/SpatialHud'
import { ListingCompareDrawer } from './components/ListingTools'
import type { LayerKey, LayerState } from './components/MapControlsPill'
import type { CalmOutcome, CalmPreset, Currency, FairOrigin, FairOutcome, FairPreset, FeedStatus, Mode, SavedListing, SavedPlace } from './appTypes'
import { logOut, loadSession, type Session } from './services/accounts'
import { reverseGeocode, searchAddress } from './services/geocoder'
import { fetchFairVenues, fetchRouteEnvironment, fetchScoutOSM } from './services/overpass'
import { fetchAir, fetchAirHourly, fetchWeather } from './services/openMeteo'
import { fetchRoutes, fetchMatrix, type OSRMRoute, type TravelMode } from './services/osrm'
import { fetchWiki } from './services/wiki'
import { fetchGuidePhotos, type PlacePhoto } from './services/photos'
import { loadShortlist, saveShortlist } from './services/shortlist'
import { distanceM, fetchListings, filterListingsByBudget, isUsLocation, loadSavedListings, publicListingsNear, saveSavedListings, type Listing } from './services/listings'
import { solveFairSpot } from './engine/fairSpot'
import { chooseRoutes, walkAdvisory } from './engine/calmWalk'
import { computeLivability, type Weights } from './engine/livability'
import type { Place, POI, RouteEnvironment, ScoutData } from './services/types'
import type { AirQualityHourly } from './services/types'
import { fetchCitySafety, type CitySafetyReport } from './services/safety'
import { US_STATE_INTEL, affordabilityForSalary, advanceScrubHour, clampScrubHour, themeForHour, usStateIntelFor, type HeatmapKind, type USStateIntel } from './data/usStateIntel'
import { resolveStateCentroidToMetro } from './data/usStateHubs'

const FAIR_COLORS = ['#2563eb', '#7c3aed', '#f97316', '#e11d48', '#0891b2']
const emptyData = (place: Place): ScoutData => ({ place, poi: [], buildings: [], noise: [], noiseHeat: [], weather: null, air: null, wiki: null, partial: [], scanRadiusM: 600 })
const reletter = (origins: Omit<FairOrigin, 'letter' | 'color'>[]): FairOrigin[] => origins.map((origin, index) => ({ ...origin, letter: String.fromCharCode(65 + index), color: FAIR_COLORS[index % FAIR_COLORS.length] }))
const idleFeeds: FeedStatus = { OSM: 'idle', OSRM: 'idle', 'Open-Meteo': 'idle', Wiki: 'idle' }
const errorText = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback
const MODE_LABEL: Record<Mode, string> = { home: 'Home', scout: 'Rent', fair: 'Commute', calm: 'Walk' }

const DEFAULT_EXPLORER_SESSION: Session = {
  kind: 'guest',
  firstName: 'Explorer',
  home: { id: 'default-sf', label: 'San Francisco · Mission District', areaLabel: 'Mission District', lat: 37.7599, lng: -122.4268, precision: 'area' },
  createdAt: 0
}

export default function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession() ?? DEFAULT_EXPLORER_SESSION)
  const [onboarding, setOnboarding] = useState<{ kind: 'new' | 'edit'; auth: 'signup' | 'login'; key: number } | null>(null)
  const [mode, setModeState] = useState<Mode>('scout')
  const [sheetCollapsed, setSheetCollapsed] = useState(false)
  const [mapTheme, setMapTheme] = useState<'day' | 'night'>(() => { try { return localStorage.getItem('stoop_map_theme') === 'night' ? 'night' : 'day' } catch { return 'day' } })
  const [placeDetail, setPlaceDetail] = useState<POI | null>(null)
  const [layers, setLayers] = useState<LayerState>({ cafe: true, transit: true, park: true, noise: false })
  const [pitch3D, setPitch3D] = useState(true)
  const [guide, setGuide] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('guide') === '1')
  const [focusVenue, setFocusVenue] = useState<{ poi: POI; nonce: number } | null>(null)

  // Spatial HUD: WebGL heatmaps, Day-in-the-Life scrubber, salary affordability and Compare With.
  const [heatmap, setHeatmap] = useState<HeatmapKind>('off')
  const [activeHour, setActiveHour] = useState(() => clampScrubHour(new Date().getHours()))
  const [timePlaying, setTimePlaying] = useState(false)
  const [autoDayNight, setAutoDayNight] = useState(false)
  const [salary, setSalary] = useState(85000)
  const [hudHidden, setHudHidden] = useState(false)
  const [hudAir, setHudAir] = useState<AirQualityHourly | null>(null)
  const [hudAirLoading, setHudAirLoading] = useState(false)
  const [hudSafety, setHudSafety] = useState<CitySafetyReport | null>(null)
  const [hudSafetyLoading, setHudSafetyLoading] = useState(false)
  const [compareTarget, setCompareTarget] = useState<CompareTarget | null>(null)
  const [compareAqi, setCompareAqi] = useState<number | null>(null)
  const [compareLoading, setCompareLoading] = useState(false)
  const [compareFly, setCompareFly] = useState<{ target: CompareTarget; nonce: number } | null>(null)

  // Global address search
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<Place[]>([])
  const [searching, setSearching] = useState(false)
  const searchAbort = useRef<AbortController | null>(null)

  // Live block data (Home + Scout Street)
  const [place, setPlace] = useState<Place | null>(null)
  const [data, setData] = useState<ScoutData | null>(null)
  const [availability, setAvailability] = useState({ poi: true, noise: true })
  const [scoutLoading, setScoutLoading] = useState(() => !!session?.home)
  const scoutAbort = useRef<AbortController | null>(null)
  const [photos, setPhotos] = useState<Record<string, PlacePhoto>>({})
  const photoAbort = useRef<AbortController | null>(null)
  const bootstrapped = useRef(false)
  const [weights, setWeights] = useState<Weights>({ quietSleep: 6, walkability: 8, cleanAir: 8, dining: 5 })
  const [rent, setRent] = useState('')
  const [commute, setCommute] = useState('')
  const [commuteCost, setCommuteCost] = useState('')
  const [currency, setCurrency] = useState<Currency>('₹')
  const [saved, setSaved] = useState<SavedPlace[]>(() => loadShortlist())
  const [compareOpen, setCompareOpen] = useState(false)

  // Apartment price pins + Listing Truth
  const [listings, setListings] = useState<Listing[]>([])
  const [listingsNote, setListingsNote] = useState('Confirm a US location in Rent to load live apartment price pins.')
  const [listingsLoading, setListingsLoading] = useState(false)
  const [listingFeedCoverage, setListingFeedCoverage] = useState(false)
  const [listingBudget, setListingBudget] = useState<number | null>(null)
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null)
  const [listingScores, setListingScores] = useState<Record<string, 'emerald' | 'amber' | 'crimson' | 'slate'>>({})
  const [savedListings, setSavedListings] = useState<SavedListing[]>(() => loadSavedListings())
  const [listingCompareOpen, setListingCompareOpen] = useState(false)
  const [listingQueryCenter, setListingQueryCenter] = useState<Place | null>(null)
  const listingAbort = useRef<AbortController | null>(null)

  // Fair Spot
  const [fairOrigins, setFairOrigins] = useState<FairOrigin[]>([])
  const [fairMode, setFairModeState] = useState<TravelMode>('drive')
  const [fairOutcome, setFairOutcome] = useState<FairOutcome | null>(null)
  const [fairLoading, setFairLoading] = useState(false)
  const [fairError, setFairError] = useState<string | null>(null)
  const [fairNonce, setFairNonce] = useState(0)
  const [fairArmed, setFairArmed] = useState(false)
  const [fairPeopleCount, setFairPeopleCount] = useState(3)
  const fairAbort = useRef<AbortController | null>(null)

  // Calm Walk
  const [calmStart, setCalmStart] = useState<Place | null>(null)
  const [calmDest, setCalmDest] = useState<Place | null>(null)
  const [calmPickTarget, setCalmPickTarget] = useState<'start' | 'dest'>('start')
  const [calmOutcome, setCalmOutcome] = useState<CalmOutcome | null>(null)
  const [calmLoading, setCalmLoading] = useState(false)
  const [calmError, setCalmError] = useState<string | null>(null)
  const [calmHighlight, setCalmHighlight] = useState<'fastest' | 'calmest' | null>(null)
  const [calmNonce, setCalmNonce] = useState(0)
  const calmAbort = useRef<AbortController | null>(null)
  const [calmSpecific, setCalmSpecific] = useState(false)
  const [calmGuidePicks, setCalmGuidePicks] = useState<WalkMapPick[]>([])
  const [selectedCalmPickId, setSelectedCalmPickId] = useState<string | null>(null)
  const [calmGuideCenter, setCalmGuideCenter] = useState<Place | null>(null)
  const [calmGuideStatus, setCalmGuideStatus] = useState({ loading: false, error: false, partial: [] as string[] })
  const [scoutEntry, setScoutEntry] = useState<'guide' | 'truth'>('guide')

  const changeMode = useCallback((next: Mode) => { setModeState(next); setCompareOpen(false); setFocusVenue(null); setPlaceDetail(null); setSuggestions([]); setSheetCollapsed(false) }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', mapTheme === 'night')
    try { localStorage.setItem('stoop_map_theme', mapTheme) } catch { /* private mode */ }
  }, [mapTheme])
  useEffect(() => {
    if (!timePlaying) return
    const timer = window.setInterval(() => setActiveHour(hour => advanceScrubHour(hour)), 1000)
    return () => window.clearInterval(timer)
  }, [timePlaying])
  useEffect(() => {
    if (autoDayNight) setMapTheme(themeForHour(activeHour))
  }, [activeHour, autoDayNight])
  const setManualTheme = useCallback((next: 'day' | 'night') => {
    setAutoDayNight(false)
    setMapTheme(next)
    try { localStorage.setItem('stoop_map_theme', next) } catch { /* private mode */ }
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { if (listingCompareOpen) setListingCompareOpen(false); if (guide) setGuide(false); if (compareOpen) setCompareOpen(false); if (placeDetail) setPlaceDetail(null) } }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [guide, compareOpen, placeDetail, listingCompareOpen])
  const toggleLayer = (key: LayerKey) => setLayers(prev => ({ ...prev, [key]: !prev[key] }))
  const retryHomeFeed = () => { if (session?.home) { setPhotos({}); setScoutLoading(true); void scout(session.home) } }
  useEffect(() => { saveShortlist(saved) }, [saved])
  useEffect(() => { saveSavedListings(savedListings) }, [savedListings])

  // Quota protection: the live proxy runs only after an explicit U.S. location confirmation in Rent.
  // Panning, dragging, map clicks and opening a listing never trigger another /api/listings request.
  const listingCenterKey = listingQueryCenter ? `${listingQueryCenter.lat.toFixed(2)},${listingQueryCenter.lng.toFixed(2)}` : ''
  useEffect(() => {
    listingAbort.current?.abort()
    if (!listingQueryCenter) { setListings([]); setListingFeedCoverage(false); setListingsLoading(false); return }
    const controller = new AbortController(); listingAbort.current = controller
    setListingsLoading(true)
    fetchListings(listingQueryCenter, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return
      setListings(result.listings); setListingFeedCoverage(result.listings.length > 0); setListingsNote(result.note)
    }).catch(() => {
      if (controller.signal.aborted) return
      setListings([]); setListingFeedCoverage(false); setListingsNote('Live listing feed busy — nothing is invented; try again in a moment.')
    }).finally(() => { if (!controller.signal.aborted) setListingsLoading(false) })
    return () => controller.abort()
  }, [listingCenterKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const openTool = useCallback((next: 'scout' | 'fair' | 'calm') => { setSelectedListing(null); setListingCompareOpen(false); if (next === 'scout') { setScoutEntry('guide'); setListingQueryCenter(null) }; if (next === 'calm') { setCalmSpecific(false); setCalmOutcome(null); setCalmStart(null); setCalmDest(null); setCalmGuidePicks([]); setSelectedCalmPickId(null) } changeMode(next) }, [changeMode])

  useEffect(() => {
    const normalized = query.trim()
    if (normalized.length < 3) { setSuggestions([]); setSearching(false); return }
    const timer = setTimeout(async () => {
      searchAbort.current?.abort(); const controller = new AbortController(); searchAbort.current = controller
      setSearching(true)
      try { const found = await searchAddress(normalized, controller.signal); if (!controller.signal.aborted) setSuggestions(found) }
      catch { if (!controller.signal.aborted) setSuggestions([]) }
      finally { if (!controller.signal.aborted) setSearching(false) }
    }, 420)
    return () => clearTimeout(timer)
  }, [query])

  const scout = useCallback(async (rawTarget: Place): Promise<ScoutData | null> => {
    const target = resolveStateCentroidToMetro(rawTarget)
    scoutAbort.current?.abort(); const controller = new AbortController(); scoutAbort.current = controller
    setCompareFly(null)
    if (isUsLocation(target)) setCurrency('$')
    setPlace(target); setData(emptyData(target)); setAvailability({ poi: false, noise: false }); setScoutLoading(true)
    setSuggestions([]); setQuery(''); setFocusVenue(null); setCompareOpen(false)
    const [osm, weather, air, wiki] = await Promise.allSettled([
      fetchScoutOSM(target, controller.signal), fetchWeather(target, controller.signal), fetchAir(target, controller.signal), fetchWiki(target, controller.signal)
    ])
    if (controller.signal.aborted) return null
    const base = emptyData(target)
    const partial: string[] = []
    if (osm.status === 'fulfilled') { base.poi = osm.value.poi; base.noise = osm.value.noise; base.noiseHeat = osm.value.noiseHeat; base.scanRadiusM = osm.value.radiusM; setAvailability(osm.value.availability); partial.push(...osm.value.partial) }
    else partial.push('Overpass busy — retry; AQI & weather live')
    if (weather.status === 'fulfilled') base.weather = weather.value; else partial.push('Weather unavailable')
    if (air.status === 'fulfilled') base.air = air.value; else partial.push('AQI unavailable')
    if (wiki.status === 'fulfilled') base.wiki = wiki.value; else partial.push('Wikipedia unavailable')
    base.partial = partial
    setData(base); setScoutLoading(false); return base
  }, [])

  // Restore a returning local session directly into its Home feed.
  useEffect(() => {
    if (session?.home && !bootstrapped.current) { bootstrapped.current = true; void scout(session.home) }
  }, [session, scout])

  // Real Wikimedia photos for the Home guides. Failures simply leave crafted placeholders.
  useEffect(() => {
    photoAbort.current?.abort()
    const home = session?.home
    if (mode !== 'home' || !home || !data || data.place.id !== home.id || data.poi.length === 0) return
    const controller = new AbortController(); photoAbort.current = controller
    fetchGuidePhotos(home, data.poi, controller.signal).then(found => { if (!controller.signal.aborted) setPhotos(found) }).catch(() => { if (!controller.signal.aborted) setPhotos({}) })
    return () => controller.abort()
  }, [mode, session?.home, data?.place.id, data?.poi.length])

  const topSearch = useCallback(async () => {
    const normalized = query.trim()
    if (!normalized) return
    let target: Place | undefined = suggestions[0]
    if (!target) {
      setSearching(true)
      try { target = (await searchAddress(normalized))[0] } catch { target = undefined }
      setSearching(false)
    }
    if (target) { setSelectedListing(null); setScoutEntry('truth'); changeMode('scout'); await scout(target) }
  }, [query, suggestions, scout, changeMode])
  const pickTopResult = useCallback(async (picked: Place) => { setSelectedListing(null); setScoutEntry('truth'); changeMode('scout'); await scout(picked) }, [scout, changeMode])

  const result = useMemo(() => data ? computeLivabilitySafe({ data, weights, availability, rent, commute, commuteCost }) : null, [data, weights, availability, rent, commute, commuteCost])
  const activeUsIntel = useMemo(() => usStateIntelFor(data?.place.stateCode) ?? usStateIntelFor(selectedListing?.stateCode) ?? usStateIntelFor(listingQueryCenter?.stateCode), [data?.place.stateCode, selectedListing?.stateCode, listingQueryCenter?.stateCode])

  // The spatial HUD uses the same live feeds as the inspector; session cache prevents duplicate network work.
  useEffect(() => {
    if (mode !== 'scout' || !data || !activeUsIntel) { setHudAir(null); setHudAirLoading(false); return }
    const controller = new AbortController(); setHudAirLoading(true); setHudAir(null)
    fetchAirHourly(data.place, controller.signal).then(hourly => { if (!controller.signal.aborted) setHudAir(hourly) }).catch(() => { if (!controller.signal.aborted) setHudAir(null) }).finally(() => { if (!controller.signal.aborted) setHudAirLoading(false) })
    return () => controller.abort()
  }, [mode, activeUsIntel?.code, data?.place.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mode !== 'scout' || !data || !activeUsIntel) { setHudSafety(null); setHudSafetyLoading(false); return }
    const controller = new AbortController(); setHudSafetyLoading(true); setHudSafety(null)
    fetchCitySafety(data.place, { stateCode: data.place.stateCode, label: data.place.label }, controller.signal).then(report => { if (!controller.signal.aborted) setHudSafety(report) }).catch(() => { if (!controller.signal.aborted) setHudSafety(null) }).finally(() => { if (!controller.signal.aborted) setHudSafetyLoading(false) })
    return () => controller.abort()
  }, [mode, activeUsIntel?.code, data?.place.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectCompareTarget = useCallback(async (choice: { kind: 'state'; state: USStateIntel } | { kind: 'city'; city: 'sf' | 'nyc' }) => {
    setCompareLoading(true); setCompareAqi(null)
    try {
      let target: CompareTarget
      if (choice.kind === 'city') {
        const intel = usStateIntelFor(choice.city === 'sf' ? 'CA' : 'NY')!
        target = { label: choice.city === 'sf' ? 'San Francisco' : 'New York City', intel, lat: choice.city === 'sf' ? 37.7599 : 40.7219, lng: choice.city === 'sf' ? -122.4268 : -73.9872 }
      } else {
        const found = await searchAddress(`${choice.state.name}, United States`)
        target = { label: choice.state.name, intel: choice.state, lat: found[0]?.lat, lng: found[0]?.lng }
      }
      setCompareTarget(target)
      if (target.lat != null && target.lng != null) {
        try { const air = await fetchAir({ lat: target.lat, lng: target.lng }); setCompareAqi(air.aqi) } catch { setCompareAqi(null) }
      }
    } finally { setCompareLoading(false) }
  }, [])

  const clearCompareTarget = useCallback(() => { setCompareTarget(null); setCompareAqi(null); setCompareLoading(false); setCompareFly(null) }, [])
  const flyToCompareTarget = useCallback(() => {
    if (compareTarget?.lat == null || compareTarget.lng == null) return
    setCompareFly({ target: compareTarget, nonce: Date.now() })
  }, [compareTarget])
  // Color pills by the Street Truth already measured on a previous click.
  useEffect(() => {
    if (!selectedListing || !data || !result || data.place.id !== `listing-${selectedListing.id}`) return
    const tone: 'emerald' | 'amber' | 'crimson' | 'slate' = result.score >= 70 ? 'emerald' : result.score >= 50 ? 'amber' : 'crimson'
    setListingScores(previous => previous[selectedListing.id] === tone ? previous : { ...previous, [selectedListing.id]: tone })
  }, [selectedListing?.id, data?.place.id, result])
  const isSaved = !!data && saved.some(item => item.data.place.id === data.place.id)
  const saveCurrent = () => {
    if (!data || !result) return
    const snapshot: SavedPlace = { data, result, currency }
    const next = [...saved.filter(item => item.data.place.id !== data.place.id), snapshot].slice(-3)
    setSaved(next); if (next.length >= 2) setCompareOpen(true)
  }
  const removeSaved = (id: string) => { const next = saved.filter(item => item.data.place.id !== id); setSaved(next); if (next.length < 2) setCompareOpen(false) }

  // ── Apartment price pills & Listing Truth ─────────────────────────────────
  const listingPlace = (listing: Listing): Place => ({ id: `listing-${listing.id}`, label: `${listing.title} · ${listing.address}`, lat: listing.lat, lng: listing.lng, stateCode: listing.stateCode })
  const selectListing = useCallback((listing: Listing) => {
    setSelectedListing(listing); setScoutEntry('truth'); changeMode('scout')
    void scout(listingPlace(listing))
  }, [changeMode, scout])
  const isListingSaved = !!selectedListing && savedListings.some(item => item.listing.id === selectedListing.id)
  const saveListing = () => {
    if (!selectedListing || !data || !result || data.place.id !== `listing-${selectedListing.id}`) return
    const next = [...savedListings.filter(item => item.listing.id !== selectedListing.id), { listing: selectedListing, data, result }].slice(-3)
    setSavedListings(next); if (next.length >= 2) setListingCompareOpen(true)
  }
  const removeSavedListing = (id: string) => { const next = savedListings.filter(item => item.listing.id !== id); setSavedListings(next); if (next.length < 2) setListingCompareOpen(false) }


  const resetWorkspace = () => {
    scoutAbort.current?.abort(); fairAbort.current?.abort(); calmAbort.current?.abort(); photoAbort.current?.abort()
    setModeState('home'); setPlace(null); setData(null); setPhotos({}); setScoutLoading(false); setCompareOpen(false); setFocusVenue(null)
    setFairOrigins([]); setFairOutcome(null); setFairError(null); setFairLoading(false); setFairArmed(false); setFairPeopleCount(3); setCalmStart(null); setCalmDest(null); setCalmOutcome(null); setCalmError(null); setCalmLoading(false); setCalmHighlight(null); setCalmSpecific(false); setCalmGuidePicks([]); setSelectedCalmPickId(null); setCalmGuideCenter(null); setCalmGuideStatus({ loading: false, error: false, partial: [] }); setQuery(''); setSuggestions([]); setSheetCollapsed(false); setSelectedListing(null); setListingCompareOpen(false); setListingQueryCenter(null)
  }
  const completeOnboarding = (updated: Session, fresh = false) => {
    if (fresh) resetWorkspace()
    setSession(updated); setOnboarding(null); setModeState('home'); setSheetCollapsed(false); setFocusVenue(null); setCompareOpen(false); setPhotos({})
    if (updated.home) { setScoutLoading(true); void scout(updated.home) }
  }
  const handleLogout = () => { logOut(); setSession(null); resetWorkspace(); setOnboarding({ kind: 'new', auth: 'signup', key: Date.now() }) }
  const handleSwitchAccount = () => { logOut(); setSession(null); resetWorkspace(); setOnboarding({ kind: 'new', auth: 'login', key: Date.now() }) }
  const goHome = () => {
    setCompareOpen(false); setFocusVenue(null); setSheetCollapsed(false); setSelectedListing(null); setListingCompareOpen(false); setListingQueryCenter(null)
    if (session?.home && data?.place.id !== session.home.id) { setModeState('home'); setPhotos({}); setScoutLoading(true); void scout(session.home) }
    else setModeState('home')
  }
  const openStreetTruth = () => { setCompareOpen(false); setFocusVenue(null); setScoutEntry('truth'); setModeState('scout'); setSheetCollapsed(false) }
  const calmWalkFromHome = (poi: POI) => {
    if (!session?.home) return
    setCalmStart(session.home); setCalmDest({ id: `guide-${poi.id}`, label: poi.name, lat: poi.lat, lng: poi.lng }); setCalmPickTarget('start'); clearCalmResult(); setCalmSpecific(true); changeMode('calm')
  }

  // ── Fair Spot auto-solve ────────────────────────────────────────────────
  useEffect(() => {
    fairAbort.current?.abort()
    if (!fairArmed || fairOrigins.length < 2) { setFairLoading(false); if (!fairArmed) setFairOutcome(null); setFairError(null); return }
    const controller = new AbortController(); fairAbort.current = controller
    const run = async () => {
      setFairLoading(true); setFairError(null); setFairOutcome(null)
      try {
        const result = await solveFairSpot({ origins: fairOrigins, mode: fairMode }, (travelMode, origins, destinations) => fetchMatrix(travelMode, origins, destinations, controller.signal))
        if (controller.signal.aborted) return
        const [routeResults, venueResult] = await Promise.allSettled([
          Promise.allSettled(fairOrigins.map(origin => fetchRoutes(origin, result.candidate, fairMode, controller.signal))),
          fetchFairVenues(result.candidate, result.radiusM, controller.signal)
        ])
        if (controller.signal.aborted) return
        const partial: string[] = []
        const routes = routeResults.status === 'fulfilled'
          ? routeResults.value.map((settled, index) => {
              const origin = fairOrigins[index]
              const route = settled.status === 'fulfilled' ? settled.value[0] ?? null : null
              if (!route) partial.push(`OSRM polyline for ${origin.letter} unavailable — ETA still from the live matrix`)
              return { origin, route, etaSeconds: route?.durationS ?? result.timesSeconds[index] }
            })
          : fairOrigins.map((origin, index) => ({ origin, route: null, etaSeconds: result.timesSeconds[index] }))
        const venues = venueResult.status === 'fulfilled' ? venueResult.value : []
        if (venueResult.status === 'rejected') partial.push('Overpass venues busy — Fair Zone ETAs are still live')
        setFairOutcome({ result, routes, venues, partial, mode: fairMode })
      } catch (error) {
        if (!controller.signal.aborted) { setFairError(errorText(error, 'Live OSRM routing failed')); setFairOutcome(null) }
      } finally { if (!controller.signal.aborted) setFairLoading(false) }
    }
    void run()
    return () => controller.abort()
  }, [fairArmed, fairNonce]) // eslint-disable-line react-hooks/exhaustive-deps

  const addFairOrigin = (place: Place) => {
    if (fairOrigins.length >= fairPeopleCount || fairOrigins.some(origin => origin.id === place.id)) return
    setFairOrigins(reletter([...fairOrigins, { id: place.id, label: place.label, lat: place.lat, lng: place.lng }])); setFairArmed(false); setFairOutcome(null); setFairError(null); setFocusVenue(null)
  }
  const removeFairOrigin = (id: string) => { setFairOrigins(reletter(fairOrigins.filter(origin => origin.id !== id))); setFairArmed(false); setFairOutcome(null); setFairError(null); setFocusVenue(null) }
  const loadFairPreset = (preset: FairPreset) => { setFairOrigins(reletter(preset.origins)); setFairPeopleCount(preset.origins.length); setFairModeState(preset.mode); setFairArmed(true); setFairNonce(v => v + 1); setFairOutcome(null); setFairError(null); setFocusVenue(null); setCompareOpen(false) }
  const clearFair = () => { setFairOrigins([]); setFairArmed(false); setFairOutcome(null); setFairError(null); setFocusVenue(null) }
  const findFair = () => { if (fairOrigins.length < 2) return; setFairArmed(true); setFairNonce(v => v + 1) }
  const setFairPeople = (count: number) => { setFairPeopleCount(count); setFairOrigins(reletter(fairOrigins.slice(0, count))); setFairArmed(false); setFairOutcome(null); setFairError(null) }
  const prefillFairHome = (place: Place) => { if (!fairOrigins.length) setFairOrigins(reletter([{ id: place.id, label: place.areaLabel || place.label, lat: place.lat, lng: place.lng }])); setFairArmed(false); setFairOutcome(null); setFairError(null) }
  const setFairMode = (next: TravelMode) => { if (next === fairMode) return; setFairModeState(next); setFairArmed(false); setFairOutcome(null); setFairError(null) }
  const scoutFairZone = (candidate: { lat: number; lng: number }) => {
    const label = `Fairest Neighborhood · ${candidate.lat.toFixed(5)}, ${candidate.lng.toFixed(5)}`
    setSelectedListing(null); setScoutEntry('truth'); changeMode('scout'); void scout({ id: `fair-${candidate.lat.toFixed(5)}-${candidate.lng.toFixed(5)}`, label, lat: candidate.lat, lng: candidate.lng })
  }

  // ── Calm Walk auto-solve ────────────────────────────────────────────────
  useEffect(() => {
    calmAbort.current?.abort()
    if (!calmSpecific || !calmStart || !calmDest) { setCalmLoading(false); if (!calmSpecific) setCalmOutcome(null); setCalmError(null); return }
    const controller = new AbortController(); calmAbort.current = controller
    const run = async () => {
      setCalmLoading(true); setCalmError(null); setCalmOutcome(null); setCalmHighlight(null)
      try {
        const midpoint = { lat: (calmStart.lat + calmDest.lat) / 2, lng: (calmStart.lng + calmDest.lng) / 2 }
        const [routesResult, airResult, weatherResult] = await Promise.allSettled([
          fetchRoutes(calmStart, calmDest, 'walk', controller.signal), fetchAir(midpoint, controller.signal), fetchWeather(midpoint, controller.signal)
        ])
        if (controller.signal.aborted) return
        if (routesResult.status === 'rejected') throw routesResult.reason
        const signature = (route: { distanceM: number; coordinates: [number, number][] }) => `${route.distanceM.toFixed(1)}:${route.coordinates.length}:${route.coordinates[Math.floor(route.coordinates.length / 2)]?.map(value => value.toFixed(5)).join(',')}`
        const routes = routesResult.value.filter((route, index, all) => index === all.findIndex(candidate => signature(candidate) === signature(route)))
        if (!routes.length) throw new Error('No walking route returned')
        const environmentResult = await Promise.allSettled([fetchRouteEnvironment(routes, controller.signal)])
        if (controller.signal.aborted) return
        const environment: RouteEnvironment = environmentResult[0].status === 'fulfilled' ? environmentResult[0].value : { highways: [], footpaths: [], parks: [], available: { highways: false, footpaths: false, parks: false }, partial: ['OSM route environment busy — highway and green metrics not scored'] }
        const air = airResult.status === 'fulfilled' ? airResult.value : null
        const weather = weatherResult.status === 'fulfilled' ? weatherResult.value : null
        const partial = [...environment.partial]
        if (!air) partial.push('Open-Meteo air unavailable — AQI & PM2.5 not scored')
        if (!weather) partial.push('Open-Meteo weather unavailable — temperature/daylight unavailable')
        const choice = chooseRoutes(routes, environment, air)
        setCalmOutcome({ routes, scored: choice.scored, fastest: choice.fastest, calmest: choice.calmest, hasAlternative: choice.hasAlternative, sameRoute: choice.sameRoute, air, weather, advisory: walkAdvisory(air, weather), partial, mode: 'foot' })
      } catch (error) {
        if (!controller.signal.aborted) { setCalmError(errorText(error, 'Live walking routes unavailable')); setCalmOutcome(null) }
      } finally { if (!controller.signal.aborted) setCalmLoading(false) }
    }
    void run()
    return () => controller.abort()
  }, [calmSpecific, calmStart, calmDest, calmNonce]) // eslint-disable-line react-hooks/exhaustive-deps

  const clearCalmResult = () => { setCalmOutcome(null); setCalmError(null); setCalmHighlight(null); setFocusVenue(null) }
  const pickCalmStart = (place: Place) => { setCalmStart(place); setCalmPickTarget('dest'); clearCalmResult() }
  const pickCalmDest = (place: Place) => { setCalmDest(place); clearCalmResult() }
  const loadCalmPreset = (preset: CalmPreset) => { setCalmStart(preset.start); setCalmDest(preset.dest); setCalmPickTarget('start'); clearCalmResult(); setCompareOpen(false) }
  const testCalmWalkFrom = (scouted: ScoutData) => { setCalmSpecific(false); setCalmGuideCenter(scouted.place); setCalmGuidePicks([]); setSelectedCalmPickId(null); clearCalmResult(); changeMode('calm') }

  const onMapSelect = (lat: number, lng: number) => {
    if (mode === 'home' || mode === 'scout') {
      if (mode === 'home') setModeState('scout')
      setSelectedListing(null)
      const pin: Place = { id: `pin-${lat.toFixed(5)}-${lng.toFixed(5)}`, label: `Pinned location · ${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lng }
      void (async () => {
        let target = pin
        try { const resolved = await reverseGeocode(lat, lng); if (resolved) target = resolved } catch { /* keep honest coordinate fallback */ }
        await scout(target)
      })()
      return
    }
    if (mode === 'fair') {
      if (fairOrigins.length >= fairPeopleCount) return
      const pin: Place = { id: `fair-pin-${lat.toFixed(5)}-${lng.toFixed(5)}`, label: `Dropped pin · ${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lng }
      if (!fairOrigins.some(origin => origin.id === pin.id)) { setFairOrigins(reletter([...fairOrigins, pin])); setFairArmed(false); setFairOutcome(null); setFairError(null); setFocusVenue(null) }
      return
    }
    const pin: Place = { id: `calm-pin-${lat.toFixed(5)}-${lng.toFixed(5)}-${Date.now()}`, label: `Dropped pin · ${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lng }
    if (calmPickTarget === 'start') { setCalmStart(pin); setCalmPickTarget('dest') } else setCalmDest(pin)
    clearCalmResult()
  }
  const onVenueSelect = useCallback((poi: POI) => { setFocusVenue(previous => ({ poi, nonce: (previous?.nonce ?? 0) + 1 })); setPlaceDetail(poi) }, [])
  const onRouteHighlight = useCallback((route: 'fastest' | 'calmest') => setCalmHighlight(previous => previous === route ? null : route), [])

  const camera = useMemo<CameraRequest | null>(() => {
    if (compareFly?.target.lat != null && compareFly.target.lng != null) {
      return { key: `compare-${compareFly.target.intel.code}-${compareFly.nonce}`, kind: 'fly', center: [compareFly.target.lng, compareFly.target.lat], zoom: 12.9, pitch: 55 }
    }
    if (mode === 'home' || mode === 'scout') { const isListing = !!selectedListing && place?.id === `listing-${selectedListing.id}`; return place ? { key: `${mode}-${place.id}-${place.lat}-${place.lng}${isListing ? '-listing' : ''}`, kind: 'fly', center: [place.lng, place.lat], zoom: isListing ? 14.3 : 15.5, pitch: isListing ? 55 : undefined } : null }
    if (mode === 'fair') {
      const candidate = fairOutcome?.result.candidate
      const ids = fairOrigins.map(origin => origin.id).join('|')
      if (candidate) return { key: `fair-${ids}-${candidate.lat.toFixed(5)}-${candidate.lng.toFixed(5)}-${fairMode}`, kind: 'bounds', coords: [...fairOrigins.map(origin => [origin.lng, origin.lat] as [number, number]), [candidate.lng, candidate.lat]] }
      if (fairOrigins.length > 1) return { key: `fair-origins-${ids}`, kind: 'bounds', coords: fairOrigins.map(origin => [origin.lng, origin.lat] as [number, number]) }
      if (fairOrigins.length === 1) return { key: `fair-one-${ids}`, kind: 'fly', center: [fairOrigins[0].lng, fairOrigins[0].lat], zoom: 13.4 }
      return null
    }
    if (calmSpecific) {
      if (calmOutcome) return { key: `calm-${calmStart?.id}-${calmDest?.id}-${calmOutcome.routes.length}-${calmOutcome.routes[0].coordinates.length}`, kind: 'bounds', coords: calmOutcome.routes.flatMap(route => route.coordinates) }
      if (calmStart && calmDest) return { key: `calm-ends-${calmStart.id}-${calmDest.id}`, kind: 'bounds', coords: [[calmStart.lng, calmStart.lat], [calmDest.lng, calmDest.lat]] }
      if (calmStart) return { key: `calm-start-${calmStart.id}`, kind: 'fly', center: [calmStart.lng, calmStart.lat], zoom: 14 }
      return null
    }
    if (calmGuidePicks.length > 0 && calmGuideCenter) return { key: `calm-guide-picks-${calmGuidePicks.map(p => p.id).join('|')}-${calmGuideCenter.id}`, kind: 'bounds', coords: calmGuidePicks.flatMap(p => p.coordinates) }
    if (calmGuideCenter) return { key: `calm-guide-center-${calmGuideCenter.id}`, kind: 'fly', center: [calmGuideCenter.lng, calmGuideCenter.lat], zoom: 14 }
    return null
  }, [compareFly, mode, place, selectedListing, fairOrigins, fairOutcome, fairMode, calmStart, calmDest, calmOutcome, calmSpecific, calmGuidePicks, calmGuideCenter])

  const feeds = useMemo<FeedStatus>(() => {
    if (mode === 'home' || mode === 'scout') {
      if (!data && !scoutLoading) return idleFeeds
      if (scoutLoading) return { OSM: 'busy', OSRM: 'idle', 'Open-Meteo': 'busy', Wiki: 'busy' }
      const partial = data?.partial ?? []
      return { OSM: partial.some(p => /OSM|Overpass/.test(p)) ? 'busy' : 'live', OSRM: 'idle', 'Open-Meteo': partial.some(p => /Weather|AQI/.test(p)) ? 'busy' : 'live', Wiki: partial.some(p => /Wikipedia/.test(p)) ? 'busy' : 'live' }
    }
    if (mode === 'fair') {
      if (fairLoading) return { OSM: 'busy', OSRM: 'busy', 'Open-Meteo': 'idle', Wiki: 'idle' }
      if (fairError) return { OSM: 'idle', OSRM: 'busy', 'Open-Meteo': 'idle', Wiki: 'idle' }
      if (!fairOutcome) return idleFeeds
      return { OSM: fairOutcome.partial.some(p => /Overpass|venues/.test(p)) ? 'busy' : 'live', OSRM: 'live', 'Open-Meteo': 'idle', Wiki: 'idle' }
    }
    if (!calmSpecific) {
      if (calmGuideStatus.loading) return { OSM: 'busy', OSRM: 'busy', 'Open-Meteo': 'busy', Wiki: 'idle' }
      if (calmGuideStatus.error) return { OSM: 'idle', OSRM: 'busy', 'Open-Meteo': 'idle', Wiki: 'idle' }
      if (!calmGuidePicks.length && !calmGuideStatus.partial.length) return idleFeeds
      return { OSM: calmGuideStatus.partial.some(p => /OSM/.test(p)) ? 'busy' : 'live', OSRM: 'live', 'Open-Meteo': calmGuideStatus.partial.some(p => /Open-Meteo/.test(p)) ? 'busy' : 'live', Wiki: 'idle' }
    }
    if (calmLoading) return { OSM: 'busy', OSRM: 'busy', 'Open-Meteo': 'busy', Wiki: 'idle' }
    if (calmError) return { OSM: 'idle', OSRM: 'busy', 'Open-Meteo': 'idle', Wiki: 'idle' }
    if (!calmOutcome) return idleFeeds
    return { OSM: calmOutcome.partial.some(p => /OSM/.test(p)) ? 'busy' : 'live', OSRM: 'live', 'Open-Meteo': calmOutcome.partial.some(p => /Open-Meteo/.test(p)) ? 'busy' : 'live', Wiki: 'idle' }
  }, [mode, data, scoutLoading, fairLoading, fairError, fairOutcome, calmLoading, calmError, calmOutcome, calmSpecific, calmGuideStatus, calmGuidePicks])

  const rawPois = mode === 'home' || mode === 'scout' ? (data?.poi ?? []).slice(0, 240) : mode === 'fair' ? fairOutcome?.venues ?? [] : []
  const heatPois = mode === 'home' || mode === 'scout' ? data?.poi ?? [] : []
  const heatNoise = useMemo(() => {
    const base = data?.noiseHeat ?? data?.noise ?? []
    const bars = (data?.poi ?? []).filter(poi => poi.category === 'bar').map(poi => ({ id: poi.id, name: poi.name, type: 'bar', distanceM: poi.distanceM ?? 0, lat: poi.lat, lng: poi.lng }))
    const seen = new Set<string>()
    return [...base, ...bars].filter(item => {
      if (seen.has(item.id)) return false
      seen.add(item.id); return Number.isFinite(item.lat) && Number.isFinite(item.lng)
    })
  }, [data?.noiseHeat, data?.noise, data?.poi])
  const affordableMaxRent = activeUsIntel ? affordabilityForSalary(salary, activeUsIntel.hudRents.oneBed).affordableRent : null
  const mapPois = rawPois.filter(poi => poi.category === 'cafe' ? layers.cafe : poi.category === 'transit' ? layers.transit : poi.category === 'park' ? layers.park : true)
  const mapNoise = (mode === 'home' || mode === 'scout') && layers.noise ? data?.noise ?? [] : []
  const fairListings = useMemo(() => mode === 'fair' && fairOutcome ? publicListingsNear(fairOutcome.result.candidate).slice(0, 12) : [], [mode, fairOutcome])
  const activeListings = mode === 'fair' ? fairListings : listings
  const budgetedListings = useMemo(() => filterListingsByBudget(activeListings, listingBudget, currency), [activeListings, listingBudget, currency])
  const mapListings = useMemo<MapListing[]>(() => {
    if (!(mode === 'scout' || mode === 'fair')) return []
    const fairCandidate = mode === 'fair' ? fairOutcome?.result.candidate : null
    const fairRadius = mode === 'fair' ? Math.max(fairOutcome?.result.radiusM ?? 0, 600) : 0
    const visibleListings = fairCandidate ? budgetedListings.filter(listing => distanceM(listing, fairCandidate) <= fairRadius) : budgetedListings
    const pins: MapListing[] = visibleListings.map(listing => ({ ...listing, truthTone: selectedListing?.id === listing.id ? 'emerald' : listingScores[listing.id] }))
    if (selectedListing && !pins.some(item => item.id === selectedListing.id)) pins.push({ ...selectedListing, truthTone: 'emerald' })
    return pins
  }, [mode, budgetedListings, fairOutcome, selectedListing, listingScores])
  const listingUi = {
    listings: budgetedListings, coverageAvailable: mode === 'fair' ? fairListings.length > 0 : listingFeedCoverage || listingsLoading, listingNote: mode === 'fair' ? (fairListings.length ? 'Cited public snapshot inside or near this Fair Zone · live RentCast stays Rent-only for quota safety.' : 'No cited public listings inside this Fair Zone. Confirm a location in Rent to load live price pins.') : listingsLoading ? 'Loading live rental pins…' : listingsNote, selectedListing, savedListings, maxMonthlyRent: listingBudget,
    onMaxMonthlyRent: setListingBudget, onSelectListing: selectListing,
    onSaveListing: saveListing, onOpenListingCompare: () => setListingCompareOpen(true), onListingCalmWalk: () => { if (data) testCalmWalkFrom(data) }
  }
  const fairLayer = mode === 'fair' ? { origins: fairOrigins, candidate: fairOutcome?.result.candidate ?? null, radiusM: fairOutcome?.result.radiusM ?? 0, routes: fairOutcome?.routes ?? [], venues: fairOutcome?.venues ?? [] } : undefined
  const calmLayer = mode === 'calm'
    ? calmSpecific
      ? { start: calmStart, dest: calmDest, fastest: calmOutcome?.fastest.route ?? null, calmest: calmOutcome?.calmest.route ?? null, sameRoute: calmOutcome?.sameRoute ?? true, highlight: calmHighlight }
      : { start: calmGuideCenter, dest: null, fastest: null, calmest: null, sameRoute: true, highlight: null, picks: calmGuidePicks, selectedPickId: selectedCalmPickId }
    : undefined
  const collapsedLabel = mode === 'home' && session ? `Hi ${session.firstName} · ${session.home?.areaLabel ?? 'Home'}` : MODE_LABEL[mode]

  return <div className="relative h-screen w-screen overflow-hidden bg-slate-100">
    <MapCanvas mode={mode} mapTheme={mapTheme} pitch3D={pitch3D} camera={camera} pois={mapPois} noise={mapNoise} heatPois={heatPois} heatNoise={heatNoise} safetyPoints={hudSafety?.points ?? []} heatmap={heatmap} activeHour={activeHour} affordableMaxRent={affordableMaxRent} fair={fairLayer} calm={calmLayer} listings={mapListings} selectedListingId={selectedListing?.id ?? null} inspectCenter={mode === 'scout' && place ? { lat: place.lat, lng: place.lng } : null} focusVenue={focusVenue} onSelect={onMapSelect} onVenueSelect={onVenueSelect} onRouteHighlight={onRouteHighlight} onSelectWalkPick={setSelectedCalmPickId} onListingSelect={selectListing} />
    {session && <UtilityPill pitch3D={pitch3D} togglePitch={() => setPitch3D(value => !value)} theme={mapTheme} onTheme={setManualTheme} layers={layers} onToggleLayer={toggleLayer} heatmap={heatmap} onHeatmap={setHeatmap} profile={{ firstName: session.firstName, areaLabel: session.home?.areaLabel ?? 'Your area', kind: session.kind }} onChangeHome={() => setOnboarding({ kind: 'edit', auth: 'signup', key: Date.now() })} onLogout={handleLogout} onSwitchAccount={handleSwitchAccount} onGuide={() => setGuide(true)} />}
    {session && mode === 'scout' && activeUsIntel && data && (scoutEntry === 'truth' || !!selectedListing || !!listingQueryCenter) && <SpatialHud
      variant="floating"
      stateIntel={activeUsIntel}
      areaLabel={data.place.areaLabel || data.place.label}
      selectedListing={selectedListing}
      salary={salary}
      onSalary={setSalary}
      activeHour={activeHour}
      onHour={setActiveHour}
      playing={timePlaying}
      onTogglePlay={() => setTimePlaying(value => !value)}
      autoTheme={autoDayNight}
      onAutoTheme={() => { setAutoDayNight(value => { const next = !value; if (next) setMapTheme(themeForHour(activeHour)); return next }) }}
      heatmap={heatmap}
      onHeatmap={setHeatmap}
      airHourly={hudAir}
      airLoading={hudAirLoading}
      safety={hudSafety}
      safetyLoading={hudSafetyLoading}
      noiseCount={data.noise.length}
      compareTarget={compareTarget}
      compareAqi={compareAqi}
      compareLoading={compareLoading}
      onCompareSelect={target => void selectCompareTarget(target)}
      onClearCompare={clearCompareTarget}
      onFlyToB={flyToCompareTarget}
      hidden={hudHidden}
      onHide={() => setHudHidden(value => !value)}
    />}

    {session && (sheetCollapsed
      ? <button type="button" onClick={() => setSheetCollapsed(false)} aria-label="Expand panel" className="ceramic animate-fade-up pointer-events-auto absolute top-4 left-4 z-40 inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-extrabold tracking-[-0.01em] text-ink transition duration-200 hover:-translate-y-0.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/><PanelLeftOpen size={15} className="text-emerald-700"/><span className="max-w-[240px] truncate">{collapsedLabel}</span><ChevronRight size={14} className="text-slate-400"/></button>
      : <div className="ceramic animate-fade-up absolute top-4 left-4 bottom-4 z-30 flex w-[356px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[22px]">
          <TopBar query={query} setQuery={setQuery} suggestions={suggestions} searching={searching} onSearch={() => void topSearch()} onPick={picked => void pickTopResult(picked)} mode={mode} onModeSelect={next => next === 'home' ? goHome() : openTool(next)} onCollapse={() => setSheetCollapsed(true)} />
          <div className="dock-content min-h-0 flex-1 overflow-y-auto">
            {placeDetail ? <div className="p-4"><PlaceDetailCard poi={placeDetail} home={session.home!} photos={photos} onBack={() => setPlaceDetail(null)} onCalmWalkHere={calmWalkFromHome} /></div> : <>
              {mode === 'home' && <HomePanel session={session} data={data} loading={scoutLoading} result={result} photos={photos} onOpenStreetTruth={openStreetTruth} onSelectPlace={onVenueSelect} onCalmWalkHere={calmWalkFromHome} onRetryFeed={retryHomeFeed} />}
              {mode === 'scout' && <><GuidedScoutPanel data={data} loading={scoutLoading} result={result} weights={weights} setWeights={setWeights} salary={salary} rent={rent} setRent={setRent} commute={commute} setCommute={setCommute} commuteCost={commuteCost} setCommuteCost={setCommuteCost} currency={currency} setCurrency={setCurrency} homePlace={session.home} initialView={scoutEntry} onHome={goHome} onScout={scout} onTestCalmWalk={testCalmWalkFrom} onSave={saveCurrent} isSaved={isSaved} savedCount={saved.length} onOpenCompare={() => setCompareOpen(true)} onConfirmArea={target => setListingQueryCenter(target)} listingUi={listingUi} />
                {activeUsIntel && data && <div className="min-[1180px]:hidden px-4 pb-5"><SpatialHud
                  variant="inline"
                  stateIntel={activeUsIntel}
                  areaLabel={data.place.areaLabel || data.place.label}
                  selectedListing={selectedListing}
                  salary={salary}
                  onSalary={setSalary}
                  activeHour={activeHour}
                  onHour={setActiveHour}
                  playing={timePlaying}
                  onTogglePlay={() => setTimePlaying(value => !value)}
                  autoTheme={autoDayNight}
                  onAutoTheme={() => { setAutoDayNight(value => { const next = !value; if (next) setMapTheme(themeForHour(activeHour)); return next }) }}
                  heatmap={heatmap}
                  onHeatmap={setHeatmap}
                  airHourly={hudAir}
                  airLoading={hudAirLoading}
                  safety={hudSafety}
                  safetyLoading={hudSafetyLoading}
                  noiseCount={data.noise.length}
                  compareTarget={compareTarget}
                  compareAqi={compareAqi}
                  compareLoading={compareLoading}
                  onCompareSelect={target => void selectCompareTarget(target)}
                  onClearCompare={clearCompareTarget}
                  onFlyToB={flyToCompareTarget}
                /></div>}</>}
              {mode === 'fair' && <GuidedFairPanel origins={fairOrigins} onAddOrigin={addFairOrigin} onRemoveOrigin={removeFairOrigin} onSetPeopleCount={setFairPeople} peopleCount={fairPeopleCount} onPrefillHome={prefillFairHome} homePlace={session.home} onLoadPreset={loadFairPreset} mode={fairMode} setMode={setFairMode} outcome={fairOutcome} loading={fairLoading} error={fairError} onFind={findFair} onRetry={() => setFairNonce(value => value + 1)} selectedVenueId={focusVenue?.poi.id ?? null} onSelectVenue={onVenueSelect} onScoutFairZone={scoutFairZone} onHome={goHome} />}
              {mode === 'calm' && (calmSpecific
                ? <CalmWalkPanel start={calmStart} dest={calmDest} pickTarget={calmPickTarget} setPickTarget={setCalmPickTarget} onPickStart={pickCalmStart} onPickDest={pickCalmDest} onClearStart={() => { setCalmStart(null); clearCalmResult() }} onClearDest={() => { setCalmDest(null); clearCalmResult() }} onLoadPreset={loadCalmPreset} outcome={calmOutcome} loading={calmLoading} error={calmError} onRetry={() => setCalmNonce(value => value + 1)} highlight={calmHighlight} setHighlight={setCalmHighlight} onHome={goHome} />
                : <GuidedCalmPanel homePlace={session.home!} initialArea={calmGuideCenter} selectedPickId={selectedCalmPickId} onSelectPick={setSelectedCalmPickId} onHome={goHome} onSwitchSpecific={() => { setCalmGuidePicks([]); setSelectedCalmPickId(null); setCalmGuideStatus({ loading: false, error: false, partial: [] }); setCalmSpecific(true); setCalmStart(null); setCalmDest(null); setCalmOutcome(null) }} onPicksReady={(picks, selectedId, center) => { setCalmGuidePicks(picks); setSelectedCalmPickId(selectedId); setCalmGuideCenter(center) }} onStatus={setCalmGuideStatus} />)}
            </>}
          </div>
        </div>)}

    {session && <ProvenancePill status={feeds} />}
    {session && compareOpen && saved.length >= 2 && <CompareDrawer places={saved} onClose={() => setCompareOpen(false)} onRemove={removeSaved} />}
    {session && listingCompareOpen && savedListings.length >= 2 && <ListingCompareDrawer listings={savedListings} roundTripFare={commuteCost === '' ? null : +commuteCost} onClose={() => setListingCompareOpen(false)} onRemove={removeSavedListing} />}


    {onboarding && <Onboarding key={onboarding.key} mode={onboarding.kind === 'edit' ? 'edit' : 'onboarding'} initialAuth={onboarding.auth} existingSession={onboarding.kind === 'edit' ? session : null} onComplete={updated => completeOnboarding(updated, onboarding.kind === 'new')} onCancel={onboarding.kind === 'edit' ? () => setOnboarding(null) : undefined} />}

    {guide && !onboarding && <div className="absolute inset-0 z-50 grid place-items-center bg-black/20 p-4 backdrop-blur-md" onClick={() => setGuide(false)}>
      <div role="dialog" aria-modal="true" aria-label="stoop guide" className="animate-fade-up liquid-glass liquid-glass-modal max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[28px] border border-white/70 bg-white/85 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.18)] backdrop-blur-2xl" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between"><span className="text-[24px] font-black tracking-[-0.055em] text-ink">stoop<span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"/></span><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">60-second guide</span></div>
        <h2 className="mt-4 text-2xl font-extrabold tracking-[-0.035em] text-ink">Know the street before you sign the lease.</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">Your home feed curates real nearby places. Three live tools answer the bigger questions.</p>
        <div className="mt-5 space-y-2.5">
          <div className="flex gap-3 rounded-2xl border border-black/[0.05] bg-white/55 p-3.5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink text-white shadow-sm"><Search size={16}/></span><div><div className="text-xs font-extrabold text-ink">1 · Rent</div><div className="mt-1 text-[11px] leading-relaxed text-slate-500">Search a US city or click a real apartment price pill. See live noise, air, walkability, cited pros &amp; cons, true all-in monthly cost, and compare 2–3 homes side by side.</div></div></div>
          <div className="flex gap-3 rounded-2xl border border-black/[0.05] bg-white/55 p-3.5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-sm"><Users size={16}/></span><div><div className="text-xs font-extrabold text-ink">2 · Commute</div><div className="mt-1 text-[11px] leading-relaxed text-slate-500">Balance a solo routine, two offices, or 3–5 family anchors. Real OSRM travel times reveal the fairest neighborhood to live, with rental price pills inside the zone.</div></div></div>
          <div className="flex gap-3 rounded-2xl border border-black/[0.05] bg-white/55 p-3.5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-600 text-white shadow-sm"><Footprints size={16}/></span><div><div className="text-xs font-extrabold text-ink">3 · Walk</div><div className="mt-1 text-[11px] leading-relaxed text-slate-500">Test a 15–45 minute morning or evening loop, a 1.5–5 km route, or a walk to your office or transit stop. See highway exposure, park proximity, live AQI and UV.</div></div></div>
        </div>
        <div className="mt-4 rounded-2xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-2.5 text-[10px] leading-relaxed text-emerald-900"><b>Radical honesty:</b> every number comes from live public feeds. If a mirror is busy, the affected metric shows amber and is not scored — never filled with fake data. The bottom-right pill shows what is live right now.</div>
        <div className="mt-5 flex justify-end"><button type="button" onClick={() => setGuide(false)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white transition-colors duration-200 hover:bg-emerald-800">Explore stoop <ArrowRight size={14}/></button></div>
      </div>
    </div>}
  </div>
}

function computeLivabilitySafe({ data, weights, availability, rent, commute, commuteCost }: { data: ScoutData; weights: Weights; availability: { poi: boolean; noise: boolean }; rent: string; commute: string; commuteCost: string }) {
  return computeLivability({
    poi: data.poi, noise: data.noise, air: data.air, weather: data.weather, weights, availability, poiRadiusM: data.scanRadiusM,
    cost: { monthlyRent: rent === '' ? undefined : +rent, commuteAnchor: commute === '' && commuteCost === '' ? undefined : { label: 'Commute anchor', minutes: commute === '' ? 0 : +commute, costPerTrip: commuteCost === '' ? undefined : +commuteCost } }
  })
}
