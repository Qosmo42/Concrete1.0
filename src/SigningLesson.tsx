import { FlowDetail, useFlowDetail } from './FlowDetail.tsx'
import type { DetailStart } from './flowDetail.ts'
import { ExampleShape } from './ExampleShape.tsx'
import { useExample } from './ExampleContext.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Header } from './Lesson.tsx'
import { useBipNames } from './BipNames.tsx'
import { DiagramControls, useDiagramPlayer } from './DiagramPlayer.tsx'
import { revealCalculation } from './revealCalculation.ts'
import { focusDetail, SigningCounter } from './SigningNavigation.ts'
import { SigningBlock } from './SigningBlock.tsx'
import { SigningDiagram } from './SigningDiagram.tsx'
import { SigningReadout } from './SigningReadout.tsx'
import { keyLayout } from './generationPlan.ts'
import type { FxTree } from './fxmss.ts'
import { signingHref, signingPath, byteSize, type SigningExamples, type SigningView, type StateCounter } from './signing.ts'
import { signLabels, signSteps, stepFor, type SignFocus, type SignProbe } from './signingFlow.ts'
import './signing.css'
import './keyLesson.css'
import './keyFlow.css'
import './signingFlow.css'
import './signingReadout.css'
import './signingResponsive.css'

const duration=(i:number)=>[3800,4400,4200,4600,4300,4200,5200,5200,5200,5000][i]
type Props={tree:FxTree,examples:SigningExamples,counter:StateCounter,view?:SigningView,value?:number}
export function SigningLesson(props:Props) {
  return <SigningCounter.Provider value={props.counter}><SigningPage {...props}/></SigningCounter.Provider>
}

