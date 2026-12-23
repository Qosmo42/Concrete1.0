import { useEffect, useMemo, useState } from 'react'
import { grindAttempts, type Attempt, type MessageTrace } from './messageTrace.ts'
import type { SigningSample } from './signing.ts'

type History={source:MessageTrace,attempts?:Attempt[],failed?:boolean}
type Cursor={source:MessageTrace,counter:number,phase:'picked'|'running'|'paused'}

// A replay is a lens on the real counter search. It never changes the
// selected counter in the message diagram or the signature under review.
export function useGrindSearch(sample:SigningSample,source:MessageTrace,active:boolean) {
  const [history,save]=useState<History>()
  const [cursor,point]=useState<Cursor>()
  const canSearch=active&&sample.path==='stateful'&&source.edit.bit===undefined
  const cache=history?.source===source?history:undefined
  const attempts=canSearch?source.attempts??cache?.attempts:undefined
  useEffect(()=>{point(undefined)},[canSearch,source])
  useEffect(()=>{
    if(!canSearch||attempts)return
    const controller=new AbortController()
    const {signal}=controller
    grindAttempts(sample,source.values.digest,signal).then(attempts=>{
      if(!signal.aborted)save({source,attempts})
    },()=>{
      if(!signal.aborted)save({source,failed:true})
    })
    return ()=>controller.abort()
  },[canSearch,source,sample,attempts])

  const position=attempts&&cursor?.source===source?cursor:undefined
  const current=position?.counter??source.mapping?.counter??0
  const match=source.mapping?.match??0
  const running=position?.phase==='running'
  const paused=position?.phase==='paused'
  const stepOnly=canSearch&&window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const mapping=useMemo(()=>attempts?.[current]?
    {...attempts[current],counter:current,match}:source.mapping,
    [attempts,current,match,source])
  function pause(){
    point(last=>last?.phase==='running'?{...last,phase:'paused'}:last)
  }
  function select(counter:number){
    if(attempts?.[counter])point({source,counter,phase:'picked'})
  }
  function play(){
    if(running)return pause()
    if(!attempts||!match)return
    if(stepOnly)return select(current>=match?0:current+1)
    point({source,counter:paused?current:0,phase:'running'})
  }
  useEffect(()=>{
    if(!running)return
    // Give the first and last misses time to read. No animation starts
    // on entry, and changing inputs invalidates both the timer and cursor.
    const delay=current<2||current===match-1?610:Math.min(390,Math.max(48,3650/match))
    const id=window.setTimeout(()=>{
      point(last=>{
        if(last?.phase!=='running'||last.source!==source||last.counter!==current)return last
        return {source,counter:current+1,phase:current+1<match?'running':'picked'}
      })
    },delay)
    const hide=()=>{if(document.hidden)pause()}
    document.addEventListener('visibilitychange',hide)
    return ()=>{
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange',hide)
    }
  },[running,source,match,current])
  return {attempts,mapping,running,paused,stepOnly,pause,select,play,failed:canSearch&&cache?.failed}
}
