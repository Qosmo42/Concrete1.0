import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import type { FairOrigin, Mode } from '../appTypes'
import type { Listing } from '../services/listings'
import type { LatLng, NoiseSource, Place, POI } from '../services/types'
import type { SafetyPoint } from '../services/safety'
import { heatmapWeightForHour, type HeatmapKind } from '../data/usStateIntel'
import type { OSRMRoute } from '../services/osrm'

export type MapListing = Listing & { truthTone?: 'emerald' | 'amber' | 'crimson' | 'slate' }
export type CameraRequest =
  | { key: string; kind: 'fly'; center: [number, number]; zoom: number; pitch?: number }
  | { key: string; kind: 'bounds'; coords: [number, number][]; maxZoom?: number; pitch?: number }

type FairLayer = {
  origins: FairOrigin[]
  candidate: LatLng | null
  radiusM: number
  routes: { origin: FairOrigin; route: OSRMRoute | null }[]
  venues: POI[]
}
type WalkPickLayer = { id: string; index: number; label: string; coordinates: [number, number][]; destination: LatLng }
type CalmLayers = { start: Place | null; dest: Place | null; fastest: OSRMRoute | null; calmest: OSRMRoute | null; sameRoute: boolean; highlight: 'fastest' | 'calmest' | null; picks?: WalkPickLayer[]; selectedPickId?: string | null }

export type MapTheme = 'day' | 'night'
const MAP_STYLES: Record<MapTheme, string> = {
  day: 'https://tiles.openfreemap.org/styles/liberty',
  night: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
}
type Props = {
  mode: Mode
  mapTheme: MapTheme
  pitch3D: boolean
  camera: CameraRequest | null
  pois: POI[]
  noise: NoiseSource[]
  heatPois: POI[]
  heatNoise: NoiseSource[]
  safetyPoints: SafetyPoint[]
  heatmap: HeatmapKind
  activeHour: number
  affordableMaxRent?: number | null
  fair?: FairLayer
  calm?: CalmLayers
  listings: MapListing[]
  selectedListingId: string | null
  inspectCenter: LatLng | null
  focusVenue: { poi: POI; nonce: number } | null
  onSelect: (lat: number, lng: number) => void
  onVenueSelect: (poi: POI) => void
  onRouteHighlight: (route: 'fastest' | 'calmest') => void
  onSelectWalkPick?: (id: string) => void
  onListingSelect: (listing: MapListing) => void
}

const CATEGORY_META: Record<string, { label: string; color: string }> = {
  cafe: { label: 'Café', color: '#7c3aed' }, restaurant: { label: 'Restaurant', color: '#f97316' }, grocery: { label: 'Grocery', color: '#059669' },
  transit: { label: 'Transit', color: '#2563eb' }, park: { label: 'Park / garden', color: '#10b981' }, gym: { label: 'Gym', color: '#dc2626' }, hospital: { label: 'Hospital / clinic', color: '#e11d48' }, bar: { label: 'Bar / pub', color: '#475569' }
}
const leftInset = (width: number) => width > 900 ? Math.min(450, width * 0.34) : Math.min(425, width * 0.64)
const emptyFC = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] })
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string))

function circlePolygon(center: LatLng, radiusM: number, steps = 72): [number, number][][] {
  const latRad = center.lat * Math.PI / 180
  const ring: [number, number][] = []
  for (let i = 0; i < steps; i++) {
    const angle = (i * Math.PI * 2) / steps
    ring.push([center.lng + (Math.cos(angle) * radiusM) / (111320 * Math.cos(latRad)), center.lat + (Math.sin(angle) * radiusM) / 111320])
  }
  ring.push(ring[0])
  return [ring]
}

