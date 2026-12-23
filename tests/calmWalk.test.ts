import { describe, expect, it } from 'vitest'
import { chooseRoutes, sampleRoute, scoreCalmRoute, walkAdvisory } from '../src/engine/calmWalk'
import type { OSRMRoute } from '../src/services/osrm'
import type { RouteEnvironment } from '../src/services/types'

const env = (overrides: Partial<RouteEnvironment> = {}): RouteEnvironment => ({ highways: [], footpaths: [], parks: [], available: { highways: true, footpaths: true, parks: true }, partial: [], ...overrides })
const route = (durationS: number, lat = 0): OSRMRoute => ({ durationS, distanceM: 333, coordinates: [[0, lat], [0.003, lat]] as [number, number][] })
const parkRing: [number, number][] = [[-0.0002, 0.0017], [0.0032, 0.0017], [0.0032, 0.0023], [-0.0002, 0.0023], [-0.0002, 0.0017]]

describe('Calm Walk route scoring', () => {
  it('samples routes evenly and computes real geometry-based exposure/proximity', () => {
    const samples = sampleRoute([...Array.from({ length: 20 }, (_, i) => [i * 0.0001, 0] as [number, number])], 10)
    expect(samples).toHaveLength(10)
    const scored = scoreCalmRoute(route(600), env({ highways: [{ id: 'h', name: 'Main', kind: 'primary', coordinates: [[0, 0], [0.0005, 0]] }] }), { aqi: 20, pm25: 8 })
    expect(scored.highwayExposure).toBe(0.5)
    expect(scored.greenProximity).toBe(0)
  })

  it('chooses the greener, quieter alternative over pure speed', () => {
    const fastest = route(300, 0)
    const slower = route(360, 0.002)
    const environment = env({
      highways: [{ id: 'h', name: 'Arterial', kind: 'primary', coordinates: [[0, 0], [0.003, 0]] }],
      parks: [{ id: 'p', name: 'Green', kind: 'park', ring: parkRing }],
      available: { highways: true, footpaths: false, parks: true }
    })
    const result = chooseRoutes([fastest, slower], environment, { aqi: 20, pm25: 8 })
    expect(result.fastest.route).toBe(fastest)
    expect(result.calmest.route).toBe(slower)
    expect(result.hasAlternative).toBe(true)
    expect(result.sameRoute).toBe(false)
    expect(result.fastest.highwayExposure).toBe(1)
    expect(result.calmest.highwayExposure).toBe(0)
    expect(result.calmest.greenProximity).toBe(1)
    expect(result.calmest.score).toBeGreaterThan(result.fastest.score)
  })

  it('does not fake metrics when OSM layers or air are unavailable', () => {
    const environment = env({ available: { highways: false, footpaths: false, parks: false } })
    const scored = scoreCalmRoute(route(600), environment, null)
    expect(scored.highwayExposure).toBeNull()
    expect(scored.greenProximity).toBeNull()
    expect(scored.parkProximity).toBeNull()
    expect(scored.quietPathShare).toBeNull()
  })

  it('reports a single route honestly', () => {
    const result = chooseRoutes([route(300)], env(), { aqi: 20, pm25: 8 })
    expect(result.hasAlternative).toBe(false)
    expect(result.sameRoute).toBe(true)
  })
})

describe('Air & UV walk advisory', () => {
  it('cites live readings and chooses a crimson advisory for sensitive-group AQI', () => {
    const advisory = walkAdvisory({ aqi: 110, pm25: 42.7, uvIndex: 4.3 }, { temperatureC: 26.2, windKph: 8, uvIndex: 6, daylightHours: 11.4 })
    expect(advisory.tone).toBe('crimson')
    expect(advisory.headline).toContain('sensitive groups')
    expect(advisory.detail).toContain('US AQI 110')
    expect(advisory.detail).toContain('PM2.5 42.7')
  })
  it('returns emerald for clean air and low UV, and slate when both feeds are missing', () => {
    expect(walkAdvisory({ aqi: 20, pm25: 5, uvIndex: 0 }, { temperatureC: 18, windKph: 4, uvIndex: 1, daylightHours: 11 }).tone).toBe('emerald')
    expect(walkAdvisory(null, null).tone).toBe('slate')
  })
})
