import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearRentCastServerCache, parseRentCastQuery, rentCastProxyResult } from '../server/rentcast'
import { curatedListingImage, fetchRentCastListings, mapRentCastRows } from '../src/services/listings'

const sampleRow = { id: 'rc-1', addressLine1: '123 Market St', city: 'San Francisco', state: 'CA', zipCode: '94103', latitude: 37.77, longitude: -122.42, price: 4200, bedrooms: 2, bathrooms: 1, squareFootage: 900, listedDate: '2026-12-01' }

beforeEach(() => clearRentCastServerCache())
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('secure RentCast server proxy', () => {
  it('accepts and rounds U.S. coordinates and rejects non-U.S. coordinates', () => {
    const us = parseRentCastQuery(new URLSearchParams({ lat: '37.7749', lng: '-122.4194', radius: '3', limit: '15' }))
    expect(us).toEqual({ lat: 37.77, lng: -122.42, radius: 3, limit: 15 })
    expect(parseRentCastQuery(new URLSearchParams({ lat: '18.5204', lng: '73.8567' }))).toBeNull()
    expect(parseRentCastQuery(new URLSearchParams({ lat: '51.5237', lng: '-0.0757' }))).toBeNull()
    expect(parseRentCastQuery(new URLSearchParams({ lat: '40.71', lng: '-74.0', limit: '999' }))?.limit).toBe(15)
  })

  it('returns a quiet fallback when the server key is missing', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const result = await rentCastProxyResult({ lat: 37.77, lng: -122.42, radius: 3, limit: 15 }, undefined)
    expect(result).toEqual({ status: 200, body: { source: 'fallback', listings: [] } })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('degrades to the public fallback when RentCast reports an inactive subscription or quota limit', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 403 })))
    const result = await rentCastProxyResult({ lat: 40.71, lng: -74.0, radius: 3, limit: 15 }, 'unit-test-server-key')
    expect(result).toEqual({ status: 200, body: { source: 'fallback', listings: [] } })
  })

  it('queries RentCast with X-Api-Key on the server and caches by rounded coordinates', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([sampleRow]), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const query = { lat: 37.77, lng: -122.42, radius: 3, limit: 15 }
    const first = await rentCastProxyResult(query, 'unit-test-server-key')
    const second = await rentCastProxyResult(query, 'unit-test-server-key')
    expect(first.body.source).toBe('rentcast')
    expect(first.body.listings).toHaveLength(1)
    expect(second.body.cached).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('latitude=37.77&longitude=-122.42&radius=3&status=Active&limit=15')
    expect((init.headers as Record<string, string>)['X-Api-Key']).toBe('unit-test-server-key')
  })
})

describe('client proxy mapping and 24h browser cache', () => {
  it('normalizes live rows and gives every listing a curated photo', () => {
    const rows = mapRentCastRows([sampleRow])
    expect(rows[0]).toMatchObject({ id: 'rentcast-rc-1', title: '123 Market St', monthlyPrice: 4200, currency: '$', source: 'RentCast Live', stateCode: 'CA', beds: 2, baths: 1 })
    expect(rows[0].imageUrl).toBe(curatedListingImage('San Francisco', 2))
    expect(rows[0].imageUrl).toMatch(/^https:\/\/images\.unsplash\.com\//)
  })

  it('calls only /api/listings and reuses localStorage for 24 hours', async () => {
    const memory = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value), removeItem: (key: string) => memory.delete(key), clear: () => memory.clear() })
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ source: 'rentcast', listings: [sampleRow] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const first = await fetchRentCastListings({ lat: 37.7749, lng: -122.4194 })
    const second = await fetchRentCastListings({ lat: 37.771, lng: -122.418 })
    expect(first).toHaveLength(1)
    expect(second).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/listings?lat=37.77&lng=-122.42&radius=3&limit=15')
    expect(memory.has('stoop:rentcast:v2:37.77,-122.42')).toBe(true)
  })
})
