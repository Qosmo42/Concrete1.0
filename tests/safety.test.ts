import { describe, expect, it } from 'vitest'
import { FBI_STATE_SAFETY, fbiBaselineForState, topBiasCategories } from '../src/data/fbiStateSafety'
import { aggregateCounts, detectLiveCity, monthlyTrend, nycBoroughFromLabel, parseNycComplaintPoints, parseNycComplaints, parseNycHate, parseNycHatePoints, parseSafetyPoints, parseSfIncidents, parseSfPoints } from '../src/services/safety'

it('bundles the cited FBI baseline for all 50 states plus DC', () => {
  expect(FBI_STATE_SAFETY).toHaveLength(51)
  expect(new Set(FBI_STATE_SAFETY.map(row => row.code)).size).toBe(51)
  expect(FBI_STATE_SAFETY.every(row => row.year === 2024 && row.population > 0 && row.reportedHateIncidents >= 0)).toBe(true)
  expect(fbiBaselineForState('ny')?.name).toBe('New York')
  expect(fbiBaselineForState('District of Columbia')?.code).toBe('DC')
})

it('exposes real FBI values and the top bias categories', () => {
  const ny = fbiBaselineForState('NY')
  expect(ny?.reportedHateIncidents).toBe(915)
  expect(topBiasCategories(ny!).map(([label]) => label)).toEqual(['Religion', 'Race, ethnicity or ancestry', 'Sexual orientation'])
})

it('detects the live city feed and NYC borough labels', () => {
  expect(detectLiveCity({ lat: 40.71934, lng: -73.98402 })).toBe('nyc')
  expect(detectLiveCity({ lat: 37.7599, lng: -122.4268 })).toBe('sf')
  expect(detectLiveCity({ lat: 18.5204, lng: 73.8567 })).toBe('other')
  expect(nycBoroughFromLabel('Williamsburg, Brooklyn · New York')).toBe('Brooklyn')
  expect(nycBoroughFromLabel('Lower East Side, Manhattan · New York')).toBe('Manhattan')
})

it('aggregates official NYPD records without inventing categories', () => {
  const hate = [
    { bias_motive_description: 'ANTI-JEWISH', county: 'KINGS', patrol_borough_name: 'PATROL BORO BKLYN SOUTH' },
    { bias_motive_description: 'anti-jewish', county: 'KINGS', patrol_borough_name: 'PATROL BORO BKLYN SOUTH' },
    { bias_motive_description: 'ANTI-ASIAN', county: 'NEW YORK', patrol_borough_name: 'PATROL BORO MAN SOUTH' }
  ]
  const complaints = [{ ofns_desc: 'PETIT LARCENY' }, { ofns_desc: 'HARRASSMENT' }, { ofns_desc: 'PETIT LARCENY' }]
  expect(parseNycHate(hate, 'Brooklyn')).toEqual([{ label: 'Anti-Jewish', count: 2 }])
  expect(parseNycComplaints(complaints)).toEqual([{ label: 'Petit Larceny', count: 2 }, { label: 'Harrassment', count: 1 }])
})

it('aggregates SFPD incident categories and monthly trend from real field names', () => {
  const rows = [
    { incident_category: 'Larceny Theft', incident_datetime: '2026-11-02T10:00:00.000' },
    { incident_category: 'Burglary', incident_datetime: '2026-10-20T10:00:00.000' },
    { incident_category: 'Larceny Theft', incident_datetime: '2026-11-03T10:00:00.000' }
  ]
  expect(parseSfIncidents(rows)).toEqual([{ label: 'Larceny Theft', count: 2 }, { label: 'Burglary', count: 1 }])
  expect(monthlyTrend(rows, ['incident_datetime'])).toEqual([{ label: '10/26', count: 1 }, { label: '11/26', count: 2 }])
  expect(aggregateCounts([{ incident_category: '(null)' }], 'incident_category')).toEqual([])
})


it('extracts only real incident coordinates for the live WebGL safety heatmap', () => {
  expect(parseNycComplaintPoints([
    { lat_lon: '(40.71934, -73.98402)' },
    { latitude: '40.72190', longitude: '-73.98720' },
    { lat_lon: 'not a point' },
    { lat_lon: '(999, -73.9)' }
  ])).toEqual([{ lat: 40.71934, lng: -73.98402 }, { lat: 40.7219, lng: -73.9872 }])
  const hate = [
    { latitude: '40.70', longitude: '-73.99', county: 'KINGS', bias_motive_description: 'ANTI-JEWISH' },
    { latitude: '40.75', longitude: '-73.98', county: 'NEW YORK', bias_motive_description: 'ANTI-ASIAN' }
  ]
  expect(parseNycHatePoints(hate, 'Brooklyn')).toEqual([{ lat: 40.7, lng: -73.99 }])
  expect(parseSfPoints([{ point: 'POINT (-122.4194 37.7749)' }, { latitude: '', longitude: '' }])).toEqual([{ lat: 37.7749, lng: -122.4194 }])
  expect(parseSafetyPoints([{ point: 'POINT (nonsense)' }], { pointField: 'point', order: 'lnglat' })).toEqual([])
})