function SigningPage({tree,examples,counter,view,value}:Props){
  const {toggle}=useBipNames()
  const sf=signingPath(counter)==='stateful'
  const sample=sf?examples.stateful[counter!]:examples.stateless
  // Browser Back from an optional lesson should return to the same
  // calculation and to its original level of detail.
  const saved=!view&&typeof history!=='undefined'?signSteps.indexOf(history.state?.signingStep):-1
  const p=useDiagramPlayer(signSteps.length-1,duration,Math.max(0,saved))
  const {slot:lastLeaf}=useExample()
  const [fallback,reason]=useState<StateCounter>(null)
  const [manual,setManual]=useState<SignFocus>()
  const [hover,preview]=useState<SignFocus>()
  const [tracing,trace]=useState(saved>0)
  const [probe,inspect]=useState<SignProbe>()
  const [words,choose]=useState(()=>({
    'wots-c':0,fxmss:0,fors:0,hypertree:0,...(view&&value!==undefined?{[view]:value}:{})
  }))
  const first=sf?'wots-c':'fors',second=sf?'fxmss':'hypertree'
  const chosen=manual??signSteps[p.step]
  const focus=chosen.startsWith('send-')&&!sample.fields.some(f=>'send-'+f.id===chosen)?'signature':chosen
  const detail=useFlowDetail(p.root,focus,view,saved>0&&history.state?.signingDetail===true)
  const labels=signLabels(sample)
  const shortLabels=['Inputs','State','Bind','R','Inner','Digest',sf?'Grind':'Split',sf?'WOTS+C':'FORS',sf?'FXMSS':'Layers','Pack']
  const previous=useRef({view,value,counter})
  const finishing=useRef(false)
  const home=()=>{location.hash=signingHref(counter)}
  const visit=(v:SigningView,n?:number)=>{
    p.pause()
    preview(undefined)
    window.scrollTo({top:0,behavior:'instant'})
    location.hash=signingHref(counter,v,n)
  }
  function clear(){
    p.pause()
    trace(false)
    preview(undefined)
  }
  function move(id:SignFocus,n?:number,detail?:SignProbe){
    inspect(detail)
    trace(id!=='inputs')
    preview(undefined)
    setManual(id)
    p.jump(signSteps.indexOf(stepFor(id)))
    if(id==='first'&&sf&&n===undefined&&words['wots-c']===0){
      choose(current=>({...current,'wots-c':1}))
    } else if(n!==undefined&&['first','second','send-wots','send-auth','send-fors','send-hypertree'].includes(id)){
      const isSecond=id==='second'||id==='send-auth'||id==='send-hypertree'
      choose(current=>({...current,[isSecond?second:first]:n}))
    }
  }
  function pick(id:SignFocus,n?:number,probe?:SignProbe){
    move(id,n,probe)
    if(!detail.changing(id))revealCalculation(p.root.current)
  }
  function openDiagram(start?:DetailStart){
    if(start)move(start)
    else move(focus,undefined,probe)
    detail.expand()
  }
  function jump(n:number){
    pick(signSteps[Math.max(0,Math.min(n,p.end))])
  }
  function play(){
    detail.close()
    inspect(undefined)
    setManual(undefined)
    preview(undefined)
    trace(true)
    p.play()
  }
  function setPath(n:StateCounter){
    if(n===counter)return
    p.pause()
    inspect(undefined)
    preview(undefined)
    // Preserve the corresponding stage when comparing the two paths.
    // Output fields have a different layout, so return to the whole packet.
    if(focus.startsWith('send-')&&focus!=='send-R')setManual('signature')
    location.hash=signingHref(n)
  }
  function select(n:StateCounter){
    // Choosing an example at Inputs leaves the reservation as the next step.
    pick(stepFor(focus)==='inputs'&&signingPath(n)==='stateful'?'inputs':'counter')
    location.hash=signingHref(n)
  }
  function closeDetail(){
    // The overview shows the actual signature, never a rejected trial.
    if(focus==='positions')inspect(undefined)
    detail.close()
  }
  function reset(){
    choose({'wots-c':0,fxmss:0,fors:0,hypertree:0})
    reason(null)
    jump(0)
    location.hash=signingHref(0)
  }

  useLayoutEffect(()=>{
    if(!sf)reason(counter)
    const origin=previous.current
    previous.current={view,value,counter}
    if(view===origin.view)return
    p.pause()
    preview(undefined)
    if(view){
      if(view!=='wots-c'||!value)window.scrollTo({top:0,behavior:'instant'})
      focusDetail(view)
      return
    }
    // Going Back may land on a different path. A FORS ordinal, for
    // example, cannot index a sibling outside this authentication path.
    const samePath=origin.view===first||origin.view===second
    const resume=detail.step&&origin.counter===counter
    const id=finishing.current?'signature':!samePath?'inputs':resume?focus:
      origin.view==='wots-c'&&origin.value===0?'positions':origin.view===first?'first':'second'
    if(finishing.current||focus!==id){
      const ordinal=finishing.current||!samePath?undefined:origin.value
      move(id,ordinal,!sf&&ordinal!==undefined?'piece':undefined)
    }
    finishing.current=false
    const target=p.root.current?.querySelector<HTMLElement>(id==='inputs'?'.kf-heading':
      '[data-sign-port="'+id+'"] .sn-label,button[data-sign-port="'+id+'"]')
    target?.focus({preventScroll:true})
    p.root.current?.querySelector('.sn-detail,.sn-diagram')?.scrollIntoView({block:'nearest'})
  },[counter,view,value])
  useEffect(()=>{
    if(view)return
    function shortcut(e:KeyboardEvent){
      if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
        e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement||
        document.querySelector('dialog[open],.block-menu'))return
      if(e.key==='Escape'&&!e.repeat){
        if(detail.step)closeDetail()
        else if(probe!==undefined)inspect(undefined)
        else clear()
      }
      else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        e.preventDefault()
        jump(p.step+(e.key==='ArrowLeft'?-1:1))
      } else if(e.key===' '&&!e.repeat&&e.target===document.body){
        e.preventDefault()
        play()
      }
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  })
  if(view)return <SigningBlock key={view+String(counter)+'-'+value} {...{tree,sample,view,value,visit}}
    back={home} finish={()=>{finishing.current=true;home()}}/>
  const state={sample,counter,secret:keyLayout(tree).secret,focus,pick,preview,probe,
    first:sf&&focus!=='send-wots'?Math.max(1,words[first]):words[first],second:sample.path==='stateful'?Math.min(words[second],sample.proof.siblings.length-1):words[second],tracing:tracing&&focus!=='inputs'}
  return <>
    <Header page="signing" path={sample.path} pause={p.pause} verificationSlot={lastLeaf}/>
    <main className="kp-lesson sn-lesson">
      <div className="kp-heading">
        <h1>Signing</h1>
        <div className="sn-paths" role="group" aria-label="Signing path">
          <button aria-label="Stateful path" aria-pressed={sf} onClick={()=>setPath(lastLeaf)}>
            Stateful <small>{byteSize(examples.stateful[lastLeaf].bytes.length)}</small>
          </button>
          <button aria-label="Stateless path" aria-pressed={!sf} onClick={()=>setPath(fallback)}>
            Stateless <small>{byteSize(examples.stateless.bytes.length)}</small>
          </button>
        </div>
        <ExampleShape pause={()=>{p.pause();inspect(undefined);preview(undefined)}}/>
        {toggle}
      </div>
      <div ref={p.root} className="sn-flow" data-playing={p.playing} data-path={sample.path}>
        {detail.step?<FlowDetail {...state} step={detail.step} binding={detail.binding} trial={probe} close={closeDetail} visit={visit}
          tryCounter={value=>move('positions',undefined,value)} locateR={()=>pick('send-R')} finish={()=>pick('signature')}/>:
          <SigningDiagram {...state} selectStage={move} openDiagram={openDiagram} mark={p.playing?focus:hover??focus} {...{select,clear}}/>}
        <SigningReadout {...state} {...{labels,jump,visit}} detailed={!!detail.step} expand={openDiagram}
          binding={focus==='bound'?detail.binding:undefined} playing={p.playing} pause={p.pause} step={p.step}/>
        <DiagramControls player={{...p,jump,play}} labels={labels} label="Step through signing" reset={reset}
          stage={i=><><b title={labels[i]}>{shortLabels[i]}</b><em title={labels[i]}>{i+1}</em></>}
          resetLabel="Reset signing" slider="Signing progress" buttonName={i=>labels[i]}/>
      </div>
    </main>
  </>
}
