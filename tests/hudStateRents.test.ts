import { describe, expect, it } from 'vitest'
import { HUD_FMR_CITATION, HUD_FMR_URL, HUD_STATE_RENTS, hudStateRentFor } from '../src/data/hudStateRents'

describe('HUD Fair Market Rent statewide benchmarks', () => {
  it('bundles all 50 states plus DC, without territories', () => {
    expect(HUD_STATE_RENTS).toHaveLength(51)
    expect(new Set(HUD_STATE_RENTS.map(row => row.stateCode)).size).toBe(51)
    for (const territory of ['AS', 'GU', 'MP', 'PR', 'VI']) expect(HUD_STATE_RENTS.some(row => row.stateCode === territory)).toBe(false)
  })
  it('returns real cited FY2027 benchmarks by state name or code', () => {
    expect(HUD_FMR_CITATION).toContain('HUD Office of Policy Development and Research')
    expect(HUD_FMR_URL).toBe('https://www.huduser.gov/portal/datasets/fmr.html')
    const alabama = hudStateRentFor('AL')
    expect(alabama?.stateName).toBe('Alabama')
    expect(alabama?.year).toBe(2027)
    expect(alabama?.studio).toBeGreaterThan(0)
    expect(alabama?.oneBed).toBeGreaterThan(0)
    expect(alabama?.twoBed).toBeGreaterThan(0)
    expect(alabama?.threeBed).toBeGreaterThan(0)
    const california = hudStateRentFor('California')
    expect(california?.studio).toBeGreaterThan(alabama!.studio)
    const dc = hudStateRentFor('DC')
    expect(dc?.stateName).toBe('District of Columbia')
  })
})
