import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useBipNames } from './BipNames.tsx'
import { siblingCount } from './fxmss.ts'
import { Icon } from './Icons.tsx'
import { BytePattern, MessageWalk, PositionBars } from './MessageGraph.tsx'
import { SigningFigure } from './SigningFigure.tsx'
import { detailExample, detailScene, detailStep, messageStep, type Binding, type DetailStep, type ProofStep } from './flowDetail.ts'
import { forsWords, signBlock, xmssWords, type SignProbe } from './signingFlow.ts'
import type { SigningSample, SigningView } from './signing.ts'
import type { Walkthrough } from './walkthrough.ts'
import './flowDetail.css'

// This is a change of scale inside the same lesson. Hover, playback and the
// step controls on the overview never take the reader into a different view.
export function useFlowDetail(root:RefObject<HTMLDivElement|null>,focus:string,view?:SigningView,initial=false){
  const [open,setOpen]=useState(initial)
  const [term,select]=useState<string>()
  const step=open?detailStep(focus):undefined
  const scene=detailScene(step)
  const previous=useRef(scene)
  useLayoutEffect(()=>{
    if(focus!=='bound')select(undefined)
    if(!step)setOpen(false)
  },[focus,step])
  const close=()=>setOpen(false)
  useLayoutEffect(()=>{
    if(view)return
    const before=previous.current
    previous.current=scene
    const frame=root.current
    if(!frame||before===scene)return
    const port=frame.querySelector<HTMLElement>('[data-sign-port="'+focus+'"]')
    const target=scene?frame.querySelector<HTMLElement>('.sn-detail-back'):
      port?.querySelector<HTMLElement>('.sn-fig button[aria-pressed=true]')??
      (port?.matches('button')?port:port?.querySelector<HTMLElement>('.sn-label'))
    if(document.activeElement===document.body)target?.focus({preventScroll:true})
    // Wait for the canvas to choose horizontal or vertical layout. A second
    // scroll to the equation would push the top of the new view off a phone.
    const id=requestAnimationFrame(()=>{
      const diagram=frame.querySelector<HTMLElement>('.sn-detail,.sn-diagram')
      if(!diagram)return
      const bounds=diagram.getBoundingClientRect()
      if(bounds.top<0||bounds.bottom>innerHeight)diagram.scrollIntoView({block:bounds.height>=innerHeight-16?'start':'nearest'})
    })
    return ()=>cancelAnimationFrame(id)
  },[scene,view,root])
  return {step,close,binding:{term,select},expand:()=>setOpen(true),changing:(to:string)=>!!scene&&detailScene(detailStep(to))!==scene}
}

type Props={
  sample:SigningSample|Walkthrough, step:DetailStep, binding:Binding, first:number, second:number, trial?:SignProbe,
  pick:(id:Exclude<DetailStep,'combine'>,word?:number)=>void,
  tryCounter?:(value:number)=>void, locateCounter?:()=>void,
  combine?:()=>void, locateR:()=>void, close:()=>void, finish:()=>void,
  visit:(block:SigningView,n?:number)=>void
}

export function FlowDetail(props:Props){
  const {sample,step,pick,locateR,close,trial,binding}=props
  const data=detailExample(sample,step==='positions'?trial:undefined)
  const {inputs,verify,text,slot,mapping,edit}=data
  const message=messageStep(step)
  const title=message?'Hash the message':verify?'Rebuild the root':'Sign the digest'
  return <div className="sn-detail" role="group" aria-label={title}>
    <div className="sn-detail-bar">
      <button className="sn-detail-back" type="button" onClick={close} title="Return to all steps (Esc)">
        <Icon name="left" size={16}/>All steps
      </button>
      <h2><span>{message?2:3}</span>{title}</h2>
      <small data-edited={edit!=='none'}>{edit!=='none'?'Edited '+edit:slot!==undefined?'Leaf '+slot:'Stateless'}</small>
    </div>
    {message?<MessageWalk {...{step,inputs,verify,text,locateR,mapping,binding}} select={pick}
      proceed={to=>!to?pick('positions'):to.kind==='fors'?pick('first',to.index*forsWords):pick('second',to.kind==='layer'?to.index*xmssWords:0)}/>:
      <ProofDiagram {...props} step={step} data={data}/>}
  </div>
}

function Connector({plus=false}:{plus?:boolean}){
  return plus?<span className="sn-join" aria-hidden="true"><Icon name="plus" size={22}/></span>:
    <svg className="sn-join" aria-hidden="true" viewBox="0 0 46 16">
      <path d="M1 8H44m-6-5 6 5-6 5"/>
    </svg>
}

