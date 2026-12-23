import type { OSRMRoute } from '../services/osrm'
import type { WalkDestination } from '../services/overpass'

export type WalkGoal = 'minutes' | 'kilometers' | 'calories'
export type PaceKey = 'easy' | 'brisk' | 'power'
export type PaceProfile = { key: PaceKey; label: string; speedKmh: number; met: number; minPerKm: number }

/** Walking speeds + MET values follow the Compendium of Physical Activities walking categories. */
export const WALK_PACES: Record<PaceKey, PaceProfile> = {
  easy: { key: 'easy', label: 'Easy Stroll', speedKmh: 4.0, met: 3.0, minPerKm: 15 },
  brisk: { key: 'brisk', label: 'Brisk Walk', speedKmh: 4.8, met: 3.3, minPerKm: 12.5 },
  power: { key: 'power', label: 'Power Walk', speedKmh: 6.4, met: 4.3, minPerKm: 9.375 }
}
export const DEFAULT_WALK_WEIGHT_KG = 70
export const GOAL_OPTIONS: Record<WalkGoal, number[]> = { minutes: [15, 30, 45, 60], kilometers: [1.5, 3, 5], calories: [100, 200, 350] }

export type WalkTarget = { goal: WalkGoal; goalValue: number; pace: PaceProfile; weightKg: number; distanceM: number; durationS: number; targetCalories: number | null }
export function resolveWalkTarget(goal: WalkGoal, goalValue: number, paceKey: PaceKey, weightKg = DEFAULT_WALK_WEIGHT_KG): WalkTarget {
  const pace = WALK_PACES[paceKey], speedMs = (pace.speedKmh * 1000) / 3600
  let distanceM: number, durationS: number
  if (goal === 'minutes') { durationS = goalValue * 60; distanceM = speedMs * durationS }
  else if (goal === 'kilometers') { distanceM = goalValue * 1000; durationS = distanceM / speedMs }
  else { durationS = (goalValue / (pace.met * weightKg)) * 3600; distanceM = speedMs * durationS }
  return { goal, goalValue, pace, weightKg, distanceM, durationS, targetCalories: goal === 'calories' ? goalValue : null }
}
/** Standard MET estimate: kcal = MET × body mass (kg) × duration (hours). */
export function estimateCalories(durationS: number, paceKey: PaceKey, weightKg = DEFAULT_WALK_WEIGHT_KG) {
  return Math.round(WALK_PACES[paceKey].met * weightKg * (durationS / 3600))
}
export function formatPace(paceKey: PaceKey) {
  const p = WALK_PACES[paceKey]
  const min = Math.floor(p.minPerKm), sec = Math.round((p.minPerKm - min) * 60)
  return { kmh: p.speedKmh, minPerKm: `${min}:${String(sec).padStart(2, '0')} /km` }
}

const toRad = (d: number) => d * Math.PI / 180
export function haversineCoord(a: [number, number], b: [number, number]) {
  const dLat = toRad(b[1] - a[1]), dLng = toRad(b[0] - a[0])
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(x))
}

/** Real OSRM geometry truncated at a target distance, interpolating the final point on its last segment. */
export function sliceRouteAtDistance(route: OSRMRoute, distanceM: number): OSRMRoute {
  if (distanceM <= 0 || route.coordinates.length < 2) return { distanceM: 0, durationS: 0, coordinates: route.coordinates.slice(0, 1) }
  const geometryTotal = route.coordinates.slice(1).reduce((sum, coord, index) => sum + haversineCoord(route.coordinates[index], coord), 0)
  const ratioToRoute = geometryTotal > 0 ? route.distanceM / geometryTotal : 1
  const targetGeometry = distanceM / ratioToRoute
  if (targetGeometry >= geometryTotal) return { ...route, coordinates: route.coordinates.slice() }
  let walked = 0
  const coords: [number, number][] = [route.coordinates[0]]
  for (let i = 1; i < route.coordinates.length; i++) {
    const a = route.coordinates[i - 1], b = route.coordinates[i], segment = haversineCoord(a, b)
    if (walked + segment >= targetGeometry) {
      const t = segment === 0 ? 0 : (targetGeometry - walked) / segment
      coords.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); walked += segment * t; break
    }
    coords.push(b); walked += segment
  }
  const fraction = Math.max(0, Math.min(1, walked / geometryTotal))
  return { distanceM: distanceM, durationS: route.durationS * fraction, coordinates: coords }
}
export function outAndBack(route: OSRMRoute): OSRMRoute {
  return { distanceM: route.distanceM * 2, durationS: route.durationS * 2, coordinates: [...route.coordinates, ...route.coordinates.slice(0, -1).reverse()] }
}

export type WalkOption = { route: OSRMRoute; destination: WalkDestination; kind: 'one-way' | 'out-and-back' | 'out-and-back-turnaround'; label: string; error: number }
export function buildWalkOptions(candidates: { route: OSRMRoute; destination: WalkDestination }[], target: WalkTarget): WalkOption[] {
  const options: WalkOption[] = []
  for (const { route, destination } of candidates) {
    const oneWay: WalkOption = { route, destination, kind: 'one-way', label: `One-way to ${destination.label}`, error: 1 }
    const fullReturn = outAndBack(route)
    const fullBack: WalkOption = { route: fullReturn, destination, kind: 'out-and-back', label: `Out-and-back to ${destination.label}`, error: 1 }
    options.push(oneWay, fullBack)
    const halfTarget = target.distanceM / 2
    if (route.distanceM > halfTarget * 1.04) {
      const half = sliceRouteAtDistance(route, halfTarget), loop = outAndBack(half)
      options.push({ route: loop, destination, kind: 'out-and-back-turnaround', label: `Out-and-back toward ${destination.label}`, error: 1 })
    }
  }
  return options.map(option => {
    const durationError = Math.abs(option.route.durationS - target.durationS) / Math.max(1, target.durationS)
    const distanceError = Math.abs(option.route.distanceM - target.distanceM) / Math.max(1, target.distanceM)
    let error = target.goal === 'kilometers' ? 0.78 * distanceError + 0.22 * durationError : 0.72 * durationError + 0.28 * distanceError
    if (option.kind === 'out-and-back-turnaround') error += 0.07
    if (option.destination.kind === 'park' || option.destination.kind === 'water') error -= 0.025
    return { ...option, error }
  })
}
export function chooseWalkOption(options: WalkOption[]) {
  if (!options.length) throw new Error('No real walking routes available')
  return options.reduce((best, option) => option.error < best.error ? option : best)
}
