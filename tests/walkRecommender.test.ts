import { describe, expect, it } from 'vitest'
import { buildWalkOptions, chooseWalkOption, estimateCalories, outAndBack, resolveWalkTarget, sliceRouteAtDistance, WALK_PACES } from '../src/engine/walkRecommender'
import type { WalkDestination } from '../src/services/overpass'

const line = (lengthM: number): { distanceM: number; durationS: number; coordinates: [number, number][] } => {
  // 0.001° longitude at the equator ≈ 111.32m per step
  const step = 0.001, steps = Math.max(2, Math.round(lengthM / 111.32))
  return { distanceM: lengthM, durationS: lengthM / (4.8 * 1000 / 3600), coordinates: Array.from({ length: steps + 1 }, (_, i) => [i * step, 0] as [number, number]) }
}
const dest = (label: string, kind: WalkDestination['kind'] = 'park'): WalkDestination => ({ id: label, label, areaLabel: label, lat: 0, lng: 0.001, kind, distanceM: 111 })

describe('guided Calm Walk recommender', () => {
  it('resolves minutes, kilometres and calories with transparent MET math', () => {
    const minutes = resolveWalkTarget('minutes', 30, 'brisk')
    expect(minutes.durationS).toBe(1800); expect(minutes.distanceM).toBeCloseTo(2400, 0)
    expect(resolveWalkTarget('kilometers', 3, 'easy').durationS).toBe(2700)
    expect(estimateCalories(3600, 'brisk')).toBe(231) // 3.3 MET × 70kg × 1h
    const kcal = resolveWalkTarget('calories', 200, 'brisk')
    expect(kcal.durationS).toBeCloseTo(200 / (3.3 * 70) * 3600, 2)
    expect(WALK_PACES.power.minPerKm).toBeCloseTo(9.375, 3)
  })
  it('truncates real route geometry at the target distance and reverses it for a true out-and-back', () => {
    const route = line(1000); const half = sliceRouteAtDistance(route, 500); const back = outAndBack(half)
    expect(half.distanceM).toBe(500); expect(half.coordinates.length).toBeGreaterThan(2)
    expect(back.distanceM).toBe(1000); expect(back.coordinates[0]).toEqual(half.coordinates[0]); expect(back.coordinates.at(-1)).toEqual(half.coordinates[0])
    expect(back.coordinates[half.coordinates.length - 1]).toEqual(half.coordinates.at(-1))
  })
  it('chooses the route option that best matches the goal', () => {
    const target = resolveWalkTarget('kilometers', 1.5, 'brisk')
    const short = line(500), long = line(2600)
    const options = buildWalkOptions([{ route: short, destination: dest('Near Park') }, { route: long, destination: dest('Far Park') }], target)
    const chosen = chooseWalkOption(options)
    expect(Math.abs(chosen.route.distanceM - 1500)).toBeLessThan(180)
    expect(chosen.destination.label).toBe('Far Park')
    expect(chosen.label).toContain('Out-and-back toward Far Park')
  })
})
