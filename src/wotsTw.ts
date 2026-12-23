import { demoSignature } from './demoSignatures.ts'
import { decodeHex } from './merkle.ts'
import { TIP } from './proofSteps.ts'
import { chainOperation, hashInput, hex, proofRow, sha256, type Chains } from './wots.ts'
import { topInput, twChainDigests, xmssInputs, TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'

export const MESSAGE_DIGITS = 32
const BYTES = 16

export function twPositions(message: Uint8Array) {
  if (message.length !== BYTES) throw new RangeError('Expected a 16-byte WOTS-TW message')
  const digits = Array.from(message).flatMap(byte => [byte >> 4, byte & 15])
  const sum = digits.reduce((total, digit) => total + digit, 0)
  const checksum = MESSAGE_DIGITS * TIP - sum
  // Three big-endian, four-bit digits. The leading zero matters.
  const checks = [checksum >> 8, (checksum >> 4) & 15, checksum & 15]
  return { sum, checksum, checks, positions: [...digits, ...checks] }
}

// Read the last WOTS-TW signature from the fixed, public stateless example.
// This input is the previous layer's root. The walkthrough test compares it
// with the independently reconstructed root and checks every supplied value.
export async function createTwChains() {
  const leaf = 107
  const message = '4e2b528dfb9c2e2dc31cd16567afe0de'
  const signature = demoSignature('stateless').slice(-(TW_CHAINS + XMSS_HEIGHT) * BYTES, -XMSS_HEIGHT * BYTES)
  return readTwChains(4,0,leaf,message,signature)
}

// Use the actual address and signed input of the selected layer. The
// verification path supplies the signature, including its checksum chains.
export async function readTwChains(layer:number, tree:number, leaf:number, message:string, signature:Uint8Array) {
  if (signature.length !== TW_CHAINS * BYTES) throw new RangeError('Expected 35 WOTS-TW values')
  const { checksum, sum, positions } = twPositions(decodeHex(message))
  const input = xmssInputs(layer,tree)
  const digests = await twChainDigests(leaf,input)
  const rows = digests.map((hashes, index) => {
    const start = positions[index]
    const supplied = hex(signature.subarray(index * BYTES, (index + 1) * BYTES))
    if (supplied !== hex(hashes[start].subarray(0, BYTES))) throw new Error('Unexpected WOTS-TW input')
    return proofRow(index, start, hashes.map(hex), supplied)
  })
  const key = await sha256(...input.leaf(leaf, rows.map(row => row.tip)))
  return { scheme:'WOTS-TW' as const, layer, tree, message, leaf, sum, checksum, rows, publicKey:hex(key.slice(0, BYTES)) }
}

export type TwChains = Awaited<ReturnType<typeof createTwChains>>
export type ChainSet = Chains | TwChains

// A top-tree leaf can be explored before a message or signature exists.
// Keep every full digest for step inspection, using only the first 16 bytes
// of each tip in the same T_sl call as the tree builder.
export async function generateTwChains(leaf:number) {
  const full = await twChainDigests(leaf)
  const rows = full.map((hashes,i)=>proofRow(i,0,hashes.map(hex)))
  const key = await sha256(...topInput.leaf(leaf,rows.map(row=>row.tip)))
  return { scheme:'WOTS-TW' as const, layer:4, tree:0, leaf, rows, publicKey:hex(key.slice(0,BYTES)) }
}

export type GeneratedTw = Awaited<ReturnType<typeof generateTwChains>>
export type ChainData = ChainSet | GeneratedTw

// Keep the canvas independent of the two address formats and signatures.
export function tipInputs(chains: ChainData) {
  return chains.scheme === 'WOTS+C' ? hashInput.key(chains, chains.rows)
    : xmssInputs(chains.layer,chains.tree).leaf(chains.leaf, chains.rows.map(row => row.tip))
}

export function inspectOperation(chains: ChainData, index: number, position: number) {
  if (chains.scheme === 'WOTS+C') return chainOperation(chains, index, position)
  const row = chains.rows[index]
  if (!row || !Number.isInteger(position) || position < 0 || position > TIP) {
    throw new RangeError('Expected a chain number and position 0–15')
  }
  const prf = position === 0
  const j = position - 1
  const input = xmssInputs(chains.layer,chains.tree)
  const parts = prf ? input.start(chains.leaf, index) :
    input.step(chains.leaf, index, j, decodeHex(row.hashes[j].slice(0, 32)))
  const prefix = `${chains.layer}, ${chains.tree}, ${chains.leaf}, ${index}`
  const addressName = prf ? `WotsTwPrf(${prefix})` : `WotsTwHash(${prefix}, ${j})`
  return {
    parts, prf, addressName, digest:row.hashes[position], start:row.start, supplied:row.values[0], changed:false,
  }
}

export function signatureOffset(chains: ChainData, index: number) {
  return (chains.scheme === 'WOTS+C' ? 2 : 0) + BYTES * index
}

export function digitAt(chains: ChainData, index: number) {
  if (chains.scheme === 'WOTS+C') return chains.mapped[index]
  if (!('message' in chains)) throw new Error('Key generation has no message digits')
  return index < MESSAGE_DIGITS ? chains.message[index] : chains.checksum.toString(16).padStart(3,'0')[index - MESSAGE_DIGITS]
}
