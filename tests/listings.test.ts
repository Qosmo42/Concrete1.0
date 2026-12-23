import { describe, expect, it } from 'vitest'
import { PUBLIC_LISTINGS } from '../src/data/publicListings'
import { filterListingsByBudget, isUsLocation, pricePillLabel, sortListingsByTrueCost, trueMonthlyCost, type Listing } from '../src/services/listings'

const listing = (id: string, monthlyPrice: number, currency: Listing['currency'] = '$'): Listing => ({
  id, title: id, address: id, lat: 0, lng: 0, monthlyPrice, currency, beds: 1, baths: 1, source: 'Public Dataset'
})

it('ships a cited, real public US snapshot for San Francisco and New York only', () => {
  const sf = PUBLIC_LISTINGS.filter(item => item.address.includes('San Francisco'))
  const nyc = PUBLIC_LISTINGS.filter(item => item.address.includes('New York'))
  expect(sf.length).toBeGreaterThanOrEqual(10)
  expect(nyc.length).toBeGreaterThanOrEqual(8)
  expect(PUBLIC_LISTINGS.length).toBe(sf.length + nyc.length)
  expect(PUBLIC_LISTINGS.every(item => item.source === 'Public Dataset' && item.asOf === '2026-09-14' && item.listingUrl && item.imageUrl && item.stateCode === (item.address.includes('San Francisco') ? 'CA' : 'NY') && item.monthlyPrice > 0)).toBe(true)
})

it('strictly gates Rent to Nominatim US country codes or U.S. bounds', () => {
  expect(isUsLocation({ countryCode: 'us', lat: 0, lng: 0 })).toBe(true)
  expect(isUsLocation({ countryCode: 'in', lat: 37.7599, lng: -122.4268 })).toBe(false)
  expect(isUsLocation({ countryCode: 'gb', lat: 51.5237, lng: -0.0757 })).toBe(false)
  expect(isUsLocation({ lat: 37.7599, lng: -122.4268 })).toBe(true)
})

it('filters live price pills by maximum monthly rent in the selected currency', () => {
  const rows = [listing('a', 2000), listing('b', 2600), listing('c', 4000, '£')]
  expect(filterListingsByBudget(rows, 2600, '$').map(item => item.id)).toEqual(['a', 'b'])
  expect(filterListingsByBudget(rows, 4000, '£').map(item => item.id)).toEqual(['c'])
  expect(filterListingsByBudget(rows, null, '$')).toHaveLength(3)
})

it('adds transparent commute fare and sorts by true monthly cost', () => {
  expect(trueMonthlyCost(listing('a', 3000), 120)).toEqual({ rent: 3000, commute: 2640, total: 5640 })
  expect(sortListingsByTrueCost([listing('a', 3000), listing('b', 2500), listing('c', 2000)], 100).map(item => item.id)).toEqual(['c', 'b', 'a'])
  expect(trueMonthlyCost(listing('a', 3000), null).total).toBe(3000)
})

it('formats compact Zillow-style price pills without hiding the currency', () => {
  expect(pricePillLabel(listing('a', 2650))).toBe('$2,650')
  expect(pricePillLabel(listing('b', 42000, '₹'))).toBe('₹42k')
})
