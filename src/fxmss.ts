import { decodeHex, HEIGHT, LEAVES, type Example } from './merkle.ts'
import { bindChains, createChainKey, type SignedChains, fxmssParent, replaceChainInput, type Chains } from './wots.ts'

export type Shape = 'balanced' | 'unbalanced'
export type FxNode = {
  depth: number
  index: number
  digest: string
  slot?: number
}
type Levels = FxNode[][]
export const WOTS_BYTES = 514
export const NODE_BYTES = 16
export const siblingCount=(n:number)=>n+(n===1?' sibling':' siblings')
const spineDepth = LEAVES - 1

// Display numbers follow the order of use. Hash addresses instead identify
// a node by its depth and index, which is especially important on the spine.
export function keySlot(shape:Shape, depth:number, index:number) {
  for (let slot=0;slot<LEAVES;slot++) {
    const pos=keyPosition(shape,slot)
    if (pos.depth===depth && pos.index===index) return slot
  }
}

// In the two eight-key examples each slot is one use of a different WOTS+C key.
// The last UXMSS leaf is the left sibling of the penultimate one.
export function keyPosition(shape: Shape, slot: number) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= LEAVES) throw new RangeError('Invalid key slot')
  if (shape === 'balanced') return { depth: HEIGHT, index: slot }
  if (slot === spineDepth) return { depth: spineDepth, index: 0 }
  return { depth: slot + 1, index: 1 }
}

// Rebuild a root using only the public leaf, its coordinates and the supplied
// siblings in bottom-up order. The verifier does not need the signer's shape.
export async function rootSteps(leaf: FxNode, siblings: readonly string[]) {
  let { depth, index, digest } = leaf
  if (siblings.length !== depth || ![digest, ...siblings].every(d => /^[a-f0-9]{32}$/.test(d))) {
    throw new TypeError('Expected a 16-byte node and one sibling per level')
  }
  const hashes = [digest]
  for (const sibling of siblings) {
    const [left, right] = index % 2 ? [sibling, digest] : [digest, sibling]
    index = Math.floor(index / 2)
    depth--
    digest = await fxmssParent(left, right, depth, index)
    hashes.push(digest)
  }
  return hashes
}

export async function rebuildFxmss(leaf: FxNode, siblings: readonly string[]) {
  return (await rootSteps(leaf, siblings)).at(-1)!
}

async function unbalancedTree() {
  const rows: Levels = Array.from({ length: spineDepth + 1 }, () => [])
  const keys = await Promise.all(Array.from({length:LEAVES},async (_, slot) => {
    const pos = keyPosition('unbalanced', slot)
    const key = await createChainKey(slot, pos)
    rows[pos.depth][pos.index] = { ...pos, slot, digest: key.publicKey }
    return key
  }))
  for (let depth = spineDepth - 1; depth >= 0; depth--) {
    const [left, right] = rows[depth + 1]
    const digest = await fxmssParent(left.digest, right.digest, depth, 0)
    rows[depth][0] = { index: 0, depth, digest }
  }
  const signed = await Promise.all(keys.map(key=>bindChains(key,rows[0][0].digest)))
  return treeWithProofs('unbalanced', rows, signed)
}

async function treeWithProofs(shape: Shape, rows: Levels, keys: SignedChains[]) {
  const root = rows[0][0]
  const proofs = await Promise.all(Array.from({ length: LEAVES }, async (_, slot) => {
    const { depth, index } = keyPosition(shape, slot)
    const leaf = rows[depth][index]
    const path = [leaf]
    const siblings: FxNode[] = []
    let node = leaf
    while (node.depth > 0) {
      siblings.push(rows[node.depth][node.index ^ 1])
      node = rows[node.depth - 1][node.index >> 1]
      path.push(node)
    }
    const chains = keys[slot]
    if (chains.publicKey !== leaf.digest || chains.leafHeight !== 255 - depth || chains.keyIndex !== index) {
      throw new Error('WOTS+C public key does not match this leaf')
    }
    const hashes = await rootSteps(leaf, siblings.map(s => s.digest))
    const rebuilt = hashes.at(-1)!
    if (rebuilt !== root.digest) throw new Error('Inconsistent example proof')
    const bytes = WOTS_BYTES + siblings.length * NODE_BYTES
    return { slot, leaf, path, siblings, rebuilt, bytes, chains, hashes }
  }))
  return { shape, root, rows, proofs }
}

export type FxTree = Awaited<ReturnType<typeof treeWithProofs>>
export type FxProof = FxTree['proofs'][number]

export async function createBalancedTree(balanced: Example, chains: SignedChains[]) {
  if (balanced.bytes !== NODE_BYTES) throw new TypeError('Expected a tree of WOTS+C public keys')
  const rows = balanced.tree.toReversed().map((row, depth) =>
    row.map(({ index, digest }) => ({ depth, index, digest, slot: depth === HEIGHT ? index : undefined })))
  return treeWithProofs('balanced', rows, chains)
}

export async function createFxmssExamples(balanced: Example, chains: SignedChains[]) {
  const [even, uneven] = await Promise.all([
    createBalancedTree(balanced, chains),
    unbalancedTree(),
  ])
  return { balanced: even, unbalanced: uneven }
}

export type ProofEdit = { kind: 'chain' | 'sibling', index: number }

// Change one public input, keeping the original comparison root fixed.
export async function changedProof(proof: FxProof, edit: ProofEdit) {
  const { index, kind } = edit
  const siblings = proof.siblings.map(s => s.digest)
  const original = kind === 'chain' ? proof.chains.rows[index]?.values[0] : siblings[index]
  if (!original) throw new RangeError('No such proof input')
  const input = decodeHex(original)
  input[0] ^= 1
  let chains:Chains = proof.chains
  if (kind === 'chain') chains = await replaceChainInput(chains, index, input)
  else siblings[index] = input[0].toString(16).padStart(2, '0') + original.slice(2)
  const hashes = await rootSteps({ ...proof.leaf, digest: chains.publicKey }, siblings)
  return { chains, siblings, hashes, edit, originalByte: parseInt(original.slice(0, 2), 16), changedByte: input[0] }
}

// Both views compare the same number of messages in two independent examples.
// Inspection and changing shape never consume or restore a key.
export const initialFxState = { used: 0, selected: 0, inspecting: false }
export type FxState = typeof initialFxState
type Action = { type: 'use' | 'reset' | 'return' } | { type: 'inspect', slot: number }

export function advanceFx(state: FxState, action: Action): FxState {
  switch (action.type) {
    case 'reset': return initialFxState
    case 'inspect':
      if (!Number.isInteger(action.slot) || action.slot < 0 || action.slot >= LEAVES) return state
      return { ...state, selected: action.slot, inspecting: true }
    case 'return': return { ...state, inspecting: false, selected: Math.max(0, state.used - 1) }
    case 'use':
      if (state.used >= LEAVES) return state
      return { used: state.used + 1, selected: state.used, inspecting: false }
  }
}
