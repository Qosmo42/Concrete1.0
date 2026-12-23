import type { Walkthrough } from './walkthrough.ts'
import { publicKeyFields } from './generationPlan.ts'
import { receivedSignature, verificationInputs } from './verification.ts'
import type { SignatureField } from './signing.ts'
import { packetSlice, xmssWords, type PacketId } from './signingFlow.ts'
import type { FxTree } from './fxmss.ts'

export type VerifyStep='inputs'|'signature'|'bound'|'R'|'inner'|'digest'|'positions'|'first'|'combine'|'second'|'compare'
export type VerifyFocus=VerifyStep|'message'|'ctx'|'key'|'pk_seed'|'sf_root'|'sl_root'|'rebuilt'|'expected'|`read-${PacketId}`
// A number is a hash position, never an offset in the signature.
export type Probe=number|'piece'|'tips'
export type Inspection={
  focus:VerifyFocus, first:number, second:number, probe?:Probe, byte?:number
}
export type PickVerification=(id:VerifyFocus,word?:number,probe?:Probe)=>void
export type VerifyState=Inspection & {
  data:ReturnType<typeof verificationData>,pick:PickVerification,preview:(id?:VerifyFocus)=>void,tracing:boolean
}

export function verificationData(tree:FxTree,trace:Walkthrough){
  const {fields}=receivedSignature(trace)
  return {...verificationInputs(tree,trace),fields,signatureHex:fields.map(f=>f.value).join(''),
    key:publicKeyFields(tree),sf:trace.path==='stateful',stopped:trace.proof.root===null}
}

type Stop={focus:VerifyStep,label:string,short:string,level?:number}
export function verificationPlan({proof}:Walkthrough):Stop[]{
  const sf=proof.kind==='stateful'
  const steps:Stop[]=[
    {focus:'inputs',label:'Inputs',short:'Inputs'},
    {focus:'signature',label:'Read signature',short:'Read'},
    {focus:'bound',label:'Bind message',short:'Bind'},
    {focus:'R',label:'Read R',short:'R'},
    {focus:'inner',label:'First hash',short:'Inner'},
    {focus:'digest',label:'Digest',short:'Digest'},
    {focus:'positions',label:sf?'Check sum':'Split digest',short:sf?'Sum':'Split'},
  ]
  if(proof.root!==null){
    steps.push({focus:'first',label:sf?'WOTS+C':'FORS',short:sf?'Chains':'FORS'},
      {focus:'combine',label:sf?'Hash 32 tips':'Hash 10 roots',short:sf?'Leaf':'Key'})
    const count=sf?proof.siblings.length:proof.layers.length
    for(let i=0;i<count;i++) steps.push({focus:'second',level:i,
      label:sf?'Sibling '+(i+1):'Layer '+i,short:sf?'S'+(i+1):'L'+i})
  }
  steps.push({focus:'compare',label:proof.root===null?'Reject':'Compare roots',short:proof.root===null?'Reject':'Check'})
  return steps
}

export function readID(id:VerifyFocus){
  return id.startsWith('read-')?id.slice(5) as PacketId:undefined
}
// Signing searches for a counter. Verification reads the two transmitted bytes.
export function receivedValue(field:SignatureField,word:number){
  const part=packetSlice(field,word)
  const label=field.id==='wots'&&word===0?'Received counter':part.target?.label??field.label
  return {...part,label}
}
export function readTarget(field:PacketId,word:number):VerifyStep{
  switch(field){
    case 'tag':case 'index':case 'height':return 'signature'
    case 'R':return 'R'
    case 'wots':return word===0?'positions':'first'
    case 'fors':return 'first'
    case 'auth':case 'hypertree':return 'second'
  }
}
export function verifyStage(id:VerifyFocus){
  if(['bound','R','inner','digest'].includes(id))return 1
  if(['positions','first','combine','second'].includes(id))return 2
  if(['compare','expected','rebuilt'].includes(id))return 3
  return 0
}

// Match operations across paths of different lengths. A failed sum ends early.
export function verificationStep(plan:Stop[],id:VerifyFocus,second:number,sf:boolean) {
  const focus=readID(id)?'signature':verifyStage(id)===3?'compare':id
  const level=sf?second:Math.floor(second/xmssWords)
  const index=plan.findIndex(step=>step.focus===focus&&(step.level===undefined||step.level===level))
  if(index>=0)return index
  return verifyStage(id)===2?plan.findIndex(step=>step.focus==='positions'):0
}

export function verificationTrace(data:VerifyState['data'],focus:VerifyFocus,first:number,second=0){
  const {sf,fields,stopped}=data
  const own=sf?'sf_root':'sl_root', other=sf?'sl_root':'sf_root'
  const address:VerifyFocus[]=sf?['read-height','read-index']:[]
  const key:VerifyFocus[]=['pk_seed','sl_root','sf_root']
  const sources:Partial<Record<VerifyFocus,VerifyFocus[]>>={
    key,signature:fields.map(f=>'read-'+f.id as VerifyFocus),
    bound:['message','ctx',other],R:['read-R'],
    inner:['bound','R','pk_seed',own,...address],digest:['inner','R','pk_seed',...address],
    positions:sf?['digest','pk_seed','read-wots',...address]:['digest'],
    expected:[own],compare:stopped?['positions','read-wots','digest']:['expected',own,'rebuilt','second']
  }
  if(!stopped){
    sources.first=['positions','pk_seed',sf?'read-wots':'read-fors',...address]
    sources.combine=['first','pk_seed',...address]
    sources.second=['combine','pk_seed',sf?'read-auth':'read-hypertree',sf?'read-index':'positions']
    sources.rebuilt=['second']
  }
  if(focus==='inputs')return (_:VerifyFocus)=>true
  const lit=new Set<VerifyFocus>([focus,...sources[focus]??[]])
  const field=readID(focus)
  if(field){
    lit.add('signature')
    const target=readTarget(field,first)
    lit.add(stopped&&verifyStage(target)===2?'positions':target)
    if(field==='index'||field==='height'){lit.add('inner');lit.add('digest')}
  }
  if(focus==='key'||key.includes(focus)||focus==='ctx'||focus==='message'){
    for(const [id,inputs] of Object.entries(sources))
      if(inputs?.some(i=>focus==='key'?key.includes(i):i===focus))lit.add(id as VerifyFocus)
  }
  if(focus==='second'){
    const {proof}=data.trace
    const level=proof.kind==='stateful'?second:Math.floor(second/xmssWords)
    const count=proof.kind==='stateful'?proof.siblings.length:proof.layers.length
    if(level>0)lit.delete('combine')
    if(!stopped&&level===count-1)lit.add('rebuilt')
  }
  if(focus==='rebuilt'||focus==='expected')lit.add('compare')
  if(stopped&&focus==='positions')lit.add('compare')
  return (id:VerifyFocus)=>lit.has(id)||(id==='key'&&key.some(i=>lit.has(i)))||
    (id==='signature'&&fields.some(f=>lit.has('read-'+f.id as VerifyFocus)))
}
