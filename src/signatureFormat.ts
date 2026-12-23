import { N_LAYERS } from './digest.ts'
import { FORS_BYTES, FORS_START } from './fors.ts'
import { NODE_BYTES, WOTS_BYTES } from './fxmss.ts'
import { decodeHex } from './merkle.ts'
import { assemble } from './signing.ts'
import { hex } from './wots.ts'
import { TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'

export const rootHeight=255
export const indexBits=32
export const LAYER_BYTES=(TW_CHAINS+XMSS_HEIGHT)*NODE_BYTES
export const HYPER_BYTES=N_LAYERS*LAYER_BYTES
export const statelessBytes=FORS_START+FORS_BYTES+HYPER_BYTES

export function statefulBytes(depth:number) {
  if(!Number.isInteger(depth)||depth<1||depth>rootHeight) throw new RangeError('Invalid leaf depth')
  const index=Math.ceil(Math.min(depth,indexBits)/8)
  const proof=WOTS_BYTES+NODE_BYTES*depth
  return {index,proof,total:1+NODE_BYTES+index+proof}
}
export const minStateful=statefulBytes(1).total
export const maxStateful=statefulBytes(rootHeight).total

export type FormatIssue='empty'|'bounds'|'index'|'proof'|'stateless'
type Format={
  indicator:number, expected:number, depth:number, indexBytes:number, index:number,
  path:'stateful'|'stateless', issue?:Exclude<FormatIssue,'empty'>
}

// The first byte alone determines the layout. No message, key, signing
// counter, tree shape, digest or recovered root is needed to read it.
export function readFormat(sig:Uint8Array):Format|{issue:'empty'} {
  if(!sig.length)return {issue:'empty'}
  const indicator=sig[0]
  if(indicator===rootHeight)return {
    path:'stateless',indicator,depth:0,indexBytes:0,index:0,expected:statelessBytes,
    issue:sig.length===statelessBytes?undefined:'stateless',
  }
  const depth=rootHeight-indicator
  const {index:indexBytes,total:expected}=statefulBytes(depth)
  const base={path:'stateful' as const,indicator,depth,indexBytes,expected}
  // Follow shrincs_verify in order. A short input never reaches the index read.
  if(sig.length<minStateful||sig.length>maxStateful)return {...base,index:0,issue:'bounds'}
  let index=0
  for(let i=0;i<indexBytes;i++)index=256*index+sig[1+NODE_BYTES+i]
  const issue=depth<indexBits&&index>=2**depth?'index':sig.length!==expected?'proof':undefined
  return {...base,index,issue}
}

export type SignatureFormat=Format
export function readFields(sig:Uint8Array,format=readFormat(sig)){
  if(format.issue)throw new RangeError('Invalid signature layout: '+format.issue)
  const slice=(from:number,to?:number)=>hex(sig.subarray(from,to))
  const R=slice(1,FORS_START)
  if(format.path==='stateless'){
    const ht=FORS_START+FORS_BYTES
    return assemble([['tag',slice(0,1)],['R',R],['fors',slice(FORS_START,ht)],['hypertree',slice(ht)]])
  }
  const wots=1+NODE_BYTES+format.indexBytes
  const auth=wots+WOTS_BYTES
  return assemble([['height',slice(0,1)],['R',R],['index',slice(1+NODE_BYTES,wots)],
    ['wots',slice(wots,auth)],['auth',slice(auth)]])
}

// Only the optional local hex reader uses this. Reject incomplete bytes
// before calling the shared hex utility, which expects well-formed input.
export function parseSignatureHex(text:string) {
  const value=text.trim().replace(/^0x/i,'').replace(/\s/g,'')
  if(!value)return {error:'Paste a public signature in hexadecimal.'} as const
  if(/[^a-f0-9]/i.test(value))return {error:'Use hexadecimal digits 0–9 and a–f. Spaces and line breaks are fine.'} as const
  if(value.length%2!==0)return {error:'The last byte is incomplete. Each byte needs two hexadecimal digits.'} as const
  if(value.length>statelessBytes*2)return {error:'This exceeds the largest SHRINCS signature of 5,777 bytes.'} as const
  return {bytes:decodeHex(value)} as const
}
