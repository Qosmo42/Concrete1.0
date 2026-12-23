import { demoSignature, editedMessage, sampleMessage, type SigningPath } from './demoSignatures.ts'
import { readFormat, LAYER_BYTES } from './signatureFormat.ts'
import { routeDigits, splitDigest } from './digest.ts'
import { FORS_BYTES, FORS_START, flipChoice, recoverForest, type Forest } from './fors.ts'
import { type FxTree, type Shape, keySlot, rootSteps, WOTS_BYTES, NODE_BYTES } from './fxmss.ts'
import { publicKeyFields } from './generationPlan.ts'
import { decodeHex, HEIGHT, LEAVES } from './merkle.ts'
import { chainPositions, hashInput, hex, sha256, proofRow } from './wots.ts'
import { statefulSample } from './signing.ts'
import { twPositions } from './wotsTw.ts'
import { statelessInputs, statelessHash, TW_CHAINS } from './xmss.ts'

export type Edit = 'none' | 'message' | 'signature'
// All leaves in these two eight-key examples use one encoded index byte.
export const WOTS_START=1+NODE_BYTES+1
export const AUTH_START=WOTS_START+WOTS_BYTES
export const HYPERTREE_START=FORS_START+FORS_BYTES
const words = (bytes: Uint8Array) =>
  Array.from({length:bytes.length/16}, (_,i) => bytes.slice(i*16, i*16+16))

// Only the revealed value and its successors are available to a verifier.
// Earlier positions stay empty and cannot be selected in the chain view.
async function recoverRow(index:number,start:number,input:Uint8Array,
  parts:(step:number,value:Uint8Array)=>Uint8Array[]) {
  const hashes:string[] = Array(start).fill('')
  hashes.push(hex(input))
  let value=input
  for (let j=start;j<15;j++) {
    const digest=await sha256(...parts(j,value))
    hashes.push(hex(digest))
    value=digest.slice(0,16)
  }
  return proofRow(index,start,hashes)
}

// Verification reads the transmitted values, never the signer's chain starts or cached tips.
async function readStateful(sig: Uint8Array, digest: string, shape:Shape, slot:number) {
  const leafHeight = sig[0], keyIndex = sig[17]
  const location = { keyIndex, leafHeight, digest, treeShape:shape==='balanced'?1:0, treeDepth:shape==='balanced'?HEIGHT:LEAVES-1 }
  const counter = sig[18] * 256 + sig[19]
  const { positions, sum, mapped } = await chainPositions(location, counter)
  const values = words(sig.slice(WOTS_START+2,AUTH_START))
  const siblings = words(sig.slice(AUTH_START)).map(hex)
  const proof = { kind:'stateful' as const, slot, positions, sum, mapped, counter, values:values.map(hex), siblings }
  if (sum!==240) return { ...proof, leaf:null, root:null,chains:null,hashes:null }
  const rows=await Promise.all(values.map((value,i)=>
    recoverRow(i,positions[i],value,(j,v)=>hashInput.step(location,i,j,v))))
  const leaf=hex((await sha256(...hashInput.key(location,rows))).slice(0,16))
  const hashes=await rootSteps({digest:leaf,depth:255-leafHeight,index:keyIndex},siblings)
  const chains={scheme:'WOTS+C' as const,...location,leaf:slot,publicKey:leaf,rows,counter,sum,mapped}
  return { ...proof, leaf, root:hashes.at(-1)!, chains, hashes }
}

async function climb(node: Uint8Array, index: number, siblings: Uint8Array[],
  hash: ReturnType<typeof statelessHash>, path: Uint8Array[]) {
  for (const [i,other] of siblings.entries()) {
    const pair = index % 2 === 0 ? [node,other] : [other,node]
    index = Math.floor(index/2)
    node = await hash(2,0,i+1,index,...pair)
    path.push(node)
  }
  return node
}

async function readStateless(sig: Uint8Array, pk: Uint8Array, digest: Uint8Array) {
  const {prefix,tree,leaf}=splitDigest(digest)
  const forest = await recoverForest(prefix,sig.slice(FORS_START,FORS_START+FORS_BYTES),
    {pk,tree:tree.value,key:leaf.value})
  return finishStateless(sig,forest)
}

