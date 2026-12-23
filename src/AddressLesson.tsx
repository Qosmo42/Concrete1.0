import { hex } from './hashBytes.ts'
import { useExample } from './ExampleContext.ts'
import { Header } from './Lesson.tsx'
import { BlockMark } from './Blocks.tsx'
import { usePauseOnBrowse } from './WalkthroughControls.tsx'
import { BoundMessage, MessageOutput, PositionBytes, RandomizerBytes } from './MessageBytes.tsx'
import { GrindingDiagram, GrindOutcome } from './GrindingDiagram.tsx'
import { MessageControls, MessageGraph } from './MessageGraph.tsx'
import { useMessageExperiment } from './useMessageExperiment.ts'
import { FunctionFamilies } from './FunctionFamilies.tsx'
import { isRoleInput } from './hashFamilies.ts'
import { BipCode } from './BipCode.tsx'
import { hashSteps, processSteps } from './bipSteps.ts'
import { DigestSplit, FormulaLink } from './FormulaLink.tsx'
import { useEffect, type ReactNode, useMemo, useRef, useState } from 'react'
import { landmarks, nextHash, pathLeaf, sourceOf } from './addressFlow.ts'
import { AddressGraph } from './AddressGraph.tsx'
import { DigestMap, DigestSource } from './DigestMap.tsx'
import type { Destination } from './digest.ts'
import { locate, neighbor } from './addressNavigation.ts'
import type { AddressKind } from './AddressView.tsx'
import { AddressStrip, type Comparison } from './AddressFields.tsx'
import { addressFields, sourceLabel, traceOperand, visitKind, type Segment } from './addressGuide.ts'
import { Icon } from './Icons.tsx'
import {
  callAt, changedBytes, evaluate, expandHmac, isMessage, keyBoundary, start as defaultStart, visit, visitFunction, withInput,
  type Calculation, type FunctionName, type Location, type Scene, type Term,
} from './hashLesson.ts'
import type { SigningExamples } from './signing.ts'
import './addressLesson.css'

const scenes:Record<Exclude<Scene,'message-sl'>,string>={
  'wots-c':'WOTS+C', 'wots-tw':'WOTS-TW', fors:'FORS', 'message-sf':'Message',
}
const treeFields=new Set<Segment['field']>(['Height','Index','Depth','Shape','Layer','Tree','Key'])
// Equation choices are operand indices, -1 for the result, or the function itself.
const familyChoice=-2

type Selection = {choice?:number,toggle:(n:number)=>void}
function Operand({term,follow,index,setIndex}:{term:Term,follow?:()=>void,index:number,setIndex:(i:number)=>void}){
  const size=term.bytes.length/2
  const count=size/16
  return <div className="ah-detail">
    <div className="ah-detail-top">
      <strong>{term.label} · {size} B</strong>
      <span>{term.explanation}</span>
      {follow&&<button className="ah-follow" onClick={follow}><Icon name="left" size={14}/>See how it was made</button>}
    </div>
    {term.group?<div className="ah-words">
      <div className="ah-changer">
        <button disabled={!index} aria-label="Previous value" onClick={()=>setIndex(index-1)}><Icon name="left" size={15}/></button>
        <label className="ah-select">{term.group} {index} <Icon name="down" size={14}/>
          <select aria-label={'Choose '+term.group.toLowerCase()} value={index} onChange={e=>setIndex(Number(e.target.value))}>
            {Array.from({length:count},(_,i)=><option key={i} value={i}>{term.group} {i}</option>)}
          </select>
        </label>
        <button disabled={index===count-1} aria-label="Next value" onClick={()=>setIndex(index+1)}><Icon name="right" size={15}/></button>
      </div>
      <code>{term.bytes.slice(32*index,32*(index+1))}</code>
    </div>:<code>{term.bytes.match(/../g)?.join(' ')}</code>}
  </div>
}

