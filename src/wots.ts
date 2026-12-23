import { createExample, decodeHex, HEIGHT, LEAVES } from './merkle.ts'

import { demoSeed, exampleMessage, seedBlock } from './demoMessage.ts'
import { hex, sha256 } from './hashBytes.ts'
export { demoSeed, seedBlock, hex, sha256 }

const END = 15
const CHAIN = 16
const PUBLIC_KEY = 17
const CHAIN_PRF = 21
const GRIND = 22
const TREE = 18
const rootHeight = 255

function address(type: number, index: number, height: number, chain = 0, position = 0) {
  const bytes = new Uint8Array(22)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, height)
  view.setBigUint64(1, BigInt(index))
  view.setUint8(9, type)
  view.setUint32(14, chain)
  view.setUint32(18, position)
  return bytes
}

type AddressField = 'Height' | 'Index' | 'Type' | 'Shape' | 'Depth' | 'Chain' | 'Step' | 'Padding' | 'Layer' | 'Tree' | 'Key'

// Read the exact address passed to SHA-256. Offsets are zero-based and
// each endpoint is exclusive. PRF padding occupies two separate ranges.
export function addressSegments(bytes: Uint8Array) {
  const fields: [AddressField, number][] = bytes[9] < 16
    ? [['Layer', 1], ['Tree', 9], ['Type', 10]]
    : [['Height', 1], ['Index', 9], ['Type', 10]]
  switch (bytes[9]) {
    case 5: // WotsTwPrf
      fields.push(['Key', 14], ['Chain', 18], ['Padding', 22])
      break
    case 0: // WotsTwHash
      fields.push(['Key', 14], ['Chain', 18], ['Step', 22])
      break
    case 6: // ForsPrf
      fields.push(['Key', 14], ['Padding', 18], ['Index', 22])
      break
    case 3: // ForsTree
      fields.push(['Key', 14], ['Height', 18], ['Index', 22])
      break
    case 4: // ForsRoots
    case 1: // WotsTwPk
      fields.push(['Key', 14], ['Padding', 22])
      break
    case 2: // XmssTree
      fields.push(['Padding', 14], ['Height', 18], ['Index', 22])
      break
    case CHAIN_PRF:
      fields.push(['Shape', 11], ['Depth', 12], ['Padding', 14], ['Chain', 18], ['Padding', 22])
      break
    case CHAIN:
      fields.push(['Padding', 14], ['Chain', 18], ['Step', 22])
      break
    case PUBLIC_KEY:
    case TREE:
      fields.push(['Padding', 22])
      break
    case GRIND:
      // Inspect either the serialized address or just the prefix used by H_grind.
      if (bytes.length===22) fields.push(['Padding',22])
      break
    default: throw new RangeError('Unknown address type')
  }
  if (fields.at(-1)![1] !== bytes.length) throw new RangeError('Unexpected address length')
  return fields.map(([field, end], i) => {
    const start = i ? fields[i-1][1] : 0
    const part = bytes.subarray(start, end)
    // Keep all eight bytes of the index, even beyond Number.MAX_SAFE_INTEGER.
    const value = part.reduce((n, byte) => (n << 8n) + BigInt(byte), 0n)
    return { field, start, end, value: value.toString(), hex: hex(part) }
  })
}

// A key is built before a message is bound to its tree root. The public
// key depends on all 32 tips, independent of which positions are revealed.
export async function createChainKey(leaf:number, unbalanced?:{ depth:number, index:number }) {
  const keyIndex = unbalanced?.index ?? leaf
  const leafHeight = rootHeight - (unbalanced?.depth ?? HEIGHT)
  // WotsCPrf binds the depth of the whole tree, even for a shallow leaf.
  const treeShape = unbalanced ? 0 : 1
  const treeDepth = unbalanced ? LEAVES - 1 : HEIGHT
  const location = { keyIndex, leafHeight, treeShape, treeDepth }
  const rows = await Promise.all(Array.from({length:32}, async (_, index) => {
    const first = await sha256(...hashInput.prf(location, index))
    const tail = await chainHashes(location, index, 0, first.slice(0, 16))
    return proofRow(index, 0, [hex(first), ...tail])
  }))
  const publicKey = await compress(location, rows)
  return { scheme:'WOTS+C' as const, ...location, rows, leaf, publicKey }
}

// Once sf_root is known, the digest and the first valid counter are the
// same in the chain explorer, FXMSS, address inspector and signing lesson.
export async function bindChains(key:Awaited<ReturnType<typeof createChainKey>>, root:string) {
  const inputs = await exampleMessage(root,key)
  const location = {...key,digest:inputs.digest}
  const trials:Awaited<ReturnType<typeof chainPositions>>[]=[]
  for (let counter=0;counter<65536;counter++) {
    const trial=await chainPositions(location,counter)
    trials.push(trial)
    const {mapped,positions,sum}=trial
    if (sum!==240) continue
    const rows=key.rows.map((row,i)=>proofRow(i,positions[i],row.hashes))
    return {...location,rows,counter,mapped,sum,inputs,trials}
  }
  throw new Error('WOTS+C grind exhausted')
}

type KeyLocation = { keyIndex:number, leafHeight:number, treeShape:number, treeDepth:number }
type MessageLocation = KeyLocation & { digest:string }

