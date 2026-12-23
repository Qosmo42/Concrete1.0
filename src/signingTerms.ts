import type { CodeStep } from './bipSteps.ts'
import type { FunctionName } from './hashFamilies.ts'
import type { verificationInputs } from './verification.ts'
import type { SigningSample } from './signing.ts'
import { sampleMessage } from './demoSignatures.ts'

type VerificationSample=ReturnType<typeof verificationInputs>
export type Part={name:string,label:string,bytes:string,why:string}
export type FlowTerm<T extends string>=Part & {node?:T}
export type FlowFormula<T extends string>={
  note:string, lhs:string, equation:(string|FlowTerm<T>)[], steps:CodeStep[],
  values:{name:string,bytes:string}[], family?:FunctionName
}

export function calculation(sample:SigningSample|VerificationSample) {
  const sf=sample.path==='stateful'
  const v=sample.inputs
  const sk='trace' in sample?undefined:{name:'sk_prf',label:'Signing secret',bytes:sample.inputs.sk_prf,why:'This 16-byte secret is the second part of the demo seed. It stays with the signer.'}
  const pk={name:'pk_seed',label:'Public seed',bytes:v.pk_seed,why:'The same public seed is used by both trees and shared with the verifier.'}
  const slRoot={name:'sl_root',label:'Stateless root',bytes:v.sl_root,why:'This is the root of the top XMSS tree, at layer 4.'}
  const sfRoot={name:'sf_root',label:'Stateful root',bytes:v.sf_root,why:'This FXMSS root commits to the eight one-time keys in the example.'}
  const pre={name:'00',label:'Mode byte',bytes:'00',why:'The first zero byte introduces the contextualized message.'}
  const len={name:'len(ctx)',label:'Context length',bytes:'00',why:'A single byte gives the context length. Here it is zero.'}
  const ctx={name:'ctx',label:'Context',bytes:'',why:'This example uses an empty context. The verifier must use the same context.'}
  const msg={name:'message',label:'Message',bytes:v.message,why:'“'+('trace' in sample?sample.trace.message:sampleMessage)+'” in UTF-8. These '+v.message.length/2+' bytes travel separately from the signature.'}
  const bind={name:sf?'bound_message':'contextualized_msg',label:sf?'Bound message':'Contextualized message',bytes:v.bound,why:'This joins the context prefix, the other root and the message.'}
  const ff={name:'ff × 48',label:'Key extension',bytes:'ff'.repeat(48),why:'The stateful HMAC key appends 48 bytes of ff. This separates the two signing paths.'}
  const opt={name:'opt_rand',label:'Additional randomness',bytes:v.pk_seed,why:'In this deterministic example opt_rand defaults to pk_seed. The stateless signer can instead supply 16 fresh random bytes.'}
  const height={name:'leaf_height',label:'Leaf height',bytes:v.address.slice(0,2),why:'This one-byte height identifies the level of the selected one-time key.'}
  const index={name:'leaf_index',label:'Leaf index',bytes:v.address.slice(2),why:'The hash uses eight big-endian bytes for the index. Both example shapes carry one index byte in the signature.'}
  const zeros={name:'zeros(4)',label:'MGF1 counter',bytes:'00000000',why:'The stateless path ends this hash with a four-byte counter set to zero.'}
  const R={name:'R',label:'Randomizer',bytes:v.R,why:'The first 16 bytes of the HMAC output travel with the signature.'}
  const inner={name:'inner',label:'Inner SHA-256',bytes:v.inner,why:'All 32 bytes from the first hash feed the second one.'}
  const digest={name:sf?'message_digest':'digest',label:'Message digest',bytes:v.digest,why:sf
    ? 'WOTS+C maps the digest to 32 chain positions with a fixed sum.'
    : 'Use 17 bytes for FORS, five for the tree and two for the leaf. The last eight bytes are unused.'}
  return {pre,len,ctx,msg,bind,R,inner,digest,other:sf?slRoot:sfRoot,
    keys:sk?sf?[sk,ff]:[sk]:[],mac:sf?[pk,height,index,bind]:[opt,bind],
    first:sf?[R,pk,sfRoot,height,index,bind]:[R,pk,slRoot,bind],last:sf?[R,pk,inner,height,index]:[R,pk,inner,zeros]}
}