function HmacSteps({call}:{call:Calculation}){
  const [result,setResult]=useState<{call:Calculation,steps:Awaited<ReturnType<typeof expandHmac>>}>()
  useEffect(()=>{
    let stale=false
    expandHmac(call).then(steps=>{if(!stale)setResult({call,steps})},()=>{if(!stale)setResult(undefined)})
    return ()=>{stale=true}
  },[call])
  const inner=result?.call===call?result.steps.inner:undefined
  const dataLength=call.terms.slice(keyBoundary(call)).reduce((n,t)=>n+t.bytes.length/2,0)
  return <div className="ah-hmac">
    <p>{call.name==='PRF_msg_sl'?'Add 48 zero bytes to sk_prf to make the 64-byte key K.':'The key K already has 64 bytes.'} XOR each byte of K with the hex value shown.</p>
    <code>inner = SHA-256((K ⊕ 0x36) ∥ data) <span>· {dataLength} B of data</span></code>
    <code className="ah-inner">{inner??'…'}</code>
    <code>outer = SHA-256((K ⊕ 0x5c) ∥ inner)</code>
  </div>
}

function Equation({at,call,before,choice,toggle,children,follow,advance,setWord,operandView,receivedEdit,resultView,reveal,compact}:{
  reveal:boolean,compact:boolean
  at:Location,call:Calculation,before?:Comparison,children:ReactNode,operandView?:ReactNode,receivedEdit?:boolean,resultView?:(full?:string)=>ReactNode,follow?:()=>void,advance?:{label:string,run:()=>void},setWord:(i:number)=>void
}&Selection){
  const [digest,setDigest]=useState<{call:Calculation,bytes:string}>()
  const box=useRef<HTMLElement>(null)
  const full=call===digest?.call?digest.bytes:undefined
  const needHash=!compact||choice===-1
  useEffect(()=>{
    if(!needHash)return
    let stale=false
    evaluate(call).then(bytes=>{if(!stale)setDigest({call,bytes})},()=>{if(!stale)setDigest({call,bytes:''})})
    return ()=>{stale=true}
  },[call,needHash])
  const hash=call.hmac?'HMAC-SHA256':'SHA-256'
  useEffect(()=>{
    if(reveal&&choice!==undefined)box.current?.scrollIntoView({block:'nearest'})
  },[choice,reveal])
  const length=call.result?.length??32
  const crop=length===32
  const keyEnd=keyBoundary(call)
  const input=call.terms.reduce((n,t)=>n+t.bytes.length/2,0)
  const focus=choice??(call.address&&!compact?2:undefined)
  const operand=choice!==undefined&&choice>=0?call.terms[choice]:undefined
  const result=full?.slice(0,length)
  const output=sourceLabel(at,call)
  const terms=call.terms.map(({label},i)=><span key={i} className="ah-term">
    {i>0&&<span className="ah-symbol" title={i===keyEnd?'Separate HMAC key from data':'Concatenate the bytes'}>{i===keyEnd?',':'∥'}</span>}
    <button aria-pressed={focus===i} aria-controls="ah-ingredient" data-anchor={focus===i}
      data-key-term={choice===familyChoice&&isRoleInput(call.name,label)||undefined}
      onClick={()=>toggle(i)}>{receivedEdit&&label==='R'?'R′':label}</button>
    {i===call.terms.length-1&&<>){crop&&<span title="Keep the first 16 bytes">[:16]</span>}</>}
  </span>)
  return <section ref={box} className="ah-calculation" aria-label="Hash calculation" onKeyDown={e=>{
    if(e.key==='Escape'&&choice!==undefined){
      if(choice===familyChoice)document.getElementById('ah-compare')?.focus()
      else box.current?.querySelector<HTMLButtonElement>('button[data-anchor=true]')?.focus({preventScroll:true})
      toggle(choice)
    }
  }}>
    <div className="ah-formula" data-linked={focus!==undefined}>
      <div className="formula-expression ah-expression">
        <span className="ah-left"><strong className="fn-symbol" data-anchor={choice===familyChoice}>{at.node==='inner'?'inner':call.name}</strong> =</span>
        <span><strong className="formula-hash">{hash}</strong>(</span>
        {terms.slice(0,-1)}
        <span className="ah-tail">
          {terms.at(-1)}
          <span className="ah-output">
            <span aria-hidden="true">→</span>
            <button aria-label={output+', full '+hash+' result'} aria-controls="ah-ingredient"
              aria-expanded={choice===-1} data-anchor={choice===-1} onClick={()=>toggle(-1)}>
              <strong>{output}</strong>
              {before?.fixed&&full!==''&&<code title={result}>{result?result.slice(0,10)+'…':'…'}</code>}
              {full===''&&<span role="status">Hash unavailable</span>}
              <Icon name={choice===-1?'minus':'plus'} size={15}/>
            </button>
          </span>
        </span>
      </div>
      {before?.fixed&&<div className="ah-origin">
        Original <code title={before.call.result}>{before.call.result.slice(0,10)}…</code>
        <span>{changedBytes(before.call.address!,call.address!).length?'Same input, different address':'Same address'}</span>
      </div>}
      <FormulaLink target={focus}/>
    </div>
    <div id="ah-ingredient">
      {compact&&choice===undefined?null:operand?operandView??<Operand key={choice} term={operand} index={at.scene==='fors'?at.tree:at.chain} setIndex={setWord}
        follow={follow}/>:
        choice===-1?resultView?resultView(full):<div className="ah-detail">
          <div className="ah-detail-top">
            <strong>{hash} · {input} B {keyEnd?'of key and data':'in'}</strong>
            <span>∥ joins bytes in order. {crop?'Keep the first 16 bytes for '+output+'.':'Use all 32 output bytes.'}</span>
            {advance&&result&&<button className="ah-follow" onClick={advance.run}>{advance.label}<Icon name="right" size={14}/></button>}
          </div>
          {call.hmac&&<HmacSteps call={call}/>}
          {full&&(crop?<DigestSplit kept={full.slice(0,length)} discarded={full.slice(length)}/>:<code>{full}</code>)}
          {result&&before?.fixed&&<div className="ah-trial"><span>Original</span><code>{before.call.result}</code></div>}
        </div>:children}
    </div>
  </section>
}