// The inspector reads these same byte sequences in hashing order. Only
// H_grind uses the first 10 bytes of its address instead of all 22.
export const hashInput = {
  prf({ keyIndex, leafHeight, treeShape, treeDepth }: KeyLocation, index: number) {
    const adrs = address(CHAIN_PRF, keyIndex, leafHeight, index)
    adrs[10] = treeShape
    adrs[11] = treeDepth
    return [seedBlock, adrs, demoSeed]
  },
  grind({ keyIndex, leafHeight, digest }: MessageLocation, counter: number) {
    if (!Number.isInteger(counter) || counter < 0 || counter > 65535) throw new RangeError('Expected a two-byte counter')
    return [seedBlock, address(GRIND, keyIndex, leafHeight).slice(0, 10), decodeHex(digest),
      new Uint8Array(8), Uint8Array.of(counter >> 8, counter & 255)]
  },
  step({ keyIndex, leafHeight }: KeyLocation, index: number, j: number, value: Uint8Array) {
    return [seedBlock, address(CHAIN, keyIndex, leafHeight, index, j), value]
  },
  key({ keyIndex, leafHeight }: KeyLocation, rows: { tip: Uint8Array }[]) {
    return [seedBlock, address(PUBLIC_KEY, keyIndex, leafHeight), ...rows.map(row => row.tip)]
  },
  parent(left: string, right: string, depth: number, index: number) {
    return [seedBlock, address(TREE, index, rootHeight - depth), decodeHex(left), decodeHex(right)]
  },
}

async function hash16(parts: Uint8Array[]) {
  return (await sha256(...parts)).slice(0, 16)
}

export async function chainPositions(location: MessageLocation, counter: number) {
  const mapped = await hash16(hashInput.grind(location, counter))
  const positions = Array.from(mapped).flatMap(byte => [byte >> 4, byte & 15])
  return { mapped: hex(mapped), positions, sum: positions.reduce((s, n) => s + n, 0) }
}

// Retain each full SHA-256 result for the truncation animation. Only
// the leading sixteen bytes become the next input.
async function chainHashes(location: KeyLocation, index: number, start: number, input: Uint8Array) {
  const hashes: string[] = []
  for (let j = start; j < END; j++) {
    const result = await sha256(...hashInput.step(location, index, j, input))
    hashes.push(hex(result))
    input = result.slice(0, 16)
  }
  return hashes
}

// hashes[p] records how position p was made. The verifier's values[0]
// is the supplied value, which may differ in the bit-flip experiment.
export function proofRow(index: number, start: number, hashes: string[], supplied = hashes[start].slice(0, 32)) {
  const values = [supplied, ...hashes.slice(start + 1).map(hash => hash.slice(0, 32))]
  return { start, index, hashes, values, tip: decodeHex(values.at(-1)!) }
}

async function compress(location: KeyLocation, rows: { tip: Uint8Array }[]) {
  return hex(await hash16(hashInput.key(location, rows)))
}

export type SignedChains = Awaited<ReturnType<typeof bindChains>>
export type Chains = Omit<SignedChains,'inputs'|'trials'>

export async function replaceChainInput(chains: Chains, index: number, input: Uint8Array): Promise<Chains> {
  const row = chains.rows[index]
  if (!row || input.length !== 16) throw new RangeError('Expected one 16-byte chain value')
  const tail = await chainHashes(chains, index, row.start, input)
  const changed = proofRow(index, row.start, [...row.hashes.slice(0, row.start + 1), ...tail], hex(input))
  const rows = chains.rows.with(index, changed)
  return { ...chains, rows, publicKey: await compress(chains, rows) }
}

export function chainOperation(chains: Chains, index: number, position: number) {
  const row = chains.rows[index]
  if (!row || !Number.isInteger(position) || position < 0 || position > END) {
    throw new RangeError('Expected a chain number and position 0–15')
  }
  const { hashes, start, values } = row
  const j = position - 1
  const prf = position === 0
  const parts = prf ? hashInput.prf(chains, index)
    : hashInput.step(chains, index, j, decodeHex(j < start ? hashes[j].slice(0, 32) : values[j - start]))
  const addressName = prf
    ? `WotsCPrf(${chains.leafHeight}, ${chains.keyIndex}, ${chains.treeShape}, ${chains.treeDepth}, ${index})`
    : `WotsCHash(${chains.leafHeight}, ${chains.keyIndex}, ${index}, ${j})`
  return {
    prf, parts, addressName, digest: hashes[position], start, supplied: values[0],
    changed: hashes[start].slice(0, 32) !== values[0],
  }
}

export async function fxmssParent(left: string, right: string, depth: number, index: number) {
  return hex(await hash16(hashInput.parent(left, right, depth, index)))
}

export async function createStatefulExample() {
  const keys = await Promise.all(Array.from({ length: LEAVES }, (_, i) => createChainKey(i)))
  const example = await createExample({
    bytes: 16,
    leaf: async index => keys[index].publicKey,
    combine: (left, right, { level, index }) => fxmssParent(left, right, HEIGHT - level, index),
  })
  const chains = await Promise.all(keys.map(key=>bindChains(key,example.root.digest)))
  return { chains, example }
}

export async function createChains(leaf=5) {
  return (await createStatefulExample()).chains[leaf]
}
