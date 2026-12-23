import { editedMessage, sampleMessage } from './demoSignatures.ts'
import { decodeHex } from './merkle.ts'
import { messageHashes, prepareMessage, type SigningSample, type StatefulSample } from './signing.ts'
import { chainPositions, hex } from './wots.ts'

export type Experiment = {
  text:string
  random?:string // opt_rand, before the HMAC
  bit?:number    // a single edit to R, after the HMAC
  counter?:number
}
export const original:Experiment={text:sampleMessage}
type Hashes=Pick<SigningSample['inputs'],'R'|'inner'|'digest'>
export type Attempt=Awaited<ReturnType<typeof chainPositions>>
export type Mapping=Attempt&{counter:number,match:number}
export type MessageTrace={
  inputs:SigningSample['inputs']
  values:Hashes
  reference:Hashes
  edit:Experiment
  mapping?:Mapping
  attempts?:Attempt[]
}

export function toggleBit(value:string,bit:number) {
  if(!Number.isInteger(bit)||bit<0||bit>=value.length*4)throw new RangeError('Invalid bit index')
  const bytes=decodeHex(value)
  bytes[bit>>3]^=128>>(bit%8)
  return hex(bytes)
}

export function difference(a:string,b:string) {
  if(a.length!==b.length)throw new RangeError('Unequal lengths')
  let changed=0
  for(let i=0;i<a.length;i++){
    let word=parseInt(a[i],16)^parseInt(b[i],16)
    while(word){changed++;word&=word-1}
  }
  return changed
}

// Match the lesson on the example messages. For other text, try the low
// bit of the last byte first and keep only valid, visible UTF-8 changes.
export function changeCharacter(text:string) {
  if(text===sampleMessage)return editedMessage
  if(text===editedMessage)return sampleMessage
  const bytes=new TextEncoder().encode(text)
  if(!bytes.length)return
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
  for(let bit=1;bit<=128;bit*=2){
    bytes[bytes.length-1]^=bit
    try {
      const changed=decoder.decode(bytes)
      if(!/[\p{C}\s]$/u.test(changed))return changed
    } catch { /* Try a different bit if this string is no longer UTF-8. */ }
    bytes[bytes.length-1]^=bit
  }
}

function savedMapping(sample:StatefulSample):Mapping {
  const {counter,sum,mapped,rows}=sample.chains
  return {counter,sum,mapped,match:counter,positions:rows.map(row=>row.start)}
}

export function sampleTrace(sample:SigningSample):MessageTrace {
  const inputs=sample.inputs
  return {inputs,values:inputs,reference:inputs,edit:original,
    mapping:sample.path==='stateful'?savedMapping(sample):undefined}
}

// Check a small group at a time, in counter order. The first match wins
// even when Web Crypto finishes the requests out of order.
export async function grindAttempts(sample:StatefulSample,digest:string,signal?:AbortSignal):Promise<Attempt[]>{
  const attempts:Attempt[]=[]
  const location={...sample.chains,digest}
  for(let start=0;start<65536;start+=16) {
    signal?.throwIfAborted()
    const trials=await Promise.all(Array.from({length:16},(_,i)=>chainPositions(location,start+i)))
    signal?.throwIfAborted()
    for(const trial of trials) {
      attempts.push(trial)
      if(trial.sum===240)return attempts
    }
  }
  throw new Error('No counter produced a sum of 240')
}

// These are message-preparation calculations only. Never generate signatures
// or modify the original signing and verification fixtures.
export async function traceMessage(sample:SigningSample,edit:Experiment,signal?:AbortSignal):Promise<MessageTrace>{
  signal?.throwIfAborted()
  const {text,random,bit,counter}=edit
  const inputs=text===sampleMessage&&random===undefined?sample.inputs:
    await prepareMessage(sample.inputs,hex(new TextEncoder().encode(text)),random)
  const R=bit===undefined?inputs.R:toggleBit(inputs.R,bit)
  const values=bit===undefined?inputs:{R,...await messageHashes(inputs,R)}
  signal?.throwIfAborted()
  let mapping:Mapping|undefined
  let attempts:Attempt[]|undefined
  if(sample.path==='stateful'){
    // Fixtures already include the matching counter. For edited messages keep
    // the actual misses so scrubbing never needs to rerun the search.
    if(inputs.digest!==sample.inputs.digest)attempts=await grindAttempts(sample,inputs.digest,signal)
    const match=attempts?attempts.length-1:sample.chains.counter
    // A verifier checks the supplied counter once. Searching for a new
    // counter here would hide the effect of changing R in the signature.
    const attempt=bit===undefined?counter??match:match
    const known=attempts?attempts[attempt]:attempt===match?savedMapping(sample):undefined
    const trial=known&&bit===undefined?known:await chainPositions({...sample.chains,digest:values.digest},attempt)
    mapping={...trial,match,counter:attempt}
  }
  signal?.throwIfAborted()
  return {inputs,values,edit,mapping,attempts:bit===undefined?attempts:undefined,reference:bit===undefined?sample.inputs:inputs}
}