function HashRoute({samples,at,jump}:{
  samples:SigningExamples,at:Location,jump:(to:Location)=>void
}){
  const stops=landmarks(samples,at)
  return <div className="ah-route" role="group" aria-label="Jump to a result on the hash path">
    {stops.map(({label,to,progress},i)=>{
      const current=progress===1&&!(stops[i+1]?.progress)
      return <div key={i}>
        {i>0&&<span className="ah-route-link" aria-hidden="true" data-arrived={progress===1}>
          <span style={{width:progress*100+'%'}} data-moving={progress>0&&progress<1}/>
        </span>}
        <button aria-current={current?'step':undefined} onClick={()=>jump(to)}>{label}</button>
      </div>
    })}
  </div>
}

type View = {at:Location, prev?:Location, fixed?:Location, outside?:boolean}

export function AddressLesson({samples,address,split,exampleFunction,messageTarget}:{
  samples:SigningExamples,address?:string,split?:boolean,exampleFunction?:FunctionName,
  messageTarget?:{path:'message-sf'|'message-sl',slot?:number,node:'context'|'randomizer'|'inner'|'digest'}
}){
  const [destination,show]=useState<Destination|undefined>(split?{kind:'fors',index:0}:undefined)
  // Contextualization assembles M. It is a separate view of the input,
  // with no hash function or digest of its own.
  // A counter adjustment shows the same result as selecting the bars,
  // while keeping the controls still for repeated presses.
  const {shape,slot,setSlot}=useExample()
  const start={...defaultStart,shape,slot}
  const [inspection,select]=useState<number|'context'|'counter'|undefined>(
    messageTarget?.node==='context'?'context':exampleFunction?familyChoice:undefined)
  const [grinding,expandGrind]=useState(false)
  const returnScroll=useRef(0)
  const context=inspection==='context'
  const choice=context?undefined:inspection==='counter'?(grinding?undefined:-1):inspection
  const comparing=choice===familyChoice&&!destination
  const [picked,pick]=useState<Segment>()
  const [hover,preview]=useState<Segment>()
  const [treeMode,setTreeMode]=useState<'auto'|'open'|'closed'>('auto')
  const [{at,prev,fixed,outside},setView]=useState<View>(()=>{
    if(messageTarget)return {at:{...start,scene:messageTarget.path,slot:messageTarget.slot??start.slot,node:messageTarget.node==='context'?'randomizer':messageTarget.node}}
    if(exampleFunction) {
      const target=visitFunction(exampleFunction,start)
      return {at:target,prev:neighbor(target)}
    }
    const {at,matched}=locate(samples,address,slot)
    if(split)return {at:{...at,scene:'message-sl',node:'digest'}}
    return {at,prev:neighbor(at),outside:!matched}
  })
  const lab=useMessageExperiment(samples,at,grinding)
  usePauseOnBrowse(lab.search.running,lab.search.pause)
  const message=isMessage(at.scene)
  const {trace}=lab
  const [call,before]=useMemo(()=>{
    const live=callAt(samples,at,trace)
    const old=fixed??prev
    if(!old) return [live,undefined] as const
    const other=callAt(samples,old)
    return [fixed?withInput(live,other):live,{at:old,call:other,fixed:!!fixed}] as const
  },[samples,at,prev,fixed,trace])
  useEffect(()=>{
    if (slot===at.slot) return
    // A deep link encodes a particular leaf in its address. Keep it in
    // sync when another leaf is selected, including on a page reload.
    const hash=address&&!outside
      ? call.address ? '#adrs/'+hex(call.address) : '#adrs/message/'+at.slot
      : undefined
    setSlot(at.slot,hash)
  },[address,at.slot,call.address,outside,setSlot,slot])
  const fields=call.address?addressFields(call.address,before?.call.address,picked):undefined
  const field=hover??fields?.active
  const cue=choice===undefined?field?.field:traceOperand(call,choice)
  // Mobile follows a deliberate field selection. Hover never moves the tree.
  const open=treeMode==='open'||treeMode==='auto'&&!!fields?.chosen&&treeFields.has(fields.chosen.field)
  function chooseField(part:Segment){
    preview(undefined)
    pick(part)
    if(treeMode==='closed')setTreeMode('auto')
  }
  function toggle(n:number){
    preview(undefined)
    select(n===choice||!grinding&&call.address&&n===2?undefined:n)
  }
  const compareButton=<button type="button" className="ah-open" id="ah-compare"
    title="Compare the roles, inputs and outputs of the SHRINCS hash functions"
    aria-expanded={comparing} aria-controls="ah-ingredient" onClick={event=>{
      toggle(familyChoice)
      if(!comparing&&event.detail===0)requestAnimationFrame(()=>{
        document.querySelector<HTMLButtonElement>('#ah-ingredient .fn-list [aria-pressed=true]')?.focus()
      })
    }}>
    Compare functions <Icon name={comparing?'minus':'plus'} size={15}/>
  </button>
  function chooseType(kind:AddressKind){
    const next=kind===call.kind?at:visitKind(kind,at)
    const target=callAt(samples,next)
    go(next)
    select(grinding&&next.node==='grind'?2:undefined)
    pick(addressFields(target.address!).parts.find(p=>p.field==='Type'))
  }
  function go(next:Location,operand?:number|'context'|'counter'|null){
    if(next.node!=='grind')expandGrind(false)
    lab.move(next)
    show(undefined)
    preview(undefined)
    if(operand!==undefined)select(operand??undefined)
    if((Object.keys(next) as (keyof Location)[]).every(k=>next[k]===at[k]))return
    const target=callAt(samples,next)
    if(picked&&(!target.address||!addressFields(target.address,undefined,picked).chosen))pick(undefined)
    if(operand===undefined&&!comparing&&(target.name!==call.name||next.node!==at.node))select(undefined)
    const pin=fixed&&target.name==='F'?fixed:undefined
    setView({at:next,prev:at,fixed:pin})
  }
  const selectedTerm=choice!==undefined?call.terms[choice]?.label:undefined
  const source=choice!==undefined&&choice>=0&&call.result?sourceOf(samples,at,choice):undefined
  const follow=source?()=>{pick(undefined);jump(source)}:undefined
  const next=call.result?nextHash(samples,at):undefined
  function setWord(i:number){
    // A different word in the same concatenation keeps the same address.
    setView(v=>({...v,at:{...v.at,[at.scene==='fors'?'tree':'chain']:i}}))
  }
  function jump(to:Location){
    go(to,null)
  }
  // A strip can disappear entirely when its bytes feed the next step.
  // Keep a keyboard reader on the new output, unless they already moved.
  function focusAfterChange(selector:string){
    const previous=document.activeElement
    if(!previous||previous===document.body)return
    requestAnimationFrame(()=>{
      if(previous.isConnected||document.activeElement!==document.body)return
      const target=document.querySelector<HTMLElement>(selector)
      target?.focus({preventScroll:true})
      target?.scrollIntoView({block:'nearest'})
    })
  }
  function openGrinding(){
    returnScroll.current=window.scrollY
    go({...at,node:'grind'},'counter')
    expandGrind(true)
    requestAnimationFrame(()=>{
      const title=document.getElementById('gd-title')
      if(!title)return
      title.focus({preventScroll:true})
      const diagram=title.closest('section')
      if(!diagram)return
      const box=diagram.getBoundingClientRect()
      if(box.top<0||box.bottom>window.innerHeight)diagram.scrollIntoView({block:box.height>=window.innerHeight?'start':'nearest'})
    })
  }
  function backToMessage(){
    expandGrind(false)
    select('counter')
    requestAnimationFrame(()=>{
      window.scrollTo({top:returnScroll.current,behavior:'instant'})
      const button=document.querySelector<HTMLElement>('.mf-headings button[aria-current="step"]')
      button?.focus({preventScroll:true})
      button?.scrollIntoView({block:'nearest'})
    })
  }
  function inspectGrind(operand:number){
    lab.search.pause()
    select(operand)
    requestAnimationFrame(()=>document.getElementById('ah-ingredient')?.scrollIntoView({block:'nearest'}))
  }
  function advanceMessage(to:Location){
    if(to.node==='grind')return openGrinding()
    focusAfterChange('#ah-ingredient button.mb-strip, #ah-ingredient .mb-row button[tabindex="0"]')
    go(to,null)
  }
  function backToDigest(){
    focusAfterChange('.mf-headings button[aria-current="step"]')
    jump(at)
  }
  function showSplit(to:Destination={kind:'fors',index:at.tree}){
    focusAfterChange('.ah-digest-heading h2')
    jump({...at,scene:'message-sl',node:'digest'})
    show(to)
  }
  const fromLeaf:Destination|undefined=at.scene==='fors'&&at.node==='leaf'?{kind:'fors',index:at.tree}:
    at.scene==='wots-tw'&&at.node==='tips'?{kind:'layer',index:at.layer}:undefined
  return <>
    <Header page="adrs" path={at.scene==='wots-c'||at.scene==='message-sf'?'stateful':'stateless'}
      verificationSlot={at.slot}
      specSection={destination?'slh_dsa_digest_message':context?'shrincs_sign':message?call.name.toLowerCase():undefined}/>
    <main data-diagram className="ah" onClickCapture={e=>{
      if(grinding&&lab.search.running&&!(e.target as Element).closest('[data-play]'))lab.search.pause()
    }} onKeyDown={e=>{
      if(grinding&&e.key==='Escape'&&!e.defaultPrevented&&(e.target as Element).closest('.gd')){
        if(lab.search.running)lab.search.pause()
        else backToMessage()
      }
    }}>
    <div className="ah-heading">
      <h1>ADRS &amp; hashes</h1>
      <div data-clear-trace className="ah-examples" role="group" aria-label="Hash examples">
        {(Object.keys(scenes) as (keyof typeof scenes)[]).map(scene=>{
          const current=scene===at.scene||scene==='message-sf'&&isMessage(at.scene)
          return <button key={scene} aria-pressed={current} onClick={()=>{
            if(grinding&&current)backToMessage()
            else if(destination&&current)jump(at)
            else if(!current)go(visit(scene,at),scene==='message-sf'?'context':null)
          }}>
            {scene==='message-sf'?<Icon name="message"/>:<BlockMark id={scene==='wots-c'?'wots':scene}/>}
            {scenes[scene]}
          </button>
        })}
      </div>
    </div>
    <div className={'ah-intro'+(message?' mf-intro':'')}>
      {message?<MessageControls {...{at,go,lab,context}}/>:outside?<p>That address is outside this signing path. Here’s an example on the sample path.</p>:
        <HashRoute {...{samples,at,jump}}/>}
      {!message&&compareButton}
    </div>
    {destination?<section className="ah-digest-map">
      <div className="ah-digest-heading">
        <h2 tabIndex={-1}>Select a leaf to see its digest bits</h2>
        <button onClick={backToDigest}><Icon name="left" size={14}/>Stateless digest</button>
      </div>
      {lab.live&&<p className="mf-trial">These indices come from your experiment. <button onClick={lab.reset}>Restore the sample proof</button></p>}
      <DigestMap digest={trace.values.digest} initial={destination}
        onFors={lab.live?undefined:tree=>jump({...at,scene:'fors',tree,node:'leaf'})}
        onLayer={lab.live?undefined:layer=>{setTreeMode('open');jump({...at,scene:'wots-tw',layer,node:'tips'})}}/>
    </section>:<>
    {grinding?<GrindingDiagram lab={lab} close={backToMessage} inspect={inspectGrind} choice={choice}/>:
    message?<MessageGraph {...{at,lab,go,cue,selectedTerm,comparing,context}} split={showSplit} grind={openGrinding}/>:
    <AddressGraph split={showSplit} samples={samples} at={at} go={go} fixed={fixed} cue={cue} code={call.address?.[9]} fieldValue={field?.value}
      open={open} expand={value=>setTreeMode(value?'open':'closed')}/>}
    {context?<section className="ah-calculation mf-context" aria-label="Contextualize the message">
      <div className="ah-operation">
        <p aria-live="polite">The verifier rebuilds the {lab.sf?'stateful':'stateless'} root. Including the other root in <code>M</code> binds the signature to both.</p>
        <BipCode steps={processSteps(lab.sf,false,'bound')}/>
      </div>
      <div id="ah-ingredient">
        <BoundMessage lab={lab} advance={()=>advanceMessage({...at,node:'randomizer'})}/>
      </div>
    </section>:<>
    <div className="ah-operation">
      <p aria-live={grinding&&lab.search.running?'off':'polite'}>{grinding?<GrindOutcome lab={lab} inspect={inspectGrind}/>:message&&trace.edit.bit!==undefined&&(at.node==='inner'||at.node==='digest')?
        'Bit '+trace.edit.bit+' of R changed. Both hashes now use R′. The signer’s R stays fixed.':call.why}
        {fromLeaf&&<> <DigestSource digest={samples.stateless.inputs.digest} at={fromLeaf} open={()=>showSplit(fromLeaf)}/></>}
      </p>
      {call.name==='F'&&<button role="switch" aria-checked={!!fixed} className="ah-freeze"
        onClick={()=>setView({at,prev,fixed:fixed?undefined:at})}>
        <span/>Keep input fixed
      </button>}
      {message&&compareButton}
      <BipCode steps={hashSteps(call,at,pathLeaf(samples,at),choice===undefined?fields?.chosen:undefined)}/>
    </div>
    <Equation compact={grinding} at={at} call={call} before={before} choice={choice} toggle={toggle} reveal={inspection!=='counter'}
      follow={follow} receivedEdit={message&&trace.edit.bit!==undefined}
      resultView={at.node==='grind'?full=><PositionBytes lab={lab} full={full}/>:undefined}
      operandView={message&&selectedTerm==='R'?<RandomizerBytes lab={lab} source={follow}/>:
        message&&selectedTerm==='M'?<BoundMessage lab={lab}/>:undefined}
      setWord={setWord} advance={next?{
        label:at.node==='randomizer'&&trace.edit.bit!==undefined?'Inspect R′ in the first hash':
          next.word!==undefined?'Use as '+(at.node==='chain'?'tip ':'root ')+next.word+' in '+next.label:
          next.label==='H'?'Use as the '+(next.operand===3?'left':'right')+' input to H':
            'Use '+sourceLabel(at,call)+' in '+next.label,
        run:()=>go(next.to,next.operand)
      }:at.scene==='message-sl'&&at.node==='digest'?{label:'Show leaves and address',run:()=>showSplit()}:undefined}>
      {comparing?<FunctionFamilies name={call.name} choose={name=>go(visitFunction(name,at),familyChoice)}/>:
        fields?<AddressStrip call={call} before={before} model={fields} chooseType={chooseType}
        select={chooseField} preview={preview}/>:
        <MessageOutput lab={lab} at={at} split={showSplit}
          next={next?()=>advanceMessage(next.to):undefined}/>}
    </Equation>
    </>}
    </>}
    </main>
  </>
}
