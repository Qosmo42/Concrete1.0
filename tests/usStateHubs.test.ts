import { describe, expect, it } from 'vitest'
import { US_STATE_HUBS, resolveStateCentroidToMetro } from '../src/data/usStateHubs'

describe('usStateHubs', () => {
  it('covers all 50 US states plus DC', () => {
    expect(US_STATE_HUBS).toHaveLength(51)
  })

  it('snaps bare state centroid searches like Ohio to their primary urban metro', () => {
    const snapped = resolveStateCentroidToMetro({
      id: 'nom-ohio',
      label: 'Ohio, United States',
      lat: 40.2253,
      lng: -82.6881,
      countryCode: 'us',
      stateCode: 'OH'
    })
    expect(snapped.label).toBe('Columbus, Ohio')
    expect(snapped.areaLabel).toBe('Columbus, OH')
    expect(snapped.lat).toBeCloseTo(39.9612, 3)
  })

  it('does not override specific city or neighborhood searches', () => {
    const specific = {
      id: 'nom-cleveland',
      label: 'Cleveland, Cuyahoga County, Ohio, United States',
      lat: 41.4993,
      lng: -81.6944,
      countryCode: 'us',
      stateCode: 'OH'
    }
    expect(resolveStateCentroidToMetro(specific)).toEqual(specific)
  })
})