function ProofDiagram({sample,step,data,first,second,pick,combine,visit,finish,tryCounter,locateCounter}:Props&{
  step:ProofStep,data:ReturnType<typeof detailExample>
}){
  const {inputs,verify,slot,mapping}=data
  const {bip}=useBipNames()
  const sf=!!mapping
  const failed=sf&&mapping.sum!==240
  const mapName=sf?verify?'Check sum':'Grinding':'Split digest'
  const tree=Math.floor(first/forsWords),layer=Math.floor(second/xmssWords)
  const showTips=step==='combine'
  const activeChain=Math.max(first-1,0)
  const figures=sf?{
    first:{
      label:'WOTS+C', count:'32 chains', current:'Chain '+activeChain, open:'Open 32 chains',
      hint:verify?'Hash each value to its chain tip.':'Stop each chain at its digit.',
    },
    second:{
      label:'FXMSS', count:siblingCount(data.siblings), current:'Sibling '+(second+1), open:'Open FXMSS',
      hint:verify?'Climb from leaf '+slot+' to the root.':'Include one sibling hash per level.',
    },
  }:{
    first:{
      label:'FORS', count:'10 trees', current:'Tree '+tree, open:'Open tree '+tree,
      hint:verify?'Rebuild one root per tree.':'Reveal one secret and its path per tree.',
    },
    second:{
      label:'Hypertree', count:'5 layers', current:'Layer '+layer, open:'Open layer '+layer,
      hint:verify?'Climb the five layers to the root.':'Each layer signs the value below it.',
    },
  }
  function plot(tail:boolean){
    const id=tail?'second':'first'
    const n=tail?second:first
    const figure=figures[id]
    return <div className="sn-detail-plot" data-active={step===id||!tail&&showTips} data-sign-port={id}>
      <button className="sn-label" aria-pressed={step===id} aria-controls="sn-calculation" onClick={()=>pick(id,n)}>
        <b>{figure.label}</b><small>{step===id?figure.current:figure.count}</small>
      </button>
      <p>{figure.hint}</p>
      <SigningFigure sample={sample} second={tail} active={step===id} index={n}
        pick={i=>pick(id,i)} compress={tail?combine:undefined}/>
      <button className="sn-open-figure" onClick={()=>visit(signBlock(sf,tail),n)}>
        {figure.open}
        <Icon name="inspect" size={15}/>
      </button>
    </div>
  }
  return <div className="sn-proof-detail" data-failed={failed}>
    <div className="sn-detail-plot sn-detail-map" data-active={step==='positions'}>
      <button className="sn-label" data-sign-port="positions" aria-pressed={step==='positions'}
        aria-controls="sn-calculation" onClick={()=>pick('positions')}>
        <b>{mapName}</b><small>{sf?'Σ = '+mapping.sum:'32 B'}</small>
      </button>
      <p>{sf?verify?'Check that the digits sum to 240.':'Find 32 digits that sum to 240.':'Read 10 leaf indices and one address.'}</p>
      <div className="sn-digest-map">
        <button className="sn-previous-digest" onClick={()=>pick('digest')} title="Show both message hashes">
          <span>Digest</span><BytePattern value={inputs.digest}/>
        </button>
        {mapping?<>
          <div className="sn-detail-counter">
            <Icon name="plus" size={14}/>
            {tryCounter&&<button aria-label="Previous search counter" disabled={!mapping.counter}
              onClick={()=>tryCounter(mapping.counter-1)}><Icon name="left" size={14}/></button>}
            {locateCounter?<button className="sn-received-counter" onClick={locateCounter} title="Locate the counter in the signature">
              Counter {mapping.counter} <Icon name="right" size={13}/>
            </button>:<span>Counter <b>{mapping.counter}</b></span>}
            {tryCounter&&<button aria-label="Next search counter" disabled={!failed}
              onClick={()=>tryCounter(mapping.counter+1)}><Icon name="right" size={14}/></button>}
          </div>
          <button className="sn-map-bars" aria-label={'32 digits, sum '+mapping.sum}
            onClick={()=>tryCounter?tryCounter(mapping.counter):pick('positions')}>
            <span>32 digits</span><PositionBars positions={mapping.positions} chain={step==='first'?activeChain:undefined}/>
          </button>
        </>:<>
          <span aria-hidden="true">↓</span>
          <div className="sn-split-link">
            <button data-picked={step==='first'} onClick={()=>pick('first')} title="Ten 13-bit FORS indices">FORS<small>17 B</small></button>
            <button data-picked={step==='second'} onClick={()=>pick('second')} title="Tree and leaf indices">Path<small>7 B</small></button>
            <span>Skip<small>8 B</small></span>
          </div>
        </>}
      </div>
      <button className="sn-open-figure" onClick={()=>pick('digest')}><Icon name="left" size={14}/>Message hashes</button>
    </div>
    <Connector/>
    {failed?<div className="sn-proof-stop" data-rejected={verify}>
      <strong>{mapping.sum} ≠ 240</strong>
      <p>{verify?'The verifier stops before rebuilding a leaf.':'Skip this counter. No chain values are selected.'}</p>
      <button className="sn-open-figure" onClick={verify?finish:()=>pick('positions')}>
        {verify?'See rejection':'Show matching counter'} <Icon name="right" size={15}/>
      </button>
    </div>:<>
      {plot(false)}
      {combine?<button className="sn-combine" data-sign-port="combine" aria-pressed={showTips}
        aria-controls="sn-calculation" onClick={combine}
        aria-label={sf?'Hash 32 tips to rebuild leaf '+slot:'Hash 10 roots to rebuild the FORS key'}>
        <b>{bip?sf?'T_sf':'T_k':'Hash'}</b><Connector/><span>{sf?'Leaf '+slot:'FORS key'}</span>
      </button>:sf?<Connector plus/>:<span className="sn-fors-key"><Connector/>FORS key</span>}
      {plot(true)}
    </>}
    {!failed&&<div className="sn-proof-end">
      <button className="sn-link-btn" onClick={finish}>
        {verify?'Compare roots':'Assemble signature'} <Icon name="right" size={15}/>
      </button>
    </div>}
  </div>
}
