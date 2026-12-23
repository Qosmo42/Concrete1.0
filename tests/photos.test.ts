import { describe, expect, it } from 'vitest'
import { mapThumbnail, matchNearbyPhotos } from '../src/services/photos'
import type { POI } from '../src/services/types'

const poi = (overrides: Partial<POI>): POI => ({ id: 'p1', name: 'Blue Tokai Coffee Roasters', category: 'cafe', lat: 0, lng: 0, ...overrides })
const candidate = (id: string, title: string, lat = 0, lng = 0) => ({ id, title, url: `https://upload.wikimedia.org/${id}.jpg`, lat, lng, credit: 'Wikimedia Commons' })

describe('photo service fallback', () => {
  it('returns a crisp OpenStreetMap street-tile preview when no Wikimedia photo matches', () => {
    expect(matchNearbyPhotos([poi({})], [candidate('hall', 'City Hall exterior', 0.002, 0)])).toEqual({})
    const fallback = mapThumbnail(18.5362, 73.8939)
    expect(fallback.kind).toBe('map'); expect(fallback.url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/16\/\d+\/\d+\.png$/); expect(fallback.attribution).toContain('OpenStreetMap')
  })
  it('matches distinctive names and named parks, ignores unrelated event snapshots, and never duplicates an image', () => {
    const cafe = poi({ id: 'cafe' })
    const matched = matchNearbyPhotos([cafe], [candidate('hall', 'City Hall'), candidate('event', 'Blue Tokai Meetup Day 1'), candidate('tokai', 'Blue Tokai roastery facade')])
    expect(matched.cafe).toMatchObject({ kind: 'photo', url: 'https://upload.wikimedia.org/tokai.jpg' })
    const park = poi({ id: 'park', name: 'Koregaon Park Garden', category: 'park', lat: 18.5362, lng: 73.8939 })
    const parkMatch = matchNearbyPhotos([park], [candidate('green', 'Quiet garden path', 18.5372, 73.8939)])
    expect(parkMatch.park?.kind).toBe('photo')
    const a = poi({ id: 'a' }); const b = poi({ id: 'b', name: 'Blue Tokai Roasters Second' })
    expect(Object.keys(matchNearbyPhotos([a, b], [candidate('only', 'Blue Tokai Roasters')]))).toHaveLength(1)
  })
})
