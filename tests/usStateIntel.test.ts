import { describe, expect, it } from 'vitest'
import { SCRUB_END_HOUR, SCRUB_START_HOUR, US_STATE_INTEL, US_STATE_INTEL_CITATIONS, advanceScrubHour, affordabilityForSalary, clampScrubHour, heatmapWeightForHour, hourlyIndexForHour, themeForHour, usStateIntelFor } from '../src/data/usStateIntel'

describe('all-50-states + DC official intelligence', () => {
  it('bundles 51 unique jurisdictions with complete cited fields', () => {
    expect(US_STATE_INTEL).toHaveLength(51)
    expect(new Set(US_STATE_INTEL.map(row => row.code)).size).toBe(51)
    expect(US_STATE_INTEL.some(row => row.code === 'DC' && row.name === 'District of Columbia')).toBe(true)
    expect(US_STATE_INTEL.some(row => row.code === 'PR')).toBe(false)
    expect(US_STATE_INTEL_CITATIONS.census).toContain('ACS 2023')
    expect(US_STATE_INTEL_CITATIONS.beaRpp).toContain('Regional Price Parities')
    expect(US_STATE_INTEL_CITATIONS.hudTrend).toContain('FY2021–FY2025')
    for (const row of US_STATE_INTEL) {
      expect(row.costOfLivingIndex).toBeGreaterThan(70)
      expect(row.costOfLivingIndex).toBeLessThan(150)
      expect(row.medianHouseholdIncome).toBeGreaterThan(30000)
      expect(row.medianAge).toBeGreaterThan(25)
      expect(row.renterSharePct).toBeGreaterThan(10)
      expect(row.renterSharePct).toBeLessThan(70)
      expect(row.collegeGradPct).toBeGreaterThan(15)
      expect(row.collegeGradPct).toBeLessThan(65)
      expect(row.foreignBornPct).toBeGreaterThanOrEqual(0)
      expect(row.rentTrend5Yr.map(point => point.year)).toEqual([2021, 2022, 2023, 2024, 2025])
      expect(row.rentTrend5Yr.every(point => point.oneBed > 300)).toBe(true)
      expect(row.hudRents.studio).toBeGreaterThan(300)
      expect(row.hudRents.threeBed).toBeGreaterThan(row.hudRents.studio)
      expect(row.topIndustries).toHaveLength(3)
      expect(new Set(row.topIndustries).size).toBe(3)
    }
  })

  it('matches official spot values for California and Alabama', () => {
    const ca = usStateIntelFor('CA')!
    expect(ca.name).toBe('California')
    expect(ca.costOfLivingIndex).toBe(102.6)
    expect(ca.medianHouseholdIncome).toBe(96334)
    expect(ca.medianAge).toBe(37.6)
    expect(ca.renterSharePct).toBe(44.2)
    expect(ca.collegeGradPct).toBe(36.5)
    expect(ca.foreignBornPct).toBe(26.7)
    expect(ca.rentTrend5Yr[0].oneBed).toBe(1205)
    expect(ca.rentTrend5Yr[4].oneBed).toBe(1581)
    expect(ca.rentTrendDeltaPct).toBe(31.2)
    expect(ca.hudRents.oneBed).toBe(1665)
    expect(ca.topIndustries).toEqual(['Real estate and rental and leasing', 'Information', 'Professional, scientific, and technical services'])
    expect(usStateIntelFor('Alabama')?.code).toBe('AL')
    expect(usStateIntelFor('District of Columbia')?.costOfLivingIndex).toBeGreaterThan(100)
  })
})

describe('salary affordability math', () => {
  it('applies a transparent 30% rent rule with stretched and burdened bands', () => {
    const comfortable = affordabilityForSalary(100000, 2500)
    expect(comfortable.monthlyIncome).toBeCloseTo(8333.33, 1)
    expect(comfortable.affordableRent).toBeCloseTo(2500, 5)
    expect(comfortable.rentToIncomePct).toBeCloseTo(30, 5)
    expect(comfortable.status).toBe('comfortable')
    expect(comfortable.label).toBe('Comfortable')

    const stretched = affordabilityForSalary(100000, 3000)
    expect(stretched.rentToIncomePct).toBeCloseTo(36, 5)
    expect(stretched.status).toBe('stretched')

    const burdened = affordabilityForSalary(100000, 4000)
    expect(burdened.rentToIncomePct).toBeCloseTo(48, 5)
    expect(burdened.status).toBe('burdened')
    expect(burdened.label).toBe('Burdened')
    expect(affordabilityForSalary(0, 2000).status).toBe('comfortable')
  })
})

describe('Day-in-the-Life scrubber and heatmap weighting', () => {
  it('clamps to 06:00–23:00, wraps, and shifts dark after 19:00', () => {
    expect(SCRUB_START_HOUR).toBe(6)
    expect(SCRUB_END_HOUR).toBe(23)
    expect(clampScrubHour(2)).toBe(6)
    expect(clampScrubHour(30)).toBe(23)
    expect(advanceScrubHour(18)).toBe(19)
    expect(advanceScrubHour(23)).toBe(6)
    expect(themeForHour(18)).toBe('day')
    expect(themeForHour(19)).toBe('night')
    expect(themeForHour(22)).toBe('night')
    expect(themeForHour(6)).toBe('day')
  })

  it('weights morning cafés/transit, midday parks and late-night bars/arterials', () => {
    expect(heatmapWeightForHour('walkability', 'cafe', 8)).toBeGreaterThan(heatmapWeightForHour('walkability', 'park', 8))
    expect(heatmapWeightForHour('walkability', 'park', 13)).toBeGreaterThan(heatmapWeightForHour('walkability', 'cafe', 13))
    expect(heatmapWeightForHour('noise', 'bar', 21)).toBeGreaterThan(heatmapWeightForHour('noise', 'bar', 9))
    expect(heatmapWeightForHour('noise', 'arterial', 21)).toBeGreaterThan(heatmapWeightForHour('noise', 'arterial', 9))
    expect(heatmapWeightForHour('safety', 'incident', 21)).toBeGreaterThan(heatmapWeightForHour('safety', 'incident', 12))
    expect(heatmapWeightForHour('off', 'cafe', 12)).toBe(0)
  })

  it('finds the active Open-Meteo hourly index in local time', () => {
    const times = ['2026-12-20T00:00', '2026-12-20T06:00', '2026-12-20T19:00', '2026-12-20T23:00']
    expect(hourlyIndexForHour(19, times)).toBe(2)
    expect(hourlyIndexForHour(6, times)).toBe(1)
    expect(hourlyIndexForHour(12, [])).toBe(12)
  })
})
