import { demoSeed, hex, sha256 } from './wots.ts'
import { statelessInputs } from './xmss.ts'

export const FORS_HEIGHT = 13
export const FORS_COUNT = 10
export const FORS_LEAVES = 2 ** FORS_HEIGHT
export const FORS_BITS = FORS_COUNT * FORS_HEIGHT
export const FORS_DIGEST_BYTES = Math.ceil(FORS_BITS/8)
export const FORS_NODE_BYTES = 16
export const FORS_TREE_BYTES = (FORS_HEIGHT + 1)*FORS_NODE_BYTES
export const FORS_BYTES = FORS_COUNT*FORS_TREE_BYTES
export const FORS_START = 17 // one-byte tag and the stateless randomizer
export const treeNumbers = Array.from({length:FORS_COUNT},(_,i)=>i)
export const forkHeights = Array.from({length:FORS_HEIGHT},(_,i)=>i+1)

export type ForestAddress = {pk:Uint8Array, tree:number, key:number}
type Word = Uint8Array

// The last six bits of the seventeenth byte never select a FORS leaf.
export function forsDigits(digest:Word) {
  if (digest.length !== FORS_DIGEST_BYTES) throw new RangeError('Expected 17 FORS digest bytes')
  const bits = Array.from(digest,b=>b.toString(2).padStart(8,'0')).join('')
  return treeNumbers.map(i=>bits.slice(i*FORS_HEIGHT,(i+1)*FORS_HEIGHT))
}

export function flipChoice(digest:Word, bit:number) {
  if (!Number.isInteger(bit) || bit<0 || bit>=FORS_BITS) throw new RangeError('Invalid FORS bit')
  const next = Uint8Array.from(digest)
  next[bit >> 3] ^= 128 >> (bit & 7)
  return next
}

// Number the nodes across all ten trees at each height. At height
// thirteen, the ten roots have indices 0 through 9.
export function forestIndex(tree:number, position:number, height:number) {
  if (!Number.isInteger(tree) || tree<0 || tree>=FORS_COUNT ||
      !Number.isInteger(position) || position<0 || position>=FORS_LEAVES ||
      !Number.isInteger(height) || height<0 || height>FORS_HEIGHT) {
    throw new RangeError('Invalid FORS coordinates')
  }
  return (tree*FORS_LEAVES+position) >> height
}

export function forsInputs({pk,tree,key}:ForestAddress) {
  const at = statelessInputs(pk,0,tree)
  return {
    preimage:(index:number)=>at(6,key,0,index,demoSeed),
    leaf:(index:number, value:Word)=>at(3,key,0,index,value),
    pair:(height:number,index:number,left:Word,right:Word)=>at(3,key,height,index,left,right),
    compress:(roots:Word[])=>at(4,key,0,0,...roots),
  }
}
const hash16 = async(parts:Word[]) => (await sha256(...parts)).slice(0,FORS_NODE_BYTES)

export type ForsTree = {
  number:number, bits:string, position:number, preimage:Word, siblings:Word[], path:Word[], root:Word
}

export function forsPair(branch:ForsTree, height:number, address:ForestAddress) {
  if (height<1 || height>FORS_HEIGHT || !Number.isInteger(height)) throw new RangeError('Invalid FORS height')
  const index = forestIndex(branch.number,branch.position,height-1)
  const current = branch.path[height-1], sibling = branch.siblings[height-1]
  const siblingFirst = (index & 1) === 1
  const left = siblingFirst ? sibling : current, right = siblingFirst ? current : sibling
  const parts = forsInputs(address).pair(height,index>>1,left,right)
  return {height,index:index>>1,siblingFirst,parts,left,right}
}

// Verification only uses values in the signature. It does not derive
// any secrets or need the unrevealed leaves.
async function recoverTree(number:number,bits:string,signature:Word,address:ForestAddress) {
  const position = parseInt(bits,2)
  const start = number*FORS_TREE_BYTES
  const value = (i:number)=>signature.slice(start+16*i,start+16*(i+1))
  const preimage = value(0), siblings = forkHeights.map(value)
  const index = forestIndex(number,position,0)
  const leaf = await hash16(forsInputs(address).leaf(index,preimage))
  const branch:ForsTree = {number,bits,position,preimage,siblings,path:[leaf],root:leaf}
  for (const h of forkHeights) {
    branch.root = await hash16(forsPair(branch,h,address).parts)
    branch.path.push(branch.root)
  }
  return branch
}

export async function recoverForest(digest:Word,signature:Word,address:ForestAddress) {
  if (signature.length !== FORS_BYTES) throw new RangeError('Expected 2,240 FORS signature bytes')
  const digits = forsDigits(digest)
  const trees = await Promise.all(digits.map((bits,i)=>recoverTree(i,bits,signature,address)))
  const parts = forsInputs(address).compress(trees.map(t=>t.root))
  const publicKey = await hash16(parts)
  return {address,digest,signature,trees,parts,publicKey}
}
export type Forest = Awaited<ReturnType<typeof recoverForest>>

// A separate signer-side inspection for this public fixture. Build only
// the requested subtree, in bounded batches. Stop work when it is closed.
export async function buildForsNode(address:ForestAddress, height:number, index:number, signal?:AbortSignal) {
  if (!Number.isInteger(height) || height<0 || height>=FORS_HEIGHT ||
      !Number.isInteger(index) || index<0 || index>=FORS_COUNT*(FORS_LEAVES>>height)) {
    throw new RangeError('Invalid FORS subtree')
  }
  const at = forsInputs(address)
  const begin = index<<height
  const size = 1<<height
  let row:Word[] = []
  let inputs:Word[] = []
  for (let start=0;start<size;start+=64) {
    signal?.throwIfAborted()
    const leaves = await Promise.all(Array.from({length:Math.min(64,size-start)},async(_,offset)=>{
      const i = begin+start+offset
      const parts = at.leaf(i,await hash16(at.preimage(i)))
      if (height===0) inputs=parts
      return hash16(parts)
    }))
    row.push(...leaves)
  }
  for (let h=1;h<=height;h++) {
    const next:Word[] = []
    for (let start=0;start<row.length/2;start+=64) {
      signal?.throwIfAborted()
      const batch = await Promise.all(Array.from({length:Math.min(64,row.length/2-start)},(_,i)=>{
        const j = start+i
        const parts = at.pair(h,(begin>>h)+j,row[2*j],row[2*j+1])
        if (h===height) inputs=parts
        return hash16(parts)
      }))
      next.push(...batch)
    }
    row=next
  }
  signal?.throwIfAborted()
  return {inputs, digest:hex(row[0])}
}