function popupHtml(poi: POI, mode: Mode) {
  const meta = CATEGORY_META[poi.category] ?? { label: poi.category, color: '#475569' }
  const origin = mode === 'fair' ? 'the fairest neighborhood' : mode === 'home' ? 'your home' : 'this street'
  return `<div style="padding:12px 14px;min-width:170px;max-width:250px;font-family:Inter,-apple-system,sans-serif">
    <div style="display:flex;align-items:center;gap:6px;font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#4B5563"><span style="width:7px;height:7px;border-radius:99px;background:${meta.color}"></span>${escapeHtml(meta.label)}</div>
    <div style="margin-top:5px;font-size:14px;font-weight:750;color:#111827;line-height:1.25">${escapeHtml(poi.name)}</div>
    ${poi.distanceM != null ? `<div style="margin-top:4px;font-size:11px;color:#4B5563">${poi.distanceM}m from ${origin}</div>` : ''}
  </div>`
}

export default function MapCanvas({ mode, mapTheme, pitch3D, camera, pois, noise, heatPois, heatNoise, safetyPoints, heatmap, activeHour, affordableMaxRent, fair, calm, listings, selectedListingId, inspectCenter, focusVenue, onSelect, onVenueSelect, onRouteHighlight, onSelectWalkPick, onListingSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const popupRef = useRef<maplibregl.Popup | null>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])
  const pitchRef = useRef(pitch3D)
  const selectRef = useRef(onSelect); selectRef.current = onSelect
  const venueRef = useRef(onVenueSelect); venueRef.current = onVenueSelect
  const highlightRef = useRef(onRouteHighlight); highlightRef.current = onRouteHighlight
  const walkPickRef = useRef(onSelectWalkPick); walkPickRef.current = onSelectWalkPick
  const listingMarkersRef = useRef<maplibregl.Marker[]>([])
  const listingSelectRef = useRef(onListingSelect); listingSelectRef.current = onListingSelect
  const [ready, setReady] = useState(false)
  const pitchInitialized = useRef(false)
  const themeRef = useRef<MapTheme>(mapTheme); themeRef.current = mapTheme
  const loadedThemeRef = useRef<MapTheme>(mapTheme)
  const styleReadyRef = useRef(false)
  const eventsBoundRef = useRef(false)
  const installRef = useRef<((map: maplibregl.Map) => void) | null>(null)
  pitchRef.current = pitch3D

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLES[themeRef.current],
      center: [-122.4268, 37.7599], zoom: 13.4, pitch: 52, bearing: -18,
      attributionControl: { compact: true }
    })
    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    const installLayers = () => {
      if (map.getSource('stoop-pois')) return
      if (themeRef.current === 'night' && map.getSource('openmaptiles') && !map.getLayer('stoop-night-buildings')) {
        map.addLayer({ id: 'stoop-night-buildings', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13, paint: { 'fill-extrusion-color': '#1e293b', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.9 } } as maplibregl.LayerSpecification)
      }
      map.addSource('stoop-pois', { type: 'geojson', data: emptyFC() })
      map.addSource('stoop-noise', { type: 'geojson', data: emptyFC() })
      map.addSource('fair-zone', { type: 'geojson', data: emptyFC() })
      map.addSource('fair-routes', { type: 'geojson', data: emptyFC() })
      map.addSource('calm-fastest', { type: 'geojson', data: emptyFC() })
      map.addSource('calm-calmest', { type: 'geojson', data: emptyFC() })
      map.addSource('inspect-rings', { type: 'geojson', data: emptyFC() })
      map.addSource('heat-walkability', { type: 'geojson', data: emptyFC() })
      map.addSource('heat-noise', { type: 'geojson', data: emptyFC() })
      map.addSource('heat-safety', { type: 'geojson', data: emptyFC() })

      map.addLayer({ id: 'heat-walkability', type: 'heatmap', source: 'heat-walkability', layout: { visibility: 'none' }, paint: { 'heatmap-weight': ['coalesce', ['get', 'weight'], 1], 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 1.3, 16, 2.4], 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(16,185,129,0)', 0.15, 'rgba(16,185,129,0.45)', 0.45, 'rgba(13,148,136,0.72)', 0.75, 'rgba(5,150,105,0.88)', 1, 'rgba(4,120,87,0.96)'], 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 18, 16, 56], 'heatmap-opacity': 0.85 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'heat-noise', type: 'heatmap', source: 'heat-noise', layout: { visibility: 'none' }, paint: { 'heatmap-weight': ['coalesce', ['get', 'weight'], 1], 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 1.3, 16, 2.4], 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(245,158,11,0)', 0.15, 'rgba(245,158,11,0.48)', 0.45, 'rgba(249,115,22,0.72)', 0.75, 'rgba(220,38,38,0.88)', 1, 'rgba(153,27,27,0.96)'], 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 18, 16, 54], 'heatmap-opacity': 0.85 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'heat-safety', type: 'heatmap', source: 'heat-safety', layout: { visibility: 'none' }, paint: { 'heatmap-weight': ['coalesce', ['get', 'weight'], 1], 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 1.3, 16, 2.4], 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(251,191,36,0)', 0.15, 'rgba(251,191,36,0.48)', 0.45, 'rgba(245,158,11,0.72)', 0.75, 'rgba(225,29,72,0.88)', 1, 'rgba(159,18,57,0.96)'], 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 18, 16, 52], 'heatmap-opacity': 0.85 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'inspect-rings-fill', type: 'fill', source: 'inspect-rings', paint: { 'fill-color': ['match', ['get', 'kind'], 'noise', '#fb7185', '#10b981'], 'fill-opacity': ['match', ['get', 'kind'], 'noise', 0.07, 0.045] } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'inspect-rings-outline', type: 'line', source: 'inspect-rings', paint: { 'line-color': ['match', ['get', 'kind'], 'noise', '#e11d48', '#059669'], 'line-width': 1.5, 'line-opacity': 0.58, 'line-dasharray': [2.2, 1.6] } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'fair-zone-fill', type: 'fill', source: 'fair-zone', paint: { 'fill-color': '#10b981', 'fill-opacity': 0.13 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'fair-zone-outline', type: 'line', source: 'fair-zone', paint: { 'line-color': '#059669', 'line-width': 2, 'line-opacity': 0.78, 'line-dasharray': [2, 1.6] } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'fair-routes-glow', type: 'line', source: 'fair-routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 17, 'line-blur': 9, 'line-opacity': 0.22 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'fair-routes-casing', type: 'line', source: 'fair-routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'fair-routes-core', type: 'line', source: 'fair-routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5.2, 'line-opacity': 0.96 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'calm-calmest-glow', type: 'line', source: 'calm-calmest', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#10b981', 'line-width': 18, 'line-blur': 10, 'line-opacity': 0.24 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'calm-calmest-casing', type: 'line', source: 'calm-calmest', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 10, 'line-opacity': 0.88 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'calm-calmest-core', type: 'line', source: 'calm-calmest', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#059669', 'line-width': 6.2, 'line-opacity': 0.98 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'calm-fastest-casing', type: 'line', source: 'calm-fastest', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7.5, 'line-opacity': 0.72 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'calm-fastest-line', type: 'line', source: 'calm-fastest', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#475569', 'line-width': 4, 'line-opacity': 0.92, 'line-dasharray': [1.6, 1.4] } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'stoop-noise-circles', type: 'circle', source: 'stoop-noise', paint: { 'circle-color': '#dc2626', 'circle-radius': 7, 'circle-opacity': 0.58, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } } as maplibregl.LayerSpecification)
      map.addLayer({ id: 'stoop-poi-circles', type: 'circle', source: 'stoop-pois', paint: { 'circle-color': ['match', ['get', 'category'], 'cafe', '#7c3aed', 'restaurant', '#f97316', 'grocery', '#059669', 'transit', '#2563eb', 'park', '#10b981', 'gym', '#dc2626', 'hospital', '#e11d48', 'bar', '#475569', '#475569'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4.8, 16, 7.2], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } } as maplibregl.LayerSpecification)

      const interactive = ['stoop-poi-circles', 'fair-routes-core', 'calm-calmest-core', 'calm-fastest-line']
      if (!eventsBoundRef.current) {
      eventsBoundRef.current = true
      map.on('click', 'stoop-poi-circles', event => {
        const feature = event.features?.[0]; if (!feature) return
        const props = feature.properties as Record<string, unknown>
        venueRef.current({ id: String(props.id), name: String(props.name), category: String(props.category), lat: Number(props.lat), lng: Number(props.lng), distanceM: props.distanceM == null ? undefined : Number(props.distanceM) })
      })
      map.on('click', 'calm-calmest-core', () => highlightRef.current('calmest'))
      map.on('click', 'calm-fastest-line', event => {
        const pickId = event.features?.[0]?.properties?.pickId
        if (pickId && walkPickRef.current) { walkPickRef.current(String(pickId)); return }
        highlightRef.current('fastest')
      })
      map.on('click', event => {
        if (map.queryRenderedFeatures(event.point, { layers: interactive }).length) return
        selectRef.current(event.lngLat.lat, event.lngLat.lng)
      })
      for (const layer of interactive) {
        map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer' })
        map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = '' })
      }
      }
      styleReadyRef.current = true
      loadedThemeRef.current = themeRef.current
      setReady(true)
    }
    installRef.current = installLayers
    map.on('load', installLayers)
    return () => { installRef.current = null; styleReadyRef.current = false; eventsBoundRef.current = false; markersRef.current.forEach(marker => marker.remove()); listingMarkersRef.current.forEach(marker => marker.remove()); popupRef.current?.remove(); map.remove(); mapRef.current = null; setReady(false) }
  }, [])

  // Day ↔ Night switches the real OpenFreeMap vector style, then re-installs our live layers and dark 3D buildings.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReadyRef.current || loadedThemeRef.current === mapTheme) return
    loadedThemeRef.current = mapTheme
    setReady(false)
    map.setStyle(MAP_STYLES[mapTheme])
    map.once('style.load', () => { installRef.current?.(map) })
  }, [mapTheme])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !camera) return
    const apply = () => {
      const flyLeft = leftInset(containerRef.current?.clientWidth ?? 1280)
      if (camera.kind === 'fly') {
        map.flyTo({ center: camera.center, zoom: camera.zoom, pitch: pitchRef.current ? (camera.pitch ?? 52) : 0, bearing: -16, duration: 1500, essential: true, padding: { top: 0, bottom: 0, left: flyLeft, right: 0 } })
      } else if (camera.coords.length > 1) {
        const bounds = new maplibregl.LngLatBounds()
        camera.coords.forEach(coord => bounds.extend(coord))
        const width = containerRef.current?.clientWidth ?? 1280
        // Keep every pin and route clear of the floating command sheet on the left.
        const left = leftInset(width)
        map.fitBounds(bounds, { padding: { top: 118, bottom: 100, left, right: 42 }, maxZoom: camera.maxZoom ?? 15.2, duration: 1400, essential: true, pitch: pitchRef.current ? (camera.pitch ?? 52) : 0, bearing: -14 } as maplibregl.FitBoundsOptions)
      } else if (camera.coords.length === 1) {
        map.flyTo({ center: camera.coords[0], zoom: 14.2, pitch: pitchRef.current ? 52 : 0, duration: 1200, essential: true, padding: { top: 0, bottom: 0, left: flyLeft, right: 0 } })
      }
    }
    if (map.isStyleLoaded()) apply(); else map.once('load', apply)
    return () => { map.off('load', apply) }
  }, [camera?.key])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    // The first ready transition must not cancel the initial fly-to-home camera request.
    if (!pitchInitialized.current) { pitchInitialized.current = true; return }
    map.easeTo({ pitch: pitch3D ? 52 : 0, duration: 550, essential: true })
  }, [pitch3D, ready])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    ;(map.getSource('stoop-pois') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: pois.map(poi => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [poi.lng, poi.lat] }, properties: { ...poi } })) })
    ;(map.getSource('stoop-noise') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: noise.map(item => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [item.lng, item.lat] }, properties: { ...item } })) })
  }, [pois, noise, mode, ready])

  // Native MapLibre WebGL heatmaps. Weights follow the 24-hour scrubber and never rely on mock points.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const point = (lat: number, lng: number, weight: number, kind: string) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [lng, lat] }, properties: { weight, kind } })
    const walk = heatPois.filter(poi => ['cafe', 'grocery', 'park', 'transit'].includes(poi.category)).map(poi => point(poi.lat, poi.lng, heatmapWeightForHour('walkability', poi.category, activeHour), poi.category))
    const barPois = heatPois.filter(poi => poi.category === 'bar').map(poi => point(poi.lat, poi.lng, heatmapWeightForHour('noise', 'bar', activeHour), 'bar'))
    const noiseFeatures = heatNoise.map(item => point(item.lat, item.lng, heatmapWeightForHour('noise', item.type === 'major road' ? 'arterial' : item.type, activeHour), item.type))
    const safetyFeatures = safetyPoints.map(item => point(item.lat, item.lng, heatmapWeightForHour('safety', 'incident', activeHour), 'incident'))
    ;(map.getSource('heat-walkability') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: walk })
    ;(map.getSource('heat-noise') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: [...noiseFeatures, ...barPois] })
    ;(map.getSource('heat-safety') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: safetyFeatures })
    for (const [layer, kind] of [['heat-walkability', 'walkability'], ['heat-noise', 'noise'], ['heat-safety', 'safety']] as const) {
      if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', heatmap === kind ? 'visible' : 'none')
    }
  }, [ready, heatmap, activeHour, heatPois, heatNoise, safetyPoints])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const zoneSource = map.getSource('fair-zone') as maplibregl.GeoJSONSource | undefined
    const routesSource = map.getSource('fair-routes') as maplibregl.GeoJSONSource | undefined
    if (mode === 'fair' && fair?.candidate) {
      zoneSource?.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: circlePolygon(fair.candidate, fair.radiusM) }, properties: {} }] })
      routesSource?.setData({ type: 'FeatureCollection', features: fair.routes.flatMap(({ origin, route }) => route ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: route.coordinates }, properties: { color: origin.color, letter: origin.letter } }] : []) })
    } else { zoneSource?.setData(emptyFC()); routesSource?.setData(emptyFC()) }
  }, [mode, fair, ready])

  // Selected Street Truth rings: 250m noise/friction + 600m walkability context stays on the map.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const rings = map.getSource('inspect-rings') as maplibregl.GeoJSONSource | undefined
    if (mode === 'scout' && inspectCenter && Number.isFinite(inspectCenter.lat) && Number.isFinite(inspectCenter.lng)) {
      rings?.setData({ type: 'FeatureCollection', features: [
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: circlePolygon(inspectCenter, 250) }, properties: { kind: 'noise' } },
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: circlePolygon(inspectCenter, 600) }, properties: { kind: 'walkability' } }
      ] })
    } else rings?.setData(emptyFC())
  }, [mode, inspectCenter?.lat, inspectCenter?.lng, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const fastestSource = map.getSource('calm-fastest') as maplibregl.GeoJSONSource | undefined
    const calmestSource = map.getSource('calm-calmest') as maplibregl.GeoJSONSource | undefined
    if (mode === 'calm' && calm?.picks && calm.picks.length > 0) {
      const selected = calm.picks.find(p => p.id === calm.selectedPickId) ?? calm.picks[0]
      const others = calm.picks.filter(p => p.id !== selected.id)
      calmestSource?.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: selected.coordinates }, properties: { pickId: selected.id } }] })
      fastestSource?.setData({ type: 'FeatureCollection', features: others.map(p => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: p.coordinates }, properties: { pickId: p.id } })) })
    } else if (mode === 'calm' && calm?.calmest) {
      const showBoth = !calm.sameRoute && !!calm.fastest
      fastestSource?.setData({ type: 'FeatureCollection', features: showBoth ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: calm.fastest!.coordinates }, properties: {} }] : [] })
      calmestSource?.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: calm.calmest.coordinates }, properties: {} }] })
    } else { fastestSource?.setData(emptyFC()); calmestSource?.setData(emptyFC()) }
    const highlight = calm?.highlight ?? null
    const fastestStrong = highlight === 'fastest'
    const calmStrong = highlight === 'calmest'
    if (map.getLayer('calm-fastest-line')) {
      map.setPaintProperty('calm-fastest-line', 'line-width', fastestStrong ? 6.2 : highlight === 'calmest' ? 3.4 : 4.2)
      map.setPaintProperty('calm-fastest-line', 'line-opacity', fastestStrong ? 0.98 : highlight === 'calmest' ? 0.38 : 0.9)
      map.setPaintProperty('calm-fastest-casing', 'line-width', fastestStrong ? 9.5 : 7.2)
      map.setPaintProperty('calm-fastest-casing', 'line-opacity', fastestStrong ? 0.9 : highlight === 'calmest' ? 0.4 : 0.7)
    }
    if (map.getLayer('calm-calmest-core')) {
      map.setPaintProperty('calm-calmest-core', 'line-width', calmStrong ? 8.2 : highlight === 'fastest' ? 4.4 : 6.2)
      map.setPaintProperty('calm-calmest-core', 'line-opacity', calmStrong ? 1 : highlight === 'fastest' ? 0.42 : 0.98)
      map.setPaintProperty('calm-calmest-glow', 'line-width', calmStrong ? 24 : 18)
      map.setPaintProperty('calm-calmest-glow', 'line-opacity', calmStrong ? 0.34 : highlight === 'fastest' ? 0.09 : 0.24)
    }
  }, [mode, calm, ready])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markersRef.current.forEach(marker => marker.remove()); markersRef.current = []
    const addMarker = (lng: number, lat: number, element: HTMLElement, title: string) => {
      element.title = title
      element.addEventListener('click', event => event.stopPropagation())
      markersRef.current.push(new maplibregl.Marker({ element, anchor: 'center' }).setLngLat([lng, lat]).addTo(map))
    }
    if (mode === 'fair' && fair) {
      fair.origins.forEach(origin => {
        const el = document.createElement('div'); el.className = 'stoop-origin-marker'; el.style.backgroundColor = origin.color; el.textContent = origin.letter
        el.setAttribute('aria-label', `Starting point ${origin.letter}: ${origin.label}`); el.setAttribute('role', 'img')
        addMarker(origin.lng, origin.lat, el, `${origin.letter} · ${origin.label}`)
      })
      if (fair.candidate && Number.isFinite(fair.candidate.lat) && Number.isFinite(fair.candidate.lng)) {
        const el = document.createElement('div'); el.className = 'stoop-fair-marker'; el.textContent = '★'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Fairest neighborhood sweet spot')
        addMarker(fair.candidate.lng, fair.candidate.lat, el, 'Fairest neighborhood to live — balanced commutes')
      }
    }
    if (mode === 'calm' && calm) {
      if (calm.start) { const el = document.createElement('div'); el.className = 'stoop-endpoint-marker'; el.style.backgroundColor = '#1e293b'; el.textContent = 'S'; el.setAttribute('aria-label', `Start: ${calm.start.label}`); el.setAttribute('role', 'img'); addMarker(calm.start.lng, calm.start.lat, el, `Start · ${calm.start.label}`) }
      if (calm.dest) { const el = document.createElement('div'); el.className = 'stoop-endpoint-marker'; el.style.backgroundColor = '#059669'; el.textContent = 'D'; el.setAttribute('aria-label', `Destination: ${calm.dest.label}`); el.setAttribute('role', 'img'); addMarker(calm.dest.lng, calm.dest.lat, el, `Destination · ${calm.dest.label}`) }
      if (calm.picks && calm.picks.length > 0) {
        const activeId = calm.selectedPickId ?? calm.picks[0].id
        for (const pick of calm.picks) {
          const isSelected = pick.id === activeId
          const wrap = document.createElement('div')
          wrap.className = 'stoop-marker-wrap'
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = `stoop-price-pill${isSelected ? ' selected' : ''}`
          const shortName = pick.label.length > 20 ? `${pick.label.slice(0, 19)}…` : pick.label
          btn.textContent = `${pick.index} · ${shortName}`
          btn.title = `Select walk #${pick.index}: ${pick.label}`
          btn.setAttribute('aria-label', `Select walk ${pick.index}: ${pick.label}`)
          btn.addEventListener('click', event => { event.stopPropagation(); walkPickRef.current?.(pick.id) })
          wrap.appendChild(btn)
          markersRef.current.push(new maplibregl.Marker({ element: wrap, anchor: 'bottom' }).setLngLat([pick.destination.lng, pick.destination.lat]).addTo(map))
        }
      }
    }
  }, [mode, fair, calm?.start, calm?.dest, calm?.picks, calm?.selectedPickId])

  // Floating apartment price pills: DOM markers avoid fighting MapLibre's WebGL context.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    listingMarkersRef.current.forEach(marker => marker.remove()); listingMarkersRef.current = []
    if (!((mode === 'scout' || mode === 'fair') && listings.length > 0)) return
    for (const listing of listings) {
      // Never put CSS transform/transition on MapLibre's root marker element (causes drift on zoom/pan).
      const wrap = document.createElement('div')
      wrap.className = 'stoop-marker-wrap'
      const el = document.createElement('button')
      el.type = 'button'
      const budgetTone = affordableMaxRent != null ? listing.monthlyPrice <= affordableMaxRent ? 'emerald' : 'crimson' : null
      el.className = `stoop-price-pill${selectedListingId === listing.id ? ' selected' : budgetTone ? ` ${budgetTone}` : listing.truthTone ? ` ${listing.truthTone}` : ''}`
      el.textContent = listing.currency === '₹' && listing.monthlyPrice >= 1000 ? `${listing.currency}${Math.round(listing.monthlyPrice / 1000)}k` : `${listing.currency}${Math.round(listing.monthlyPrice).toLocaleString('en-US')}`
      el.setAttribute('aria-label', `${listing.title}, ${listing.monthlyPrice} per month, ${listing.beds} bedrooms`)
      el.addEventListener('click', event => { event.stopPropagation(); listingSelectRef.current(listing) })
      wrap.appendChild(el)
      listingMarkersRef.current.push(new maplibregl.Marker({ element: wrap, anchor: 'bottom' }).setLngLat([listing.lng, listing.lat]).addTo(map))
    }
  }, [mode, listings, selectedListingId, affordableMaxRent])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!focusVenue) { popupRef.current?.remove(); popupRef.current = null; return }
    const { poi } = focusVenue
    // Place details now open as the Apple Maps-style ceramic Place Detail Card in the dock.
    popupRef.current?.remove(); popupRef.current = null
    const width = containerRef.current?.clientWidth ?? 1280
    map.easeTo({ center: [poi.lng, poi.lat], zoom: Math.max(map.getZoom(), 16.1), pitch: pitchRef.current ? 48 : 0, padding: { top: 0, bottom: 0, left: leftInset(width), right: 0 }, duration: 850, essential: true })
  }, [focusVenue, mode])

  return <div ref={containerRef} className="absolute inset-0" aria-label="Interactive 3D map" data-map-theme={mapTheme} data-poi-count={pois.length} data-noise-count={noise.length} />
}
