import type { FieldName } from './generationPlan.ts'
import { FORS_HEIGHT } from './fors.ts'
import { TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'
import { signingTarget, type SignatureField, type SigningSample, type SigningView, type StatefulSample } from './signing.ts'

// A change of signing path keeps the reader at the equivalent operation.
export const signSteps = ['inputs','counter','bound','R','inner','digest','positions','first','second','signature'] as const
export type SignStep = typeof signSteps[number]
// A number selects a search trial in Grinding or a position in WOTS+C.
// A piece is one 16-byte value within a FORS tree or XMSS layer.
export type SignProbe = number | 'piece'
export type PacketId = SignatureField['id']
export type SignFocus = SignStep | FieldName | 'message' | 'ctx' | 'secret' | `send-${PacketId}`
export const forsWords = FORS_HEIGHT+1
export const xmssWords = TW_CHAINS+XMSS_HEIGHT

export function signingTrial(sample:StatefulSample,probe?:SignProbe){
  const hit=sample.chains.counter
  const counter=typeof probe==='number'&&sample.trials[probe]?probe:hit
  return {counter,accepted:counter===hit,...sample.trials[counter]}
}

export function stepFor(focus:SignFocus):SignStep {
  if(focus.startsWith('send-')) return 'signature'
  return signSteps.find(id=>id===focus) ?? 'inputs'
}

export function columnFor(focus:SignFocus) {
  const n=signSteps.indexOf(stepFor(focus))
  return n<2?0:n<6?1:n<9?2:3
}

export function signLabels(sample:SigningSample) {
  const sf=sample.path==='stateful'
  return ['Inputs',sf?'Reserve leaf '+sample.slot:'Check state','Bind message','Derive R','First hash','Digest',
    sf?'Find positions':'Split digest',sf?'WOTS+C':'FORS',sf?'FXMSS path':'Hypertree','Signature']
}

export function fromField(id:PacketId):SignStep {
  switch(id){
    case 'height':case 'index':case 'tag':return 'counter'
    case 'R':return 'R'
    case 'wots':case 'fors':return 'first'
    case 'auth':case 'hypertree':return 'second'
  }
}

export function packetID(focus:SignFocus):PacketId|undefined {
  return focus.startsWith('send-')?focus.slice(5) as PacketId:undefined
}

export function signBlock(sf:boolean,second:boolean):SigningView {
  return sf ? second?'fxmss':'wots-c' : second?'hypertree':'fors'
}

// Word zero in WOTS+C has a different width. Offsets are in bytes of the
// complete signature, including the prefix, rather than bytes of a block.
export function packetSlice(field:SignatureField,n:number) {
  const {id,start,end,value}=field
  const count=Math.ceil((end-start)/16)
  if (!Number.isInteger(n) || n<0 || n>=count) throw new RangeError('Outside the signature field')
  const short=id==='wots'
  const offset=short && n===0?0:short?2+16*(n-1):16*n
  const length=short && n===0?2:Math.min(16,end-start-offset)
  const target=id==='wots'||id==='auth'||id==='fors'||id==='hypertree'
    ? signingTarget(signBlock(id==='wots'||id==='auth',fromField(id)==='second'),n,count):undefined
  return {start:start+offset,end:start+offset+length,count,bytes:value.slice(offset*2,(offset+length)*2),target}
}

// Edges describe the data used by a calculation. A direct copy to the
// signature stays visible even if its source appeared several steps ago.
export function signingTrace(sample:SigningSample,focus:SignFocus,first=1) {
  const sf=sample.path==='stateful'
  const other=sf?'sl_root':'sf_root'
  const own=sf?'sf_root':'sl_root'
  const leaf:SignFocus[]=sf?['counter']:[]
  const key:SignFocus[]=['sk_seed','sk_prf','pk_seed','sl_root','sf_structure','sf_root']
  const sent=sample.fields.map(f=>('send-'+f.id) as SignFocus)
  const sources:Partial<Record<SignFocus,SignFocus[]>>={
    secret:key, counter:['sf_structure'],
    bound:['message','ctx',other],
    R:['sk_prf','pk_seed','bound',...leaf],
    inner:['R','pk_seed',own,'bound',...leaf],
    digest:['inner','pk_seed','R',...leaf],
    positions:sf?['digest','pk_seed','counter']:['digest'],
    first:['positions','sk_seed','pk_seed',...leaf,...(sf?['sf_structure'] as const:[])],
    second:sf?['counter','sf_structure','sk_seed','pk_seed']:['first','positions','sk_seed','pk_seed'],
    signature:sent,
  }
  for(const f of sample.fields)sources['send-'+f.id as SignFocus]=[fromField(f.id)]
  const field=packetID(focus)
  const search=field==='wots'&&first===0
  const source=search?'positions':field?fromField(field):focus
  const lit=new Set<SignFocus>([focus,source,...sources[source]??[]])
  if(search)lit.add('first')
  if(source==='inputs') return (_:SignFocus)=>true
  if(source==='secret'||key.includes(source)||source==='message'||source==='ctx'){
    for(const [target,inputs] of Object.entries(sources)){
      if(inputs?.some(value=>source==='secret'?key.includes(value):value===source))lit.add(target as SignFocus)
    }
  }
  if(source==='signature')for(const f of sample.fields)lit.add(fromField(f.id))
  else if(!field)for(const f of sample.fields) {
    if(fromField(f.id)===source)lit.add(('send-'+f.id) as SignFocus)
  }
  return (id:SignFocus)=>lit.has(id)||id==='secret'&&key.some(k=>lit.has(k))
}
