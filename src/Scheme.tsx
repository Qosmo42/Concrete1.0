import { FlowDetail, useFlowDetail } from './FlowDetail.tsx'
import type { DetailStart } from './flowDetail.ts'
import { ExampleShape } from './ExampleShape.tsx'
import { useExample } from './ExampleContext.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Header } from './Lesson.tsx'
import { useBipNames } from './BipNames.tsx'
import { DiagramControls, useDiagramPlayer } from './DiagramPlayer.tsx'
import { revealCalculation } from './revealCalculation.ts'
import { focusDetail } from './SigningNavigation.ts'
import { ProofView } from './SchemeFigures.tsx'
import { verificationHref, type VerificationRoute } from './VerificationNavigation.ts'
import { VerificationDiagram } from './VerificationDiagram.tsx'
import { VerificationReadout } from './VerificationReadout.tsx'
import { readID, verificationData, verificationPlan, verificationStep,
  type Inspection, type PickVerification, type VerifyFocus } from './verificationFlow.ts'
import type { FxTree } from './fxmss.ts'
import type { Walkthrough } from './walkthrough.ts'
import type { SigningPath } from './demoSignatures.ts'
import { byteSize, type SigningView } from './signing.ts'
import { signBlock, xmssWords } from './signingFlow.ts'
import './signing.css'
import './keyLesson.css'
import './keyFlow.css'
import './signingFlow.css'
import './signingReadout.css'
import './signingResponsive.css'
import './scheme.css'

type Props={tree:FxTree, route:VerificationRoute, samples:Record<SigningPath,Walkthrough>}
const duration=(n:number)=>n<2?3800:n<6?4400:5100
const initialWords={'wots-c':1,fxmss:0,fors:0,hypertree:0}

