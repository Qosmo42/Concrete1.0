import { useExample } from './ExampleContext.ts'
import { useEffect, useMemo, useState } from 'react'
import { useBipNames } from './BipNames.tsx'
import { Icon } from './Icons.tsx'
import { Header } from './Lesson.tsx'
import { Playback, useProofPlayer } from './ProofPlayer.tsx'
import { RootCalculation } from './RootCalculation.tsx'
import { RootFigure } from './RootFigure.tsx'
import { rootPath } from './rootPath.ts'
import { useTopKey } from './useTopKey.ts'
import { publicKeyFields } from './generationPlan.ts'
import type { FxTree, Shape } from './fxmss.ts'
import './rootLesson.css'

type Props={
  topLeaf?:number, tree:FxTree, back:()=>void,
  choose:(shape:Shape)=>void, assemble:()=>void
}

export function RootLesson({tree,topLeaf,back,choose,assemble}:Props){
  const top=topLeaf!==undefined
  const {toggle}=useBipNames()
  const {slot:fxSlot,setSlot}=useExample()
  const [topSlot,pickTop]=useState(topLeaf??0)
  const slot=top?topSlot:fxSlot
  const pick=top?pickTop:setSlot
  const [chain,track]=useState(0)
  const [input,setInput]=useState<number|null>(null)
  const [tracing,trace]=useState(false)
  const choice={selected:input,select:(next:number|null)=>{
    if(next!==null)trace(true)
    setInput(next)
  }}
  const topic=input!==null&&input<3?input:undefined
  const [expanded,show]=useState(false)
  const path=useMemo(()=>rootPath(tree,top,slot),[tree,top,slot])
  const data=useTopKey(top?publicKeyFields(tree)[1].value:undefined,slot)
  const {steps}=path
  const p=useProofPlayer(steps,steps.first)
  const {frame,playing}=p
  const pause=()=>p.setPlaying(false)
  function jump(n:number,instant=false){
    pause()
    trace(n>0)
    setInput(null)
    p.setFrame(Math.max(0,Math.min(steps.end,n)),instant)
  }
  function inspect(n:number,i=chain,part?:number){
    jump(n)
    track(i)
    // Keep ADRS open when crossing into a new hash so the byte layout
    // follows the selected operation. A seed click targets the PRF.
    if(part===undefined){
      if(input===1&&(frame!==n||i!==chain))setInput(1)
      return
    }
    if(frame===n&&input===part)return
    setInput(part)
    requestAnimationFrame(()=>{
      const section=document.querySelector<HTMLElement>('.rt-calculation .hash-explanation')
      if(section&&!section.hidden)section.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    })
  }
  function select(next:number,depth?:number){
    const nextPath=rootPath(tree,top,next)
    pick(next)
    pause()
    trace(true)
    if(depth!==undefined&&input!==1)setInput(null)
    const target=depth!==undefined?nextPath.steps.end-depth
      :frame===steps.end?nextPath.steps.end:Math.min(frame,nextPath.steps.end)
    p.setFrame(target,true)
  }
  function shape(next:Shape){
    choose(next)
    jump(steps.first)
    if(input===1)setInput(1)
  }
  function expand(next:boolean){
    pause()
    show(next)
  }
  function play(){
    trace(true)
    setInput(null)
    p.togglePlay()
  }
  function clear(){
    pause()
    trace(false)
  }
  function reset(){
    pick(topLeaf??0)
    track(0)
    show(false)
    jump(0,true)
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||
        e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||
        document.querySelector('dialog[open],.block-menu'))return
      if(e.key==='Escape'&&!e.repeat){
        e.preventDefault()
        if(expanded)expand(false)
        else if(tracing)clear()
        else back()
      }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault()
        jump(frame+(e.key==='ArrowRight'?1:-1))
      }else if(e.key===' '&&!e.repeat&&e.target===document.body){
        e.preventDefault()
        play()
      }
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  })
  const stepText=frame===0?'Two seeds and a chain address':frame===steps.first?'PRF, chain '+chain
    :frame<=steps.tips?'Chain '+chain+', position '+(frame-steps.first)
    :frame===steps.leaf?'Hash '+path.chains+' tips into leaf '+slot
    :frame===steps.end?path.name+' root':'Pair '+(frame-steps.leaf)+' of '+path.depth
  return <>
    <Header page="key-generation" path={top?'stateless':'stateful'} pause={pause}/>
    <main className="kp-branch rt-lesson">
      <div className="kp-heading">
        <h1>{path.name}</h1>
        <p>{path.leaves} {path.scheme} keys form the <strong>{top?'stateless':'stateful'} root</strong>. {top
          ? <>The sample signature uses <a className="lesson-link" href="#wots-tw">leaf {topLeaf}</a>.</>
          : <>Each leaf holds one public key.</>}</p>
        {toggle}
        <button className="kp-back" onClick={back}><Icon name="left" size={15}/>Key generation</button>
      </div>
      <div ref={p.graph} className="rt-body">
        <RootFigure {...{path,frame,chain,topic,expanded,expand,inspect,select,choose:shape,assemble,tracing,clear}}/>
        {top&&data.failed&&<p role="alert">The local tree check failed. Reload the lesson to retry.</p>}
        <Playback compact tw={top} steps={steps} stepText={stepText} frame={frame} playing={playing}
          jump={jump} speed={p.speed} setSpeed={p.setSpeed} play={play} reset={reset}/>
      </div>
      <RootCalculation {...{path,data,frame,chain,choice,playing,pause}}/>
    </main>
  </>
}
