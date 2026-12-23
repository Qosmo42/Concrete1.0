import type { LatLng } from '../services/types'
export type FairSpotInput = { origins: LatLng[]; mode: 'walk' | 'drive' | 'cycle'; maxSpreadSeconds?: number; iterations?: number }
export type FairSpotResult = {
  candidate: LatLng
  maxSeconds: number
  minSeconds: number
  spreadSeconds: number
  timesSeconds: number[]
  /** Emerald halo around the solver's pick; used to look up nearby real venues. */
  radiusM: number
  iterations: number
  evaluated: number
}

const offset = (p: LatLng, dx: number, dy: number) => ({ lat: p.lat + dy / 111320, lng: p.lng + dx / (111320 * Math.cos(p.lat * Math.PI / 180)) })
const distance = (a: LatLng, b: LatLng) => Math.hypot((a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180), (a.lat - b.lat) * 111320)
const centroidOf = (points: LatLng[]) => points.reduce((acc, p) => ({ lat: acc.lat + p.lat / points.length, lng: acc.lng + p.lng / points.length }), { lat: 0, lng: 0 })

export function ringCandidates(center: LatLng, radiusM: number, points = 12): LatLng[] {
  return Array.from({ length: points }, (_, i) => {
    const angle = (i * Math.PI * 2) / points
    return offset(center, Math.cos(angle) * radiusM, Math.sin(angle) * radiusM)
  })
}

/** Coarse-to-fine candidate set: centroid plus two shrinking rings. */
export function generateCandidates(input: FairSpotInput, iterations = 2): LatLng[] {
  const centroid = centroidOf(input.origins)
  const radius = Math.max(120, ...input.origins.map(p => distance(centroid, p))) * 1.15
  const candidates: LatLng[] = [centroid]
  for (let iter = 0; iter < iterations; iter++) candidates.push(...ringCandidates(centroid, radius * (0.45 / 2 ** iter)))
  return candidates
}

/** Refinement ring around the best coarse candidate. */
export function refineCandidates(center: LatLng, radiusM: number, points = 12): LatLng[] {
  return [center, ...ringCandidates(center, radiusM, points)]
}

/**
 * Fairness objective: minimise the worst door-to-door time, with a 25% penalty on the
 * spread so the solver prefers a slightly longer trip over leaving one person behind.
 */
export function fairnessCost(times: number[]): number {
  const max = Math.max(...times), min = Math.min(...times)
  return max + 0.25 * (max - min)
}

export function chooseFairSpot(timesMatrix: number[][], candidates: LatLng[]): FairSpotResult {
  if (!candidates.length || !timesMatrix.length) throw new Error('No candidates or travel times')
  let bestIndex = -1, bestCost = Infinity, bestMax = Infinity, bestSpread = Infinity
  const originCount = timesMatrix[0]?.length ?? 0
  timesMatrix.forEach((times, index) => {
    if (index >= candidates.length || times.length !== originCount || times.some(t => !Number.isFinite(t))) return
    const max = Math.max(...times), min = Math.min(...times), spread = max - min, cost = fairnessCost(times)
    if (cost < bestCost || (cost === bestCost && (max < bestMax || (max === bestMax && spread < bestSpread)))) {
      bestIndex = index; bestCost = cost; bestMax = max; bestSpread = spread
    }
  })
  if (bestIndex < 0) throw new Error('No reachable fair candidate')
  const times = timesMatrix[bestIndex]
  return { candidate: candidates[bestIndex], maxSeconds: bestMax, minSeconds: Math.min(...times), spreadSeconds: bestSpread, timesSeconds: times, radiusM: 0, iterations: 0, evaluated: timesMatrix.length }
}

/**
 * Two-stage minimax solver. Every candidate is scored with real OSRM travel-time
 * matrices, then a finer ring converges around the best coarse point.
 */
export async function solveFairSpot(input: FairSpotInput, matrixFetcher: (mode: FairSpotInput['mode'], origins: LatLng[], destinations: LatLng[]) => Promise<number[][]>): Promise<FairSpotResult> {
  if (input.origins.length < 2 || input.origins.length > 5) throw new Error('Fair Spot needs 2–5 starting locations')
  const centroid = centroidOf(input.origins)
  const extent = Math.max(...input.origins.map(p => distance(centroid, p)))
  const coarse = generateCandidates(input, 2)
  const coarseRows = await matrixFetcher(input.mode, input.origins, coarse)
  const candidateRows = (rows: number[][]) => (rows[0] ?? []).map((_, c) => rows.map(originRow => originRow[c]))
  const first = chooseFairSpot(candidateRows(coarseRows), coarse)
  // Re-centre the fine search on the best coarse point.
  const fine = refineCandidates(first.candidate, Math.max(120, extent * 0.14), 12)
  let final = first
  let evaluated = coarse.length
  try {
    const fineRows = await matrixFetcher(input.mode, input.origins, fine)
    final = chooseFairSpot(candidateRows(fineRows), fine)
    evaluated += fine.length
  } catch {
    // A failed refinement must not discard the valid coarse result.
    final = first
  }
  const reach = Math.max(...input.origins.map(p => distance(final.candidate, p)))
  final.radiusM = Math.round(Math.max(320, Math.min(900, reach * 0.20)))
  final.iterations = 2
  final.evaluated = evaluated
  return final
}
