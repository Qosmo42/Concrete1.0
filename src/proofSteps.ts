import type { Chains } from './wots.ts'

export const GRIND = 1
export const POSITIONS = 2
export const SUM = 3
export const TIP = 15
export const ROUND_MS = 1220

// Pick a row that advances in every round until the reader chooses one.
export function longestChain(chains: Pick<Chains, 'rows'>) {
  return chains.rows.reduce((first, row) => row.start < first.start ? row : first).index
}

// Frames 0–3 read and check the supplied inputs. Each subsequent round
// advances every unfinished chain once. Some keys have no start at 0.
export type Timeline = {
  mode: 'proof' | 'key' | 'tree' | 'sign'
  origin?: number
  first: number, maxRounds: number, tips: number, leaf: number, end: number
}

export function timeline(chains: Pick<Chains, 'rows'>, depth = 0, fromLeaf = false): Timeline {
  const maxRounds = TIP - Math.min(...chains.rows.map(row => row.start))
  const tips = SUM + maxRounds + 1
  const leaf = tips + 1
  const end = depth ? leaf + depth + 1 : leaf
  return { mode:'proof', first: SUM, maxRounds, tips, leaf, end, origin:depth && fromLeaf ? leaf : 0 }
}

// The short view starts at the recovered WOTS+C leaf and visits one
// supplied sibling at a time. It uses the same frame IDs as the full proof.
export function pathMilestones({leaf, end}: Timeline) {
  if (end <= leaf + 1) throw new RangeError('Expected a Merkle path')
  const stops = Array.from({length:end-leaf+1}, (_,i) => leaf+i)
  return {
    stops,
    locations:stops.map((_,i) => i * 100 / (end-leaf)),
    names:stops.map((f,i) => f === leaf ? 'Leaf' : f === end ? 'Check' : 'S' + i),
  }
}

// With the signer, frame zero is the PRF output. No message mapping,
// signature inputs or authentication path are involved in this view.
export const keyTimeline: Timeline = {
  mode:'key', first: 0, maxRounds: TIP, tips: TIP + 1, leaf: TIP + 2, end: TIP + 2,
}

// A signer stops at each message digit. A verifier begins there.
export function signingTimeline(chains:Pick<Chains,'rows'>):Timeline {
  const maxRounds=Math.max(...chains.rows.map(row=>row.start))
  const end=maxRounds+1
  return {mode:'sign',first:0,maxRounds,tips:end,leaf:end,end}
}

export function progressAt(frame: number, { first, maxRounds, leaf, end, mode }: Timeline) {
  const rounds = Math.max(0, Math.min(frame - first, maxRounds))
  const comparing = mode === 'proof' && end > leaf && frame === end
  const level = frame - leaf - Number(comparing)
  return { rounds, level, comparing }
}

export function roundAt(chains: Pick<Chains, 'rows'>, chain: number, position: number) {
  return SUM + Math.max(0, position - chains.rows[chain].start)
}

// Index parity determines the byte order. An ancestor's index is local
// to its height and can differ from the displayed one-time key number.
export function pairAt(chains: Chains, hashes: string[], siblings: string[], level: number) {
  const i = level - 1
  const index = chains.keyIndex >> i
  const siblingFirst = index % 2 === 1
  const node = hashes[i]
  const sibling = siblings[i]
  return {
    index, siblingFirst, parentIndex: index >> 1, depth: 255 - chains.leafHeight - level,
    left: siblingFirst ? sibling : node, right: siblingFirst ? node : sibling, result: hashes[level],
  }
}
