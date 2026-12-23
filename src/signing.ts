import { demoSignature } from './demoSignatures.ts'
import { FORS_COUNT, FORS_HEIGHT, forestIndex, forsInputs } from './fors.ts'
import { keyPosition, type Shape, type FxTree } from './fxmss.ts'
import { exampleMessage, uint } from './demoMessage.ts'
export { prepareMessage, messageHashes } from './demoMessage.ts'
import type { loadHypertree } from './hyperPath.ts'
import { decodeHex, LEAVES } from './merkle.ts'
import { TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'
import { hex, sha256 } from './wots.ts'

export type HyperData = Awaited<ReturnType<typeof loadHypertree>>
export type StateCounter = number | null
export function signingPath(counter:StateCounter) {
  if (counter===null) return 'stateless'
  if (!Number.isSafeInteger(counter) || counter<0) throw new RangeError('Invalid state counter')
  return counter<LEAVES ? 'stateful' : 'stateless'
}

type FieldID = 'height'|'tag'|'R'|'index'|'wots'|'auth'|'fors'|'hypertree'
export type SignatureField = {
  id: FieldID, label:string, variable:string, value:string, start:number, end:number
}
const labels:Record<FieldID,[string,string]> = {
  height:['Height','leaf_height'], tag:['Tag','FXMSS_HEIGHT'], R:['Randomizer','R'],
  index:['Index','leaf_index'], wots:['WOTS+C','sig'], auth:['Siblings','auth_path'],
  fors:['FORS','fors_signature'], hypertree:['Hypertree','hypertree_signature'],
}
export function assemble(entries:[FieldID,string][]) {
  let offset = 0
  const fields:SignatureField[] = entries.map(([id,value])=>{
    const start = offset
    offset += value.length/2
    const [label,variable] = labels[id]
    return {id,label,variable,start,end:offset,value}
  })
  const bytes = decodeHex(fields.map(f=>f.value).join(''))
  return {fields,bytes}
}

// Use the same message, trial history and chain values as the explorer.
export async function statefulSample(tree:FxTree,slot:number) {
  if (signingPath(slot)!=='stateful') throw new RangeError('No unused leaf at this counter')
  const proof = tree.proofs[slot]
  const {chains}=proof
  const {inputs,trials,counter,rows}=chains
  const sig = assemble([
    ['height',uint(chains.leafHeight,1)],['R',inputs.R],['index',uint(chains.keyIndex,1)],
    ['wots',uint(counter,2)+rows.map(r=>r.values[0]).join('')],
    ['auth',proof.siblings.map(s=>s.digest).join('')],
  ])
  if (tree.shape==='balanced' && slot===0 && hex(sig.bytes)!==hex(demoSignature('stateful'))) throw new Error('Stateful sample mismatch')
  return {path:'stateful' as const,inputs,slot,chains,proof,trials,...sig}
}

// For the fixed stateless example the large authentication subtrees have
// already been computed. Derive the 10 FORS secrets and use the actual
// selected chain values for each layer. Compare every byte with the fixture.
export async function statelessSample(tree:FxTree,data:HyperData) {
  const inputs = await exampleMessage(tree.root.digest,tree.proofs[0].chains,false)
  const {original,keys} = data
  if (inputs.digest!==original.digest || inputs.R!==original.randomizer) throw new Error('Stateless digest mismatch')
  const {forest,layers} = original.proof
  const at = forsInputs(forest.address)
  const forestParts = await Promise.all(forest.trees.map(async branch=>{
    const index = forestIndex(branch.number,branch.position,0)
    const secret = (await sha256(...at.preimage(index))).slice(0,16)
    return hex(secret)+branch.siblings.map(hex).join('')
  }))
  const layerParts = keys.map((key,i)=>key.rows.map(r=>r.hashes[r.start].slice(0,32)).join('')
    +layers[i].siblings.map(hex).join(''))
  const sig = assemble([['tag','ff'],['R',inputs.R],['fors',forestParts.join('')],['hypertree',layerParts.join('')]])
  if (hex(sig.bytes)!==hex(original.sig)) throw new Error('Stateless sample mismatch')
  return {path:'stateless' as const,inputs,data,...sig}
}

export async function signingSamples(tree:FxTree,data:Promise<HyperData>) {
  const [stateful,stateless] = await Promise.all([
    Promise.all(tree.proofs.map((_,i)=>statefulSample(tree,i))),
    data.then(d=>statelessSample(tree,d)),
  ])
  return {stateful,stateless}
}

export type StatefulSample = Awaited<ReturnType<typeof statefulSample>>
export type StatelessSample = Awaited<ReturnType<typeof statelessSample>>
export type SigningSample = StatefulSample | StatelessSample
export type SigningExamples = Awaited<ReturnType<typeof signingSamples>>

export type SigningView = 'wots-c'|'fxmss'|'fors'|'hypertree'

// Ordinals are local to a signature field. Value zero is the two-byte
// search counter in WOTS+C, the first secret in FORS, or a WOTS-TW value.
const forestGroup=FORS_HEIGHT+1
const layerGroup=TW_CHAINS+XMSS_HEIGHT
const valueCounts = {'wots-c':33,fors:FORS_COUNT*forestGroup,hypertree:5*layerGroup}

function fieldCount(view:SigningView,depth:number) {
  return view==='fxmss'?depth:valueCounts[view]
}

export function signingTarget(view:SigningView,value:number,depth=3) {
  if (!Number.isInteger(value) || value<0 || value>=fieldCount(view,depth)) throw new RangeError('Outside the signature field')
  switch(view) {
    case 'wots-c': return {view, chain:value?value-1:undefined, label:value?'Chain '+(value-1):'Counter search'}
    case 'fxmss': return {view, step:value+1, label:'Sibling '+(value+1)}
    case 'fors': {
      const tree = Math.floor(value/forestGroup), h = value%forestGroup
      return {view,tree,step:h?h+1:0,label:`Tree ${tree} · ${h?'sibling '+h:'secret'}`}
    }
    case 'hypertree': {
      const layer = Math.floor(value/layerGroup), j = value%layerGroup
      const chain = j<TW_CHAINS?j:undefined
      const step = chain===undefined?j-TW_CHAINS+1:0
      return {view,layer,chain,step,label:`Layer ${layer} · ${step?'sibling '+step:'chain '+j}`}
    }
  }
}

export function signingHref(counter:StateCounter,view?:SigningView,value?:number) {
  const path = counter===null ? '/stateless' : counter===LEAVES ? '/stateless/exhausted' : counter ? '/'+counter : ''
  return '#signing'+path+(view ? '/'+view : '')+(value===undefined?'':'/value/'+value)
}
export function signingLocation(hash:string,shape:Shape='balanced') {
  const sf = /^#signing(?:\/([0-7]))?(?:\/(wots-c|fxmss)(?:\/value\/(\d{1,3}))?)?$/.exec(hash)
  const sl = /^#signing\/stateless(\/exhausted)?(?:\/(fors|hypertree)(?:\/value\/(\d{1,3}))?)?$/.exec(hash)
  const match=sf??sl
  if (!match) return
  const counter = sf ? Number(sf[1]??0) : match[1]?LEAVES:null
  const view = match[2] as SigningView|undefined
  if (!view || match[3]===undefined) return {counter,view}
  const value=Number(match[3])
  if (value<fieldCount(view,sf?keyPosition(shape,counter!).depth:0)) return {counter,view,value}
}
export const byteSize = (length:number)=>length.toLocaleString('en-US')+' B'
