import { sampleMessage } from './demoSignatures.ts'
import type { SigningSample } from './signing.ts'
import { signingTrial, type SignProbe } from './signingFlow.ts'
import type { Walkthrough } from './walkthrough.ts'

export type DetailStart='bound'|'positions'
export type OpenDiagram=(start?:DetailStart)=>void
export type MessageStep='bound'|'R'|'inner'|'digest'
export type ProofStep='positions'|'first'|'combine'|'second'
export type DetailStep=MessageStep|ProofStep
export type Binding={term?:string,select:(term?:string)=>void}

// Only the two middle stages have a larger diagram. An undefined start
// keeps the current operation, including its chain, layer or counter trial.
export function diagramAction(stage:number,active:boolean,verify=false){
  if(stage!==1&&stage!==2)return
  const start:DetailStart|undefined=active?undefined:stage===1?'bound':'positions'
  const label=stage===1?'Open message diagram':verify?'Open root reconstruction diagram':'Open signing diagram'
  return {start,label}
}

// The same segment of M carries the opposite root on each path.
export function bindingTerm(name:string){
  return name==='sf_root'||name==='sl_root'?'root':name
}

export function detailStep(id:string):DetailStep|undefined {
  switch(id){
    case 'bound':case 'R':case 'inner':case 'digest':
    case 'positions':case 'first':case 'combine':case 'second':return id
  }
}
export function messageStep(id:string):id is MessageStep {
  return id==='bound'||id==='R'||id==='inner'||id==='digest'
}
export function detailScene(id?:DetailStep){
  return id===undefined?undefined:messageStep(id)?'message':'proof'
}
export function messageLabTarget(hash:string){
  const match=/^#adrs\/message(?:\/(stateless|[0-7]))?(?:\/(digest|inner|randomizer))?$/.exec(hash)
  if(!match)return
  const [,slot,node]=match
  return {
    path:slot==='stateless'?'message-sl':'message-sf',
    slot:slot&&slot!=='stateless'?Number(slot):undefined,
    node:node==='inner'||node==='digest'||node==='randomizer'?node:'context',
  } as const
}
export function messageLabHref(sample:SigningSample,step:MessageStep){
  const target=sample.path==='stateful'?sample.slot:'stateless'
  return '#adrs/message/'+target+(step==='bound'?'':step==='R'?'/randomizer':'/'+step)
}

// Only a signer can try different counters. For a received signature, even a
// rejected one, draw exactly the bytes and positions used by the verifier.
export function detailExample(sample:SigningSample|Walkthrough,trial?:SignProbe){
  if('sig' in sample){
    const {bound,inner,digest,randomizer:R,proof,message:text,edit}=sample
    const stateful=proof.kind==='stateful'
    return {inputs:{bound,inner,digest,R},text,edit,verify:true,siblings:stateful?proof.siblings.length:0,
      slot:stateful?proof.slot:undefined,mapping:stateful?proof:undefined}
  }
  const stateful=sample.path==='stateful'
  return {inputs:sample.inputs,text:sampleMessage,verify:false,edit:'none' as const,
    siblings:stateful?sample.proof.siblings.length:0,slot:stateful?sample.slot:undefined,
    mapping:stateful?signingTrial(sample,trial):undefined}
}
