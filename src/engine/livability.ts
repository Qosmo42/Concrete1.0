import type { AirQuality, NoiseSource, POI, Weather } from '../services/types'

export type Weights = { quietSleep: number; walkability: number; cleanAir: number; dining: number }
export type CostInputs = { monthlyRent?: number; commuteAnchor?: { label: string; minutes: number; costPerTrip?: number }; workdaysPerMonth?: number }
export type LivabilityInputs = { poi: POI[]; noise: NoiseSource[]; air: AirQuality | null; weather: Weather | null; weights: Weights; cost: CostInputs; availability?: { poi?: boolean; noise?: boolean }; poiRadiusM?: number }
export type LivabilityResult = {
  score: number
  components: { label: string; score: number; weight: number; citation: string }[]
  pros: { text: string; citation: string }[]
  cons: { text: string; citation: string }[]
  trueMonthlyCost: number | null
  monthlyRent: number | null
  monthlyCommuteCost: number | null
  workdaysPerMonth: number
  commuteMinutes: number | null
  counts: Record<string, number>
  amenityTotal: number
}

export const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value))
const nearestNoise = (noise: NoiseSource[]) => noise.reduce((min, item) => Math.min(min, item.distanceM), Infinity)

export function normalizeWeights(weights: Weights) {
  const total = Object.values(weights).reduce((a, b) => a + b, 0)
  return total === 0 ? { quietSleep: .25, walkability: .25, cleanAir: .25, dining: .25 } : Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, v / total])) as Weights
}

export function computeLivability(inputs: LivabilityInputs): LivabilityResult {
  const counts = inputs.poi.reduce<Record<string, number>>((acc, p) => { acc[p.category] = (acc[p.category] ?? 0) + 1; return acc }, {} as Record<string, number>)
  const amenityTotal = Object.values(counts).reduce((a, b) => a + b, 0)
  const amenities = (counts.grocery ?? 0) * 3 + (counts.transit ?? 0) * 2 + (counts.park ?? 0) * 2 + (counts.gym ?? 0) + (counts.hospital ?? 0) * 2
  const hasNoise = inputs.availability?.noise !== false
  const hasPoi = inputs.availability?.poi !== false
  let amenityScore = clamp((amenities / 18) * 100)
  const nearest = nearestNoise(inputs.noise)
  const quietScore = !hasNoise ? 50 : inputs.noise.length === 0 ? 90 : clamp((nearest / 250) * 100)
  const airScore = inputs.air ? clamp(100 - inputs.air.aqi) : 50
  const diningCount = (counts.cafe ?? 0) + (counts.restaurant ?? 0)
  const diningScore = hasPoi ? clamp((diningCount / 14) * 100) : 50
  if (!hasPoi) amenityScore = 50
  const scanM = inputs.poiRadiusM ?? 600, scanLabel = scanM >= 1000 ? `${+(scanM / 1000).toFixed(1)} km` : `${scanM} m`
  const weights = normalizeWeights(inputs.weights)
  const score = Math.round(quietScore * weights.quietSleep + amenityScore * weights.walkability + airScore * weights.cleanAir + diningScore * weights.dining)
  const components = [
    { label: 'Quiet sleep', score: Math.round(quietScore), weight: weights.quietSleep, citation: !hasNoise ? 'OSM noise feed unavailable — not scored' : inputs.noise.length ? `Closest friction: ${inputs.noise[0].type} ${inputs.noise[0].distanceM}m away (${inputs.noise.length} within 250m)` : 'No mapped motorway, rail or bar within 250m' },
    { label: 'Walkability', score: Math.round(amenityScore), weight: weights.walkability, citation: !hasPoi ? 'OSM amenity feed unavailable — not scored' : `${counts.grocery ?? 0} groceries · ${counts.transit ?? 0} transit stops · ${counts.park ?? 0} parks within ${scanLabel}` },
    { label: 'Clean air', score: Math.round(airScore), weight: weights.cleanAir, citation: inputs.air ? `Live US AQI ${inputs.air.aqi} · PM2.5 ${inputs.air.pm25} µg/m³` : 'Air feed unavailable — neutral 50, not scored as clean' },
    { label: 'Dining & cafés', score: Math.round(diningScore), weight: weights.dining, citation: !hasPoi ? 'OSM dining feed unavailable — not scored' : `${diningCount} cafés/restaurants within ${scanLabel}` }
  ]
  const pros = components.filter(c => c.score >= 65 && ((c.label !== 'Walkability' && c.label !== 'Dining & cafés') || hasPoi) && (c.label !== 'Quiet sleep' || hasNoise)).map(c => ({ text: `${c.label}: ${c.score}/100`, citation: c.citation }))
  const cons = components.filter(c => c.score < 50 && ((c.label !== 'Walkability' && c.label !== 'Dining & cafés') || hasPoi) && (c.label !== 'Quiet sleep' || hasNoise)).map(c => ({ text: `${c.label}: ${c.score}/100`, citation: c.citation }))
  const commuteMinutes = inputs.cost.commuteAnchor?.minutes ?? null
  const workdaysPerMonth = inputs.cost.workdaysPerMonth ?? 22
  const monthlyRent = inputs.cost.monthlyRent != null && Number.isFinite(inputs.cost.monthlyRent) ? Math.max(0, inputs.cost.monthlyRent) : null
  const fare = inputs.cost.commuteAnchor?.costPerTrip
  const monthlyCommuteCost = fare != null && Number.isFinite(fare) ? Math.round(Math.max(0, fare) * workdaysPerMonth) : null
  // All-in = rent + 22 round-trip commute fares. Commute time is displayed, never converted to invented wages.
  const trueMonthlyCost = monthlyRent == null ? null : Math.round(monthlyRent + (monthlyCommuteCost ?? 0))
  return { score, components, pros, cons, trueMonthlyCost, monthlyRent, monthlyCommuteCost, workdaysPerMonth, commuteMinutes, counts, amenityTotal }
}
