import { N_LAYERS } from './digest.ts'
import { type FxTree } from './fxmss.ts'
import { traceExample, type Walkthrough } from './walkthrough.ts'
import { readTwChains } from './wotsTw.ts'
import { hex } from './wots.ts'
import { XMSS_HEIGHT, xmssInputs } from './xmss.ts'

export type HyperProof = Extract<Walkthrough['proof'],{kind:'stateless'}>
export type HyperLayer = HyperProof['layers'][number]
export { N_LAYERS, routeDigits } from './digest.ts'
export const TOP = N_LAYERS - 1
export const DESCENDING = Array.from({length:N_LAYERS},(_,i) => TOP-i)
export const HEIGHTS = Array.from({length:XMSS_HEIGHT},(_,i) => i+1)
export { LAYER_BYTES, HYPER_BYTES } from './signatureFormat.ts'

export async function hyperExample(tree:FxTree, changed = false) {
  const sample = await traceExample(tree,'stateless',changed ? 'signature' : 'none')
  const {proof} = sample
  if (sample.valid === changed || proof.kind !== 'stateless' || proof.layers.length !== N_LAYERS) {
    throw new Error('Invalid stateless example')
  }
  return {...sample,proof}
}
export type HyperExample = Awaited<ReturnType<typeof hyperExample>>

export function forsRootInputs(proof:HyperProof) {
  return proof.forest.parts
}

export async function layerChains(layer:number, step:HyperLayer) {
  const chains = await readTwChains(layer,step.tree,step.key,step.signed,Uint8Array.from(step.values.flatMap(v => Array.from(v))))
  if (chains.publicKey !== hex(step.path[0])) throw new Error('The WOTS-TW leaf differs from the proof')
  return chains
}

// Both views use the same five leaves. The changed byte is in the last
// sibling, so only the top parent needs a different result.
export async function loadHypertree(tree:FxTree, sample=hyperExample(tree)) {
  const [original,changed] = await Promise.all([sample,hyperExample(tree,true)])
  const keys = await Promise.all(original.proof.layers.map((step,n) => layerChains(n,step)))
  return {original,changed,keys}
}

export function layerPair(step:HyperLayer, layer:number, height:number) {
  if (!Number.isInteger(height) || height < 1 || height > XMSS_HEIGHT) throw new RangeError('Invalid height')
  const i = height-1
  const siblingFirst = ((step.key >> i) & 1) === 1
  const index = step.key >> height
  const node = step.path[i], sibling = step.siblings[i]
  const left = siblingFirst ? sibling : node
  const right = siblingFirst ? node : sibling
  const parts = xmssInputs(layer,step.tree).pair(height,index,left,right)
  return {height,index,siblingFirst,parts,result:hex(step.path[height]),left:hex(left),right:hex(right)}
}

// In the close-up, each fork shows exactly two children. The running
// hash always remains on the correct side of the supplied sibling.
export function pathLayout(key:number, width:number, height:number) {
  const sign = (i:number) => (key >> i) & 1 ? 1 : -1
  const path = [0]
  const other:number[] = []
  for (let i=XMSS_HEIGHT-1; i>=0; i--) {
    other.unshift(path[0]-sign(i))
    path.unshift(path[0]+sign(i))
  }
  const min = Math.min(...path,...other), max = Math.max(...path,...other)
  const pad = width < 430 ? 42 : 93
  const unit = Math.min(width < 430 ? 39 : 71,(width-2*pad)/(max-min))
  const x = (v:number) => width/2 + (v-(min+max)/2)*unit
  const y = (i:number) => 38 + (height-82)*(1-i/XMSS_HEIGHT)
  return path.map((v,i) => ({height:i,x:x(v),y:y(i),siblingX:i === XMSS_HEIGHT ? null : x(other[i])}))
}
