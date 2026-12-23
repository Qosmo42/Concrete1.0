import { useEffect, useMemo, useState } from 'react'
import { isMessage, type Location } from './hashLesson.ts'
import { changeCharacter, original, sampleTrace, traceMessage, type Experiment, type MessageTrace } from './messageTrace.ts'
import type { SigningExamples, SigningSample } from './signing.ts'
import { useGrindSearch } from './useGrindSearch.ts'
import { hex } from './wots.ts'

type BoundField='prefix'|'mode'|'length'|'context'|'root'|'message'
type Comparison={inputs:MessageTrace['inputs'],label:string}
type Response={sample:SigningSample,edit:Experiment,trace?:MessageTrace,error?:boolean}

export function useMessageExperiment(samples:SigningExamples,at:Location,grinding:boolean) {
  const sf=at.scene==='message-sf'
  const sample=sf?samples.stateful[at.slot]:samples.stateless
  const [draft,edit]=useState(original)
  const [boundField,focusField]=useState<BoundField>()
  const [byte,focusByte]=useState(0)
  const [pair,focusPair]=useState(0)
  const [undo,save]=useState<string>()
  const [response,commit]=useState<Response>()
  const [comparison,compare]=useState<Comparison>()
  const fixed=useMemo(()=>sampleTrace(sample),[sample])
  const live=draft.text!==original.text||draft.bit!==undefined||draft.counter!==undefined||
    (!sf&&draft.random!==undefined)
  useEffect(()=>{
    if(!live)return
    const controller=new AbortController()
    const signal=controller.signal
    traceMessage(sample,sf?{...draft,random:undefined}:draft,signal).then(trace=>{
      if(!signal.aborted)commit({sample,edit:draft,trace})
    },()=>{
      if(!signal.aborted)commit({sample,edit:draft,error:true})
    })
    return ()=>controller.abort()
  },[draft,sample,sf,live])

  const recent=live&&response?.sample===sample?response:undefined
  const pending=live&&recent?.edit!==draft
  const error=!!recent?.error&&!pending
  const raw=recent?.trace??fixed
  // Isolate the action the reader just took. Changing a leaf keeps the
  // text, a fresh draw keeps M, and changing a received bit keeps the HMAC.
  const against=raw.edit.bit===undefined?comparison:undefined
  const search=useGrindSearch(sample,raw,grinding&&!pending&&!error)
  const {mapping}=search
  const trace=useMemo(()=>({...raw,mapping,reference:against?.inputs??raw.reference}),[raw,against,mapping])
  const baseline=raw.edit.bit!==undefined?'original R':against?.label??(sf?'“'+original.text+'”':'sample inputs')
  function compareInput(label?:string){
    compare(label&&!pending&&!error?{label,inputs:raw.inputs}:undefined)
  }
  const next=undo??changeCharacter(draft.text)
  function reset(){
    edit(original)
    compare(undefined)
    focusField(undefined)
    focusByte(0)
    focusPair(0)
    save(undefined)
    commit(undefined)
  }
  function move(to:Location){
    focusField(undefined)
    if(!isMessage(to.scene)) {
      if(draft!==original||comparison)reset()
    }else if(to.scene!==at.scene||to.slot!==at.slot) {
      compareInput(sf&&at.scene===to.scene?'leaf '+at.slot:undefined)
      edit(v=>v.bit===undefined&&v.counter===undefined?v:{...v,bit:undefined,counter:undefined})
    }
  }
  function message(text:string){
    compareInput()
    save(undefined)
    edit(v=>({text,random:v.random}))
  }
  function flipText(){
    if(next===undefined)return
    compareInput(undo===undefined?(draft.text===original.text?'“'+original.text+'”':'before flip'):undefined)
    save(undo===undefined?draft.text:undefined)
    edit(v=>({text:next,random:v.random}))
  }
  function randomness(fresh:boolean){
    compareInput(fresh?(draft.random?'last draw':'pk_seed'):undefined)
    const random=fresh?hex(crypto.getRandomValues(new Uint8Array(16))):undefined
    edit(v=>({text:v.text,random}))
  }
  function changeR(bit?:number){
    if(bit!==undefined)focusByte(Math.floor(bit/8))
    edit(v=>({...v,bit:v.bit===bit?undefined:bit,counter:undefined}))
  }
  function counter(value?:number){
    edit(v=>({...v,counter:value}))
  }
  return {sf,trace,search,draft,boundField,focusField,byte,focusByte,pair,focusPair,live,resettable:live||!!comparison,baseline,pending,error,reset,move,message,flipText,canFlip:next!==undefined,
    beforeFlip:undo,randomness,changeR,counter}
}
export type MessageExperiment=ReturnType<typeof useMessageExperiment>