export function Scheme({tree,samples,route}:Props){
  const {path,slot,edit,view,value}=route
  const {setSlot}=useExample()
  const {toggle}=useBipNames()
  const trace=samples[path]
  const data=useMemo(()=>verificationData(tree,trace),[tree,trace])
  const {sf,stopped}=data
  const plan=verificationPlan(trace)
  const labels=plan.map(s=>s.label)
  const p=useDiagramPlayer(plan.length-1,duration,edit==='none'?0:plan.length-1)
  const [words,remember]=useState(initialWords) // One independent selection per proof component.
  const [manual,setManual]=useState<Pick<Inspection,'focus'|'probe'|'byte'>>()
  const [hover,preview]=useState<VerifyFocus>()
  const [tracing,setTracing]=useState(edit!=='none')
  const previous=useRef({route,plan,shape:tree.shape})
  const returnTo=useRef<Inspection|undefined>(undefined)
  const finishing=useRef(false)
  const a=signBlock(sf,false),b=signBlock(sf,true)
  const expanded=view&&!stopped
  const stop=plan[Math.min(p.step,p.end)]
  const choice=manual?.focus??stop.focus
  // A route switch may replace all proof values in a single render.
  // Never read the other path's field number, even for that first frame.
  const field=readID(choice)
  const focus=field&&!data.fields.some(f=>f.id===field)?'signature':
    stopped&&['first','combine','second','expected','rebuilt'].includes(choice)?'compare':choice
  const detail=useFlowDetail(p.root,focus,view)
  const first=sf&&focus!=='read-wots'?Math.max(1,words[a]):words[a]
  const selected=!manual&&stop.level!==undefined?stop.level*(sf?1:xmssWords):words[b]
  const second=trace.proof.kind==='stateful'?Math.min(selected,trace.proof.siblings.length-1):selected
  const current:Inspection={focus,first,second,probe:manual?.probe,byte:manual?.byte}
  const step=verificationStep(plan,focus,second,sf)

  function clear(){
    p.pause()
    setTracing(false)
    preview(undefined)
  }
  const move:PickVerification=(id,word,probe)=>{
    const primary=id==='first'||id==='read-wots'||id==='read-fors'
    const tail=id==='second'||id==='read-auth'||id==='read-hypertree'
    const ordinal=tail?(word??second):second
    if(primary||tail){
      const index=primary?word??first:ordinal
      remember(old=>({...old,[primary?a:b]:index}))
    }
    setManual({focus:id,probe,byte:id==='compare'?word:undefined})
    setTracing(id!=='inputs')
    preview(undefined)
    p.jump(verificationStep(plan,id,ordinal,sf))
  }
  const pick:PickVerification=(...args)=>{
    move(...args)
    if(!detail.changing(args[0]))revealCalculation(p.root.current)
  }
  function openDiagram(start?:DetailStart){
    if(start)move(start)
    else move(focus,undefined,current.probe)
    detail.expand()
  }
  function jump(n:number){
    const next=plan[Math.max(0,Math.min(n,p.end))]
    pick(next.focus,next.level===undefined?undefined:next.level*(sf?1:xmssWords))
  }
  function play(){
    detail.close()
    preview(undefined)
    setManual(undefined)
    setTracing(true)
    p.play()
  }
  function navigate(next:Partial<VerificationRoute>){
    p.pause()
    preview(undefined)
    const dest=verificationHref({path,slot,edit,...next})
    if(location.hash===dest)return
    // In the first lesson, changing the amount is the exercise itself. Keep
    // edits in this visit so Back still returns to the reader's lesson.
    if(next.edit!==undefined&&history.state?.learnPractice?.chapter==='signatures')setSlot(slot,dest)
    else location.hash=dest
  }
  function visit(block:SigningView,n?:number){
    if(stopped)return
    if(!view)returnTo.current=current
    navigate({view:block,value:n})
  }
  function reset(){
    remember(initialWords)
    move('inputs')
    navigate({edit:'none'})
  }

  useLayoutEffect(()=>{
    const {route:before,plan:priorPlan,shape}=previous.current
    previous.current={route,plan,shape:tree.shape}
    p.pause()
    preview(undefined)
    if(view){
      if(stopped){
        location.replace(verificationHref({path,slot,edit}))
        return
      }
      focusDetail(view)
      return
    }
    if(before.view){
      const origin=returnTo.current
      returnTo.current=undefined
      const same=before.path===path&&before.edit===edit&&before.slot===slot
      const id=finishing.current||stopped?'compare':!same?'inputs':origin?.focus??
        (before.view==='wots-c'&&before.value===0?'positions':before.view===a?'first':'second')
      const ordinal=id==='compare'?origin?.byte:origin?id==='first'?origin.first:origin.second:before.value
      move(id,ordinal,origin?.probe??(!origin&&id==='second'&&!sf&&ordinal!==undefined?'piece':undefined))
      finishing.current=false
      const target=p.root.current?.querySelector<HTMLElement>('button[data-sign-port="'+id+'"],[data-sign-port="'+id+'"] .sn-label')
      target?.focus({preventScroll:true})
      p.root.current?.querySelector('.sn-detail,.sn-diagram')?.scrollIntoView({block:'nearest'})
    } else if(before.edit!==edit){
      move(edit==='none'&&focus==='inputs'?'inputs':'compare')
      revealCalculation(p.root.current)
    } else if(before.path!==path||before.slot!==slot||shape!==tree.shape){
      // During automatic playback the same step number can mean a sibling,
      // a layer or the final comparison. Carry the operation across instead.
      const played=manual?undefined:priorPlan[p.step]
      const sibling=played?.level!==undefined&&before.path===path&&trace.proof.kind==='stateful'
        ? Math.min(played.level,trace.proof.siblings.length-1) : second
      const id=played?.focus??focus
      const target=stopped&&['first','combine','second'].includes(id)?'compare':id
      move(target,target==='second'?sibling:target==='compare'&&!stopped?manual?.byte:undefined)
    }
  },[view,value,path,slot,edit,tree.shape])
  useEffect(()=>{
    if(expanded)return
    function shortcut(e:KeyboardEvent){
      if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
        e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement||
        document.querySelector('dialog[open],.block-menu'))return
      if(e.key==='Escape'&&!e.repeat){
        if(detail.step)detail.close()
        else if(current.probe!==undefined||current.byte!==undefined)pick(focus)
        else clear()
      }else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        e.preventDefault()
        jump(step+(e.key==='ArrowLeft'?-1:1))
      }else if(e.key===' '&&!e.repeat&&e.target===document.body){
        e.preventDefault()
        play()
      }
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  })
  const origin=returnTo.current
  if(expanded)return <ProofView key={[path,slot,edit,view,value].join('/')} tree={tree} trace={trace}
    position={typeof origin?.probe==='number'&&value===(sf?origin.first:origin.second)?origin.probe:undefined}
    layer={origin?.focus==='second'&&!sf?Math.floor(origin.second/xmssWords):undefined}
    route={route} view={view} back={()=>navigate({})} visit={visit}
    finish={()=>{finishing.current=true;navigate({})}}/>
  const state={...current,data,pick,preview,tracing:tracing&&focus!=='inputs'}
  return <>
    <Header page="verification" pause={p.pause} path={path} verificationSlot={slot}/>
    <main className="kp-lesson sn-lesson vr-lesson">
      <div className="kp-heading">
        <h1>Verification</h1>
        <div className="sn-paths" role="group" aria-label="Verification path">
          {(['stateful','stateless'] as const).map(id=><button key={id} aria-pressed={path===id}
            aria-label={id==='stateful'?'Stateful path':'Stateless path'} onClick={()=>navigate({path:id})}>
            {id==='stateful'?'Stateful':'Stateless'} <small>{byteSize(samples[id].sig.length)}</small>
          </button>)}
        </div>
        <ExampleShape pause={()=>{p.pause();preview(undefined)}}/>
        {toggle}
      </div>
      <div className="sn-flow" ref={p.root} data-path={path} data-playing={p.playing} data-stopped={stopped}>
        {detail.step?<FlowDetail {...state} sample={trace} step={detail.step} binding={detail.binding} close={detail.close} visit={visit}
          locateCounter={()=>pick('read-wots',0)} locateR={()=>pick('read-R')} combine={()=>pick('combine')} finish={()=>pick('compare')}/>:
          <VerificationDiagram {...state} selectStage={move} openDiagram={openDiagram} clear={clear} mark={p.playing?focus:hover??focus} change={edit=>navigate({edit})}/>}
        <VerificationReadout {...state} {...{labels,jump,visit,step}} detailed={!!detail.step} expand={openDiagram}
          binding={focus==='bound'?detail.binding:undefined} playing={p.playing} pause={p.pause}
          select={slot=>navigate({slot})} restore={()=>navigate({edit:'none'})}/>
        <DiagramControls player={{...p,step,jump,play}} labels={labels} label="Step through verification" reset={reset}
          stage={i=><><b title={labels[i]}>{plan[i].short}</b><em title={labels[i]}>{i+1}</em></>}
          resetLabel="Reset verification" slider="Verification progress" buttonName={i=>labels[i]}/>
      </div>
    </main>
  </>
}
