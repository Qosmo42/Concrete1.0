import { publicKeyFields } from './generationPlan.ts'
import type { FxTree } from './fxmss.ts'
import { traceExample, verifyExample, type Edit, type Walkthrough } from './walkthrough.ts'
import { readFields } from './signatureFormat.ts'

// Resolve both previews against the same message and public key. The selected
// example determines the indicator, the digest and the final comparison.
export function verificationExamples(tree:FxTree) {
  const fields=publicKeyFields(tree)
  const cache=new Map<string,Promise<Walkthrough>>()
  function get(slot:number|null,edit:Edit):Promise<Walkthrough> {
    const key=slot+'-'+edit
    if (!cache.has(key)) cache.set(key,edit==='none'
      ? traceExample(tree,slot===null?'stateless':'stateful','none',slot??0)
      : get(slot,'none').then(original=>verifyExample(fields,original.sig,edit,tree.shape)))
    return cache.get(key)!
  }
  return async (slot:number,edit:Edit)=>{
    const [stateful,stateless]=await Promise.all([get(slot,edit),get(null,edit)])
    return {stateful,stateless}
  }
}

// Share the actual received bytes, including any edited sibling, with the decoder.
export function receivedSignature({sig,proof}:Walkthrough) {
  const packet=readFields(sig)
  if (proof.kind==='stateful') return {
    path:proof.kind,chains:{counter:proof.counter,rows:proof.positions.map(start=>({start}))},...packet
  }
  return {path:proof.kind,...packet}
}

export function comparison(trace:Walkthrough) {
  const root=trace.proof.root
  if (!root) return []
  return Array.from({length:16},(_,i)=>{
    const rebuilt=root.slice(2*i,2*i+2), expected=trace.expected.slice(2*i,2*i+2)
    return {rebuilt,expected,match:rebuilt===expected}
  })
}

// The digest inspector is shared with Signing. Supply only the public operands.
export function verificationInputs(tree:FxTree,trace:Walkthrough) {
  const [pk,sl,sf]=publicKeyFields(tree)
  const {address,bound,randomizer:R,inner,digest,path}=trace
  return {trace,path,inputs:{pk_seed:pk.value,sl_root:sl.value,sf_root:sf.value,
    address,message:bound.slice(36),bound,R,inner,digest}}
}
