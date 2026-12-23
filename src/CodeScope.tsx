import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import type { AddressKind } from './AddressView.tsx'
import type { Segment } from './addressGuide.ts'
import { addressSteps, type CodeStep } from './bipSteps.ts'

// Each calculation owns one optional source view. Following an input changes
// the selection, but opening the source is always the reader's choice.
type Input='hash'|{kind:AddressKind,part?:Segment}|undefined
const Selected=createContext<Input>(undefined)
const Select=createContext<((value:Input)=>void)|undefined>(undefined)

export function CodeScope({children}:{children:ReactNode}){
  const [input,select]=useState<Input>()
  return <Select.Provider value={select}>
    <Selected.Provider value={input}>{children}</Selected.Provider>
  </Select.Provider>
}

export function useCodeInput(kind:AddressKind|'hash'|undefined,part?:Segment){
  const select=useContext(Select)
  useLayoutEffect(()=>{
    if(!kind||!select)return
    select(kind==='hash'?kind:{kind,part})
    return ()=>select(undefined)
  },[kind,part,select])
}

const functions=new Set(['PRF','F','H','T_sl','T_sf','T_k','H_grind'])
export function useCodeSteps(steps:CodeStep[]){
  const input=useContext(Selected)
  if(!input)return steps
  if(input==='hash'){
    const call=steps.find(s=>functions.has(s.id))
    return call?[call,...steps.filter(s=>s!==call)]:steps
  }
  return [...addressSteps(input.kind,input.part),...steps.filter(s=>s.id!==input.kind&&s.id!=='pack')]
}
