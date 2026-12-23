import { describe, expect, it } from 'vitest'
import { computeLivability } from '../src/engine/livability'
import { reversePlaceName } from '../src/services/geocoder'
import { buildPoiQuery, poiRules } from '../src/services/overpass'
import type { POI } from '../src/services/types'

const poi = (category: string): POI => ({ id: category + Math.random(), name: category, category, lat: 18.5, lng: 73.9 })
describe('adaptive density & reverse-geocoding polish', () => {
  it('reports the honest expanded radius in cited livability metrics', () => {
    const result = computeLivability({ poi: [poi('cafe'), poi('restaurant'), poi('grocery'), poi('park'), poi('transit')], noise: [], air: { aqi: 40, pm25: 10 }, weather: null, weights: { quietSleep: 1, walkability: 1, cleanAir: 1, dining: 1 }, cost: {}, poiRadiusM: 1500 })
    expect(result.components.find(c => c.label === 'Walkability')?.citation).toContain('within 1.5 km')
    expect(result.components.find(c => c.label === 'Dining & cafés')?.citation).toContain('within 1.5 km')
    expect(result.components.find(c => c.label === 'Walkability')?.citation).not.toContain('600m')
  })
  it('builds broader global/India OSM queries at the requested radius', () => {
    const q = buildPoiQuery({ lat: 18.5, lng: 73.9 }, 1500)
    expect(q).toContain('around:1500,18.5,73.9'); expect(q).toContain('fast_food'); expect(q).toContain('food_court'); expect(q).toContain('bakery'); expect(q).toContain('pharmacy'); expect(q).toContain('playground'); expect(q).toContain('bus_stop'); expect(q).toContain('subway_entrance')
    expect(Object.keys(poiRules)).toEqual(expect.arrayContaining(['cafe', 'restaurant', 'grocery', 'park', 'transit']))
  })
  it('formats reverse-geocoded pins as real locality · city names', () => {
    expect(reversePlaceName({ neighbourhood: 'Kondhwa', city: 'Pune' }, 'Kondhwa, Pune, Maharashtra')).toEqual({ label: 'Kondhwa · Pune', areaLabel: 'Kondhwa' })
    expect(reversePlaceName({ road: 'North Main Road', suburb: 'Koregaon Park', city: 'Pune' }).label).toBe('Koregaon Park · Pune')
    expect(reversePlaceName({ road: 'Lane 6', city: 'Pune' }).label).toBe('Lane 6 · Pune'.replace('Lane', 'Lane'))
  })
})
