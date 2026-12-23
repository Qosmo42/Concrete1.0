import { createContext, useContext, useLayoutEffect, useState } from 'react'
import { LEAVES } from '../merkle.ts'
import { signingPath, type StateCounter } from '../signing.ts'
import { firstWalk } from './course.ts'

type Choices=Record<string,unknown>
const saved=():Choices|undefined=>history.state?.learn

// Following a chapter link carries the experiments forward. Browser history
// restores the snapshot for that particular visit, including inherited values.
export function useChapter(index:string){
  const [visit,set]=useState(()=>({index,choices:saved()??{}}))
  if(visit.index!==index)set({index,choices:saved()??visit.choices})

  useLayoutEffect(()=>{
    history.replaceState({...history.state,learn:visit.choices},'')
  },[visit])

  function change(field:string,next:unknown){
    set(prev=>({...prev,choices:{...prev.choices,[field]:next}}))
  }
  return {choices:visit.choices,change}
}

export const ChapterContext=createContext<ReturnType<typeof useChapter>|null>(null)

export function useDemo<T>(field:string,initial:T){
  const {choices,change}=useContext(ChapterContext)!
  const value=Object.hasOwn(choices,field)?choices[field] as T:initial
  return [value,(next:T)=>change(field,next)] as const
}

// The comparison and both detailed walks use the same three examples.
// The counter simulation can advance further, but the sample signature
// with a counter always uses the first key.
export function useScenario(){
  const [walk,updateWalk]=useDemo('walk',firstWalk)
  const counter=walk.path==='stateful'?0:walk.exhausted?LEAVES:null
  function changeScenario(next:StateCounter){
    const path=signingPath(next)
    updateWalk({path,changed:false,exhausted:next!==null&&path==='stateless'})
  }
  return {walk,updateWalk,counter,changeScenario}
}

// Wait for the newly opened content to take its place. Keep the diagram
// still if the panel already fits, including when returning from practice.
export function revealPanel(id:string){
  requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'nearest'}))
}

export function useDisclosure(field:string,id:string){
  const [open,save]=useDemo(field,false)
  return [open,()=>{
    save(!open)
    if(!open)revealPanel(id)
  }] as const
}
