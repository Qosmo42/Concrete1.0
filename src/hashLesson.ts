import type { MessageTrace } from './messageTrace.ts'
import type { FunctionName } from './hashFamilies.ts'
export { functions, type FunctionName } from './hashFamilies.ts'
import { forestIndex, forsInputs, forsPair } from './fors.ts'
import { layerPair } from './hyperPath.ts'
import type { Shape } from './fxmss.ts'
import { decodeHex } from './merkle.ts'
import type { SigningExamples } from './signing.ts'
import { hashInput, hex, sha256 } from './wots.ts'
import { inspectOperation, tipInputs } from './wotsTw.ts'
import type { AddressKind } from './AddressView.tsx'

export type Scene = 'wots-c' | 'wots-tw' | 'fors' | 'message-sf' | 'message-sl'
export type Location = {
  scene:Scene
  node:'chain'|'tips'|'parent'|'secret'|'leaf'|'roots'|'randomizer'|'inner'|'digest'|'grind'
  shape:Shape
  slot:number
  layer:number
  tree:number
  chain:number
  position:number
  height:number
}

export const start:Location = {
  scene:'wots-c', node:'chain', shape:'balanced', slot:5, layer:0, tree:0, chain:0, position:0, height:1,
}

export const isMessage=(scene:Scene)=>scene==='message-sf'||scene==='message-sl'

export function visit(scene:Scene, at:Location):Location {
  const chain=scene==='wots-c'?Math.min(at.chain,31):at.chain
  const withScene={...at,scene,chain}
  if (isMessage(scene)) return {...withScene,node:'randomizer'}
  if (scene==='fors') return {...withScene,node:'secret'}
  if (scene===at.scene) return withScene
  return {...withScene,node:'chain',position:0,height:1}
}

export function visitFunction(name:FunctionName, at:Location):Location {
  const scene=isMessage(at.scene)?(at.scene==='message-sl'?'fors':'wots-c'):at.scene
  const key=visit(scene,at)
  switch(name) {
    case 'PRF': return {...key,node:scene==='fors'?'secret':'chain',position:0}
    case 'F': return {...key,node:scene==='fors'?'leaf':'chain',position:at.position||1}
    case 'H': return {...key,node:'parent',height:1}
    case 'T_sf': return {...at,scene:'wots-c',node:'tips',chain:Math.min(at.chain,31)}
    case 'T_sl': return {...at,scene:'wots-tw',node:'tips'}
    case 'T_k': return {...at,scene:'fors',node:'roots'}
    case 'H_grind': return {...at,scene:'message-sf',node:'grind'}
    default: return {...at,scene:name.endsWith('sf')?'message-sf':'message-sl',node:name.startsWith('PRF')?'randomizer':'digest'}
  }
}
export const typeFlags:Record<AddressKind,string>={
  WotsCHash:'SF_WOTS_C_HASH', WotsCPrf:'SF_WOTS_C_PRF', WotsCPk:'SF_WOTS_C_PK',
  FxmssTree:'SF_FXMSS_TREE', WotsCGrind:'SF_WOTS_C_GRIND',
  WotsTwHash:'SL_WOTS_TW_HASH', WotsTwPrf:'SL_WOTS_TW_PRF', WotsTwPk:'SL_WOTS_TW_PK',
  XmssTree:'SL_XMSS_TREE', ForsPrf:'SL_FORS_PRF', ForsTree:'SL_FORS_TREE', ForsRoots:'SL_FORS_ROOTS',
}
export type Term = { label:string, bytes:string, explanation:string, group?:'Tip'|'Root' }
export type Call = {
  name:FunctionName
  kind?:AddressKind
  address?:Uint8Array
  terms:Term[]
  result:string
  why:string
  hmac?:boolean
}
const term=(label:string,bytes:string|Uint8Array,explanation:string,group?:Term['group']):Term=>
  ({label,bytes:typeof bytes==='string'?bytes:hex(bytes),explanation,group})

