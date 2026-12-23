import { describe, expect, it } from 'vitest'
import { buildFitVerdict } from '../src/engine/fitVerdict'
import type { LivabilityResult, Weights } from '../src/engine/livability'

const baseResult = (score: number, quiet: number, walk: number, air: number, dining: number): LivabilityResult => ({
  score,
  components: [
    { label: 'Quiet sleep', score: quiet, weight: 9, citation: '0 highways within 250m' },
    { label: 'Walkability', score: walk, weight: 9, citation: '12 groceries within 600m' },
    { label: 'Clean air', score: air, weight: 9, citation: 'US AQI 32' },
    { label: 'Dining & cafés', score: dining, weight: 3, citation: '18 cafés within 600m' }
  ],
  pros: [{ text: 'Quiet', citation: '0 highways' }],
  cons: [{ text: 'Air', citation: 'AQI 32' }],
  monthlyRent: null,
  monthlyCommuteCost: null,
  trueMonthlyCost: null,
  workdaysPerMonth: 22,
  commuteMinutes: null,
  counts: { cafe: 10, restaurant: 8, grocery: 6, transit: 4, park: 2, gym: 1, hospital: 1, bar: 0 },
  amenityTotal: 32
})

describe('buildFitVerdict', () => {
  const weights: Weights = { quietSleep: 9, walkability: 9, cleanAir: 9, dining: 3 }

  it('returns Strong Fit when prioritized scores are high and rent fits salary', () => {
    const v = buildFitVerdict({ areaName: 'Noe Valley', result: baseResult(84, 88, 82, 85, 60), weights, air: { aqi: 32, pm25: 6 }, noiseCount: 0, monthlyRent: 1600, salary: 95000, budgetInput: '' })
    expect(v?.tone).toBe('emerald')
    expect(v?.badge).toBe('Strong Fit')
  })

  it('returns Weak Fit when prioritized metric lags and rent exceeds budget', () => {
    const v = buildFitVerdict({ areaName: 'SoMa', result: baseResult(48, 35, 78, 42, 90), weights, air: { aqi: 120, pm25: 38 }, noiseCount: 5, monthlyRent: 4200, salary: 85000, budgetInput: '2500' })
    expect(v?.tone).toBe('crimson')
    expect(v?.badge).toBe('Weak Fit')
    expect(v?.reasons.some(r => r.kind === 'con')).toBe(true)
  })

  it('returns Mixed Fit for balanced trade-offs', () => {
    const v = buildFitVerdict({ areaName: 'Mission District', result: baseResult(68, 58, 92, 62, 95), weights, air: { aqi: 68, pm25: 18 }, noiseCount: 1, monthlyRent: 2100, salary: 90000, budgetInput: '' })
    expect(v?.tone).toBe('amber')
    expect(v?.badge).toBe('Mixed Fit')
  })
})
