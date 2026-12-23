import { describe, expect, it, vi } from 'vitest'
import { chooseFairSpot, generateCandidates, solveFairSpot } from '../src/engine/fairSpot'
const origins = [{ lat: 1, lng: 1 }, { lat: 1.02, lng: 1.03 }]

describe('Fair Spot minimax solver', () => {
  it('generates a bounded coarse candidate grid', () => {
    expect(generateCandidates({ origins, mode: 'drive' }, 2)).toHaveLength(25)
  })
  it('chooses the candidate with the lowest worst-case + spread fairness cost', () => {
    const candidates = [{ lat: 1, lng: 1 }, { lat: 1.1, lng: 1 }]
    const chosen = chooseFairSpot([[18, 22], [12, 9]], candidates)
    expect(chosen.candidate).toBe(candidates[1])
    expect(chosen.maxSeconds).toBe(12)
    expect(chosen.spreadSeconds).toBe(3)
    expect(chosen.minSeconds).toBe(9)
  })
  it('runs coarse-to-fine refinement with transposed OSRM matrices', async () => {
    // OSRM rows are origins, columns are destinations. The mock encodes the destination x-coordinate
    // so the transposition is verified and the solver must converge on it.
    const matrixFetcher = vi.fn(async (_mode: 'walk' | 'drive' | 'cycle', from: { lng: number }[], destinations: { lng: number }[]) =>
      from.map(() => destinations.map(destination => 600 + Math.abs(destination.lng - 1.015) * 90000))
    )
    const result = await solveFairSpot({ origins, mode: 'drive' }, matrixFetcher)
    expect(matrixFetcher).toHaveBeenCalledTimes(2)
    expect(matrixFetcher.mock.calls[0][2]).toHaveLength(25)
    expect(matrixFetcher.mock.calls[1][2]).toHaveLength(13)
    expect(result.candidate.lng).toBeGreaterThan(1.005)
    expect(result.candidate.lng).toBeLessThan(1.025)
    expect(result.iterations).toBe(2)
    expect(result.evaluated).toBe(38)
    expect(result.maxSeconds).toBeGreaterThanOrEqual(result.minSeconds)
    expect(result.radiusM).toBeGreaterThanOrEqual(280)
  })
})