// A single edit to the FORS choices leaves the XMSS address, the message
// and the entire signature fixed. Rebuild the same proof for comparison.
export async function changeForsBit(sig:Uint8Array, original:Forest, bit:number) {
  const changed = await recoverForest(flipChoice(original.digest,bit),original.signature,original.address)
  return finishStateless(sig,changed)
}

async function finishStateless(sig:Uint8Array,forest:Forest) {
  const {pk} = forest.address
  const positions = forest.trees.map(t=>t.position)
  const roots = forest.trees.map(t=>hex(t.root))
  let node:Uint8Array = forest.publicKey
  const leaf = hex(node)
  const layers = []
  for (const {layer,tree,key} of routeDigits(forest.address.tree,forest.address.key)) {
    const hash = statelessHash(pk,layer,tree)
    const start = HYPERTREE_START + LAYER_BYTES * layer
    const values = words(sig.slice(start,start+LAYER_BYTES))
    const {sum,checksum,positions:digits}=twPositions(node)
    const inputs=statelessInputs(pk,layer,tree)
    const rows=await Promise.all(digits.map((start,i)=>
      recoverRow(i,start,values[i],(j,v)=>inputs(0,key,i,j,v))))
    const tips=rows.map(row=>row.tip)
    const wots = await hash(1,key,0,0,...tips)
    const path = [wots]
    const siblings = values.slice(TW_CHAINS)
    const signed = hex(node)
    node = await climb(wots,key,siblings,hash,path)
    const chains={scheme:'WOTS-TW' as const,layer,tree,message:signed,leaf:key,sum,checksum,rows,publicKey:hex(wots)}
    layers.push({ chains, tree, key, root:hex(node), signed, path, siblings, digits, tips, values:values.slice(0,TW_CHAINS) })
  }
  return { kind:'stateless' as const, positions, roots, forest, layers, leaf, root:hex(node) }
}

export async function traceExample(tree: FxTree, path: SigningPath, edit: Edit = 'none', slot = 0) {
  const sig = path==='stateful' ? (await statefulSample(tree,slot)).bytes : demoSignature(path,tree.shape)
  return verifyExample(publicKeyFields(tree),sig,edit,tree.shape)
}

// A position can have a different display number in each illustration.
// At depth 3, index 1 is balanced leaf 1 or unbalanced leaf 2. Shape is
// only a hint for that label and isn't needed to check a received proof.
function exampleLeaf(depth:number, index:number, preferred:Shape) {
  const other=preferred==='balanced'?'unbalanced':'balanced'
  for (const shape of [preferred,other] as const) {
    const slot=keySlot(shape,depth,index)
    if (slot!==undefined) return {shape,slot}
  }
  throw new Error('Unexpected example signature layout.')
}

// Only the worked examples are supported. The two one-bit experiments both
// begin with the exact same public key and signature as the unedited trace.
export async function verifyExample(fields:ReturnType<typeof publicKeyFields>,source:Uint8Array,edit:Edit,preferred:Shape='balanced') {
  const [pk,sl,sf]=fields.map(field=>decodeHex(field.value))
  const sig=source.slice()
  const message=edit==='message'?editedMessage:sampleMessage
  const text=new TextEncoder().encode(message)
  if (edit==='signature') sig[sig.length-1]^=1
  const format=readFormat(sig)
  if (format.issue || format.indexBytes>1) throw new Error('Unexpected example signature layout.')
  const {path,depth,index}=format
  const stateful=path==='stateful'
  const leaf=stateful ? exampleLeaf(depth,index,preferred) : undefined
  const randomizer = sig.slice(1,17)
  const expected = stateful ? sf : sl
  const other = stateful ? sl : sf
  const bound = [new Uint8Array(2),other,text] // 00 and empty context
  const address = stateful ? Uint8Array.of(sig[0],0,0,0,0,0,0,0,sig[17]) : new Uint8Array()
  const inner = await sha256(randomizer,pk,expected,address,...bound)
  const digest = await sha256(randomizer,pk,inner,stateful ? address : new Uint8Array(4))
  const proof = leaf ? await readStateful(sig,hex(digest),leaf.shape,leaf.slot) : await readStateless(sig,pk,digest)
  return {
    message, sig, digest:hex(digest), inner:hex(inner), randomizer:hex(randomizer),
    expected:hex(expected), bound:bound.map(hex).join(''), address:hex(address),
    valid: proof.root === hex(expected), proof, edit, path,
  }
}
export type Walkthrough = Awaited<ReturnType<typeof traceExample>>
