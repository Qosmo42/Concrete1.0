import { sampleMessage } from './demoSignatures.ts'
import { hex, sha256 } from './hashBytes.ts'
import { decodeHex } from './merkle.ts'

// Fixed public teaching material shared by the key, signature and hash diagrams.
// The stateless root is independently rebuilt from each reference proof.
export const demoSeed = Uint8Array.from({ length: 16 }, (_, i) => i)
export const seedBlock = new Uint8Array(64) // 16 zero public bytes and 48 padding bytes
export const signingSecret = '101112131415161718191a1b1c1d1e1f'
export const statelessRoot = '1d635d2a1d62252684e1b21dd3768137'

const fixedMessage = hex(new TextEncoder().encode(sampleMessage))
const hash = async (data:string)=>hex(await sha256(decodeHex(data)))
export const uint = (n:number,bytes:number)=>n.toString(16).padStart(2*bytes,'0')
async function randomize(key:string, data:string) {
  const handle = await crypto.subtle.importKey('raw',decodeHex(key),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC',handle,decodeHex(data))))
}

type ExampleKey = { treeShape:number, treeDepth:number, keyIndex:number, leafHeight:number }

export function exampleMessage(sf_root:string, key:ExampleKey, stateful=true) {
  const address = stateful ? uint(key.leafHeight,1)+uint(key.keyIndex,8) : ''
  return prepareMessage({
    sk_seed:hex(demoSeed), sk_prf:signingSecret, pk_seed:hex(seedBlock.subarray(0,16)),
    sl_root:statelessRoot, sf_root, sf_structure:uint(key.treeShape,1)+uint(key.treeDepth,1),
    address, prefix:'0000', // Pure mode, empty context
  },fixedMessage)
}

type TeachingKey = {
  sk_seed:string,sk_prf:string,pk_seed:string,sl_root:string,sf_structure:string,sf_root:string,
  address:string,prefix:string
}

// A nonempty leaf address identifies the stateful path. Fresh randomness
// is an option only on the stateless path. Inputs here are hexadecimal.
export async function prepareMessage(source:TeachingKey,message:string,randomness?:string) {
  const {sk_prf,pk_seed,address,prefix,sl_root,sf_root}=source
  const sf=address!==''
  if(randomness!==undefined && (sf||!/^[a-f0-9]{32}$/i.test(randomness)))throw new RangeError('Invalid opt_rand')
  const bound=prefix+(sf?sl_root:sf_root)+message
  const key=sk_prf+(sf?'ff'.repeat(48):'')
  const opt_rand=sf?undefined:randomness??pk_seed
  const macInput=(opt_rand??pk_seed)+address+bound
  const mac=await randomize(key,macInput)
  const R=mac.slice(0,32)
  const hashes=await messageHashes({...source,bound},R)
  return {...source,message,bound,key,macInput,mac,R,opt_rand,...hashes}
}

// The verifier takes R from the signature. Neither SHA-256 call needs a
// secret key. Keep these inputs separate from the signer's HMAC output.
export async function messageHashes({pk_seed,sl_root,sf_root,address,bound}:
  Pick<TeachingKey,'pk_seed'|'sl_root'|'sf_root'|'address'>&{bound:string},R:string) {
  const sf=address!==''
  const innerInput=R+pk_seed+(sf?sf_root:sl_root)+address+bound
  const inner=await hash(innerInput)
  const outerInput=R+pk_seed+inner+(sf?address:'00000000')
  const digest=await hash(outerInput)
  return {innerInput,inner,outerInput,digest}
}