function addressed(name:FunctionName,kind:AddressKind,parts:Uint8Array[],data:Term[],result:string,why:string):Call {
  const [seed,used]=parts
  // H_grind serializes the same 22 bytes, but the hashed prefix ends at type.
  const address=new Uint8Array(22)
  address.set(used)
  const terms=[
    term('pk_seed',seed.subarray(0,16),'The public seed is shared by both paths. It is all zeros in this example.'),
    term('zeros(48)',seed.subarray(16),'These 48 zero bytes complete the first 64-byte SHA-256 block.'),
    term(used.length===10?'ADRS[:10]':'ADRS',used,used.length===10?
      'Only the leaf height, index and type enter this call.':
      'The address makes the hash specific to this location, even if another node has the same input value.'),
    ...data,
  ]
  return {name,kind,terms,address,result,why}
}

function combine(name:'T_sf'|'T_sl'|'T_k',kind:AddressKind,parts:Uint8Array[],result:string,why:string) {
  const words=parts.slice(2)
  const group=name==='T_k'?'Root':'Tip'
  const input=term(words.length+(group==='Root'?' roots':' tips'),words.map(hex).join(''),
    'Join the 16-byte values in order, starting with '+group.toLowerCase()+' 0.',group)
  return addressed(name,kind,parts,[input],result,why)
}
function parent(kind:AddressKind,parts:Uint8Array[],result:string,siblingFirst:boolean,why:string) {
  return addressed('H',kind,parts,[
    term('left',parts[2],siblingFirst?'The signature supplies this sibling. It goes first because it is the left child.':
      'The last hash on this path gives the left child. It goes before the sibling.'),
    term('right',parts[3],siblingFirst?'The last hash on this path gives the right child. It goes after the sibling.':
      'The signature supplies this sibling. It goes second because it is the right child.'),
  ],result,why)
}
function one(name:'PRF'|'F',kind:AddressKind,parts:Uint8Array[],label:string,result:string,why:string) {
  const input=term(label,parts[2],name==='PRF'?'The signer uses this secret seed for every start. Its address selects the secret to derive. These bytes are public teaching data.':
    kind==='ForsTree'?'This is the 16-byte secret from the FORS PRF.':'This is the 16-byte result of the preceding operation in the same chain.')
  return addressed(name,kind,parts,[input],result,why)
}

function chainCall(samples:SigningExamples, at:Location):Call {
  const sf=at.scene==='wots-c'
  const stateless=samples.stateless.data
  const key=sf?samples.stateful[at.slot].chains:stateless.keys[at.layer]
  if (at.node==='parent') {
    if (sf) {
      const proof=samples.stateful[at.slot].proof
      const node=proof.path[at.height]
      const pair=[proof.path[at.height-1].digest,proof.siblings[at.height-1].digest]
      const siblingFirst=Boolean((proof.leaf.index>>(at.height-1))&1)
      if (siblingFirst) pair.reverse()
      const parts=hashInput.parent(pair[0],pair[1],node.depth,node.index)
      return parent('FxmssTree',parts,node.digest,siblingFirst,'Hash the left and right children in order to make '+(node.depth===0?'the FXMSS root.':'their FXMSS parent.'))
    }
    const layer=stateless.original.proof.layers[at.layer]
    const pair=layerPair(layer,at.layer,at.height)
    return parent('XmssTree',pair.parts,pair.result,pair.siblingFirst,'Join the two children at height '+(at.height-1)+' to build the XMSS node at height '+at.height+'.')
  }
  if (at.node==='tips') {
    return combine(sf?'T_sf':'T_sl',sf?'WotsCPk':'WotsTwPk',tipInputs(key),key.publicKey,
      'Hash all '+key.rows.length+' tips in chain order to make one '+(sf?'FXMSS':'XMSS')+' leaf.')
  }
  const {parts,digest,prf}=inspectOperation(key,at.chain,at.position)
  return prf?one('PRF',sf?'WotsCPrf':'WotsTwPrf',parts,'sk_seed',digest.slice(0,32),
    'The pseudorandom function (PRF) derives the secret at position 0 of chain '+at.chain+'.')
    :one('F',sf?'WotsCHash':'WotsTwHash',parts,'value['+(at.position-1)+']',digest.slice(0,32),
      'In chain '+at.chain+', F hashes the value at position '+(at.position-1)+' to get the value at position '+at.position+'.')
}

