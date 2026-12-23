import { demoSeed, seedBlock, sha256 } from './wots.ts'
import { TIP, type Timeline } from './proofSteps.ts'

export const XMSS_HEIGHT = 9
export const TW_CHAINS = 35
export const TOP_LEAVES = 2 ** XMSS_HEIGHT
export const topSteps: Timeline = {
  mode:'tree', first:1, maxRounds:TIP, tips:TIP + 1, leaf:TIP + 2, end:TIP + 2 + XMSS_HEIGHT,
}

// Generation, verification and the calculation popups all encode the same
// stateless address. The final three words depend on the operation.
export function statelessInputs(pk: Uint8Array, layer: number, tree: number) {
  const padded = new Uint8Array(64)
  padded.set(pk)
  return (type: number, key: number, a: number, b: number, ...values: Uint8Array[]) => {
    const address = new Uint8Array(22)
    const view = new DataView(address.buffer)
    address[0] = layer
    view.setBigUint64(1, BigInt(tree))
    address[9] = type
    view.setUint32(10, key)
    view.setUint32(14, a)
    view.setUint32(18, b)
    return [padded, address, ...values]
  }
}

const hash16 = async (parts: Uint8Array[]) => (await sha256(...parts)).slice(0,16)
export function statelessHash(pk: Uint8Array, layer: number, tree: number) {
  const parts = statelessInputs(pk, layer, tree)
  return (...args: Parameters<typeof parts>) => hash16(parts(...args))
}

// SHRINCS_KeyGen calls xmss_node at layer 4, tree 0. The four lower
// layers and the message-dependent FORS trees are not inputs to this call.
export function xmssInputs(layer: number, tree: number) {
  const at = statelessInputs(seedBlock.subarray(0,16), layer, tree)
  return {
    start: (key: number, chain: number) => at(5, key, chain, 0, demoSeed),
    step: (key: number, chain: number, position: number, value: Uint8Array) => at(0, key, chain, position, value),
    leaf: (key: number, tips: Uint8Array[]) => at(1, key, 0, 0, ...tips),
    pair: (height: number, index: number, left: Uint8Array, right: Uint8Array) => at(2, 0, height, index, left, right),
  }
}
export const topInput = xmssInputs(4,0)

// The explorer shows the full digest of each operation. Only the first
// 16 bytes ever enter the next hash or the public-key compression.
export async function twChainDigests(key: number, input = topInput) {
  if (!Number.isInteger(key) || key < 0 || key >= TOP_LEAVES) throw new RangeError('Invalid XMSS leaf')
  return Promise.all(Array.from({length:TW_CHAINS}, async (_, chain) => {
    const row = [await sha256(...input.start(key, chain))]
    for (let step = 0; step < TIP; step++) {
      row.push(await sha256(...input.step(key, chain, step, row[step].subarray(0, 16))))
    }
    return row
  }))
}

export async function buildTwKey(key: number) {
  const full = await twChainDigests(key)
  const rows = full.map(row => row.map(digest => digest.slice(0, 16)))
  const tips = rows.map(row => row[TIP])
  return { key, rows, tips, leaf:await hash16(topInput.leaf(key, tips)) }
}
export type TwKey = Awaited<ReturnType<typeof buildTwKey>>
export type XmssLevels = Uint8Array[][]

// Keep the 1,023 tree nodes. Recreate a leaf's 560 chain positions only
// when requested. Batches bound the number of pending Web Crypto calls.
export async function buildTopTree(progress?: (count: number) => void) {
  const levels: XmssLevels = [[]]
  for (let start = 0; start < TOP_LEAVES; start += 8) {
    const keys = await Promise.all(Array.from({length:8}, (_,i) => buildTwKey(start + i)))
    levels[0].push(...keys.map(k => k.leaf))
    progress?.(start + 8)
  }
  for (let height = 1; height <= XMSS_HEIGHT; height++) {
    const row = levels[height - 1]
    levels.push(await Promise.all(Array.from({length:row.length / 2}, (_,i) =>
      hash16(topInput.pair(height, i, row[2*i], row[2*i+1])))))
  }
  return levels
}

export function leafRange(height: number, index: number) {
  const span = 2 ** height
  return height ? `${index * span}–${(index + 1) * span - 1}` : String(index)
}