function forestCall(samples:SigningExamples, at:Location):Call {
  const forest=samples.stateless.data.original.proof.forest
  const t=forest.trees[at.tree]
  const input=forsInputs(forest.address)
  const index=forestIndex(at.tree,t.position,0)
  switch(at.node) {
    case 'roots': return combine('T_k','ForsRoots',forest.parts,hex(forest.publicKey),
      'Hash the ten roots in order to make the FORS public key that WOTS-TW signs.')
    case 'parent': {
      const pair=forsPair(t,at.height,forest.address)
      return parent('ForsTree',pair.parts,hex(t.path[at.height]),pair.siblingFirst,
        at.height===t.path.length-1?'The last pair gives root '+at.tree+'. It joins nine other roots in T_k.':
          'Hash both children to make a parent at height '+at.height+' in FORS tree '+at.tree+'.')
    }
    case 'secret': return one('PRF','ForsPrf',input.preimage(index),'sk_seed',hex(t.preimage),
      'The pseudorandom function (PRF) derives the secret for leaf '+t.position+' in FORS tree '+at.tree+'.')
    default: return one('F','ForsTree',input.leaf(index,t.preimage),'secret',hex(t.path[0]),
      'Hash the secret once to make leaf '+t.position+' of FORS tree '+at.tree+'.')
  }
}

function messageCall(samples:SigningExamples, at:Location, trace?:MessageTrace):Call {
  const sf=at.scene==='message-sf'
  const signer=samples.stateful[at.slot]
  const v=trace?.inputs??(sf?signer:samples.stateless).inputs
  const values=trace?.values??v
  const edited=trace?.edit.bit!==undefined
  if (sf && at.node==='grind') {
    const {chains}=signer
    const {counter,mapped,sum}=trace?.mapping??chains
    const match=trace?.mapping?.match??counter
    const parts=hashInput.grind({...chains,digest:values.digest},counter)
    const trial=edited||counter!==match
    return addressed('H_grind','WotsCGrind',parts,[
      term('digest',parts[2],'The complete 32-byte result of H_msg_sf.'),
      term('zeros(8)',parts[3],'These zeros align the two-byte counter in the SHA-256 block.'),
      term('counter',parts[4],edited?'The verifier reads this two-byte counter from the WOTS+C signature.':
        'This two-byte counter starts at 0 for each digest. It changes on each try while the FXMSS leaf stays fixed.'),
    ],mapped,edited?'The verifier checks the original counter ('+counter+') once. The new sum is '+sum+'. The target is 240.':
      trial?'Counter '+counter+' gives a sum of '+sum+'. The first counter to reach 240 is '+match+'.':
      'A fixed sum of 240 replaces the checksum chains. Starting at 0, the signer finds the first match at counter '+counter+'.')
  }
  const seed=term('pk_seed',v.pk_seed,'The public seed occupies the first 16 bytes of the public key.')
  const leaf=term('leaf',v.address,'One height byte followed by eight index bytes. These identify the selected FXMSS leaf.')
  const message=term('M',v.bound,'Mode 00, empty context length 00, '+(sf?'sl_root':'sf_root')+' and the UTF-8 message.')
  const r=term('R',values.R,edited?'One bit of the received R changed. Both message hashes use the edited bytes.':
    'The signer sends these 16 bytes so a verifier can recompute the message digest.')
  if (at.node==='randomizer') {
    const key=term('sk_prf',v.sk_prf,'The secret key for message randomness is separate from sk_seed.')
    const terms=sf?[key,term('ff × 48','ff'.repeat(48),'This suffix distinguishes the stateful HMAC key.'),seed,leaf,message]:
      [key,term('opt_rand',v.opt_rand!,trace?.edit.random?
        'These 16 random bytes replace pk_seed in the HMAC data. Only the signer needs them.':
        'This example uses pk_seed. Choose fresh randomness to make a different R for the same message.'),message]
    return {name:sf?'PRF_msg_sf':'PRF_msg_sl',terms,hmac:true,result:v.R,
      why:edited?'The signer’s HMAC still gives R. The edited signature supplies R′ to both digest hashes.':
        sf?'The signer includes R in the signature so the verifier can repeat both hashes without the secret key.':
        trace?.edit.random?'Fresh opt_rand changes R even when the message stays the same.':
        'Using pk_seed as opt_rand gives the same R each time. Try fresh randomness.'}
  }
  const name=sf?'H_msg_sf':'H_msg_sl'
  if (at.node==='inner') {
    const root=term(sf?'sf_root':'sl_root',sf?v.sf_root:v.sl_root,'The root the verifier will reconstruct. The other root is already inside M.')
    return {name,terms:[r,seed,root,...(sf?[leaf]:[]),message],result:values.inner,
      why:'The first hash mixes M and R with public inputs. Its result, inner, goes into the second hash.'}
  }
  return {name,terms:[r,seed,term('inner',values.inner,'Select the first hash in the diagram to inspect how this value is calculated.'),
    sf?leaf:term('zeros(4)','00000000','The four-byte counter is zero for the first SHA-256 output block.')],
    result:values.digest,why:sf?'The second hash uses inner and R to make the digest for WOTS+C.':
      'The first 24 digest bytes select 10 FORS leaves and a hypertree address.'}
}

export function callAt(samples:SigningExamples, at:Location, trace?:MessageTrace) {
  if (isMessage(at.scene)) return messageCall(samples,at,trace)
  return at.scene==='fors'?forestCall(samples,at):chainCall(samples,at)
}

// Keep the native byte order and the actual call boundaries in the equation.
// The pinned input experiment changes only the final operand of F.
export type Calculation=Omit<Call,'result'>&{result?:string}
export function withInput(call:Call,held:Call):Calculation {
  if (call.name!=='F'||held.name!=='F') throw new Error('Only F has a single public value to hold fixed')
  const input=term('fixed input',held.terms.at(-1)!.bytes,'This experiment reuses the original 16 bytes to isolate the address change.')
  return {...call,result:undefined,terms:[...call.terms.slice(0,-1),input],
    why:'Pick another F node. Only the address changes while the 16 input bytes stay fixed.'}
}

// The stateful HMAC key includes a suffix of 48 ff bytes. This is
// distinct from HMAC's own zero-padding of a short key to a 64-byte block.
export function keyBoundary(call:Calculation){
  return call.hmac?(call.name==='PRF_msg_sf'?2:1):0
}
function hmacParts(call:Calculation){
  const boundary=keyBoundary(call)
  if(!boundary)throw new Error('This call has no HMAC key')
  const join=(terms:Term[])=>decodeHex(terms.map(t=>t.bytes).join(''))
  return {key:join(call.terms.slice(0,boundary)),data:join(call.terms.slice(boundary))}
}
export async function expandHmac(call:Calculation){
  const {key,data}=hmacParts(call)
  const k=new Uint8Array(64)
  k.set(key)
  const inner=await sha256(k.map(b=>b^0x36),data)
  const outer=await sha256(k.map(b=>b^0x5c),inner)
  return {inner:hex(inner),outer:hex(outer),padding:k.length-key.length,dataLength:data.length}
}

export async function evaluate(call:Calculation) {
  if (!call.hmac) return hex(await sha256(...call.terms.map(t=>decodeHex(t.bytes))))
  const {key,data}=hmacParts(call)
  const handle=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign'])
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC',handle,data)))
}

export function changedBytes(before:Uint8Array, after:Uint8Array) {
  if (before.length!==22 || after.length!==22) throw new Error('Expected two complete addresses')
  return Array.from(after.keys()).filter(i=>before[i]!==after[i])
}
