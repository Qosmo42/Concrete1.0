import { siblingCount } from './fxmss.ts'
import { useWalkthrough } from './WalkthroughControls.tsx'
import { useEffect, useState } from 'react'
import { Calculation as Detail } from './Calculation.tsx'
import { BipCode } from './BipCode.tsx'
import { step as code } from './bipSteps.ts'
import { Field } from './Equation.tsx'
import { pairAt } from './proofSteps.ts'
import { Header } from './Lesson.tsx'
import { DiagramControls, useDiagramPlayer } from './DiagramPlayer.tsx'
import { Icon } from './Icons.tsx'
import { ChainLesson } from './ChainLesson.tsx'
import { FxDiagram } from './FxmssLesson.tsx'
import { FxPathStep } from './FxPathStep.tsx'
import { ForsLesson } from './ForsLesson.tsx'
import { HyperLesson } from './HyperLesson.tsx'
import { openFxChains } from './SigningNavigation.ts'
import { signingTarget, type SigningView } from './signing.ts'
import { VerificationLinks, verificationHref, type VerificationRoute } from './VerificationNavigation.ts'
import { AUTH_START, type Walkthrough } from './walkthrough.ts'
import type { FxTree } from './fxmss.ts'

type Props = {
  tree:FxTree, trace:Walkthrough, route:VerificationRoute, view:SigningView, position?:number, layer?:number,
  back:()=>void, visit:(view:SigningView)=>void, finish:()=>void
}

export function useProofKeys(p:ReturnType<typeof useDiagramPlayer>,enabled:boolean,back?:()=>void) {
  useEffect(()=>{
    if (!enabled) return
    function shortcut(e:KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
        document.querySelector('dialog[open],.block-menu') || e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLInputElement) return
      if (back && e.key==='Escape' && !e.repeat) {e.preventDefault();back()}
      else if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
        e.preventDefault()
        p.jump(p.step+(e.key==='ArrowRight'?1:-1))
      } else if (e.key===' ' && !e.repeat && e.target===document.body) {e.preventDefault();p.play()}
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  },[enabled,p,back])
}

export function ProofView(props:Props) {
  const {path,slot,edit}=props.route
  const home=verificationHref({path,slot,edit})
  return <VerificationLinks.Provider value={{home,fors:home+'/fors',hypertree:home+'/hypertree',back:props.back,finish:props.finish}}>
    <Zoom {...props}/>
  </VerificationLinks.Provider>
}

function Zoom({tree,trace,route,view,position,layer,back,visit,finish}:Props) {
  const {proof}=trace
  const target=route.value===undefined?undefined:signingTarget(view,route.value,proof.kind==='stateful'?proof.siblings.length:0)
  if (proof.kind==='stateless') {
    const sample={...trace,proof}
    if (view==='fors') {
      const at=target?.view==='fors'?target:undefined
      return <ForsLesson sample={sample} initialTree={at?.tree} initialStep={at?.step}/>
    }
    const at=target?.view==='hypertree'?target:undefined
    return <HyperLesson tree={tree} data={{original:sample,keys:proof.layers.map(l=>l.chains)}}
      initialLayer={at?.layer} initialStep={at?.step??(layer===undefined?0:layer+1)} initialChain={at?.chain} initialPosition={position}/>
  }
  if (!proof.chains) return null
  const slot=proof.chains.leaf
  const fromProof=history.state?.fromFxProof
  const leaveChains=fromProof?()=>history.back():back
  if (view==='wots-c') return <ChainLesson verifying chains={proof.chains} back={leaveChains}
    initialChain={target?.view==='wots-c'?target.chain:undefined} initialPosition={position} header={pause=><>
      <Header page="verification" path="stateful" verificationSlot={slot} pause={pause} inChains/>
      <div className="hp-crumb vr-crumb">
        <button className="sg-back" onClick={leaveChains}><Icon name="left" size={15}/>{fromProof?'FXMSS':'Verification'}</button>
        <span>Leaf {slot} · 32 signature values</span>
        {!fromProof && <button onClick={()=>visit('fxmss')}>FXMSS <Icon name="right" size={15}/></button>}
      </div>
    </>}/>
  return <Authentication tree={tree} proof={proof} trace={trace} chains={()=>visit('wots-c')}
    initialStep={target?.view==='fxmss'?target.step:0} back={back} finish={finish}/>
}

type StatefulProof=Extract<Walkthrough['proof'],{kind:'stateful',root:string}>
function Authentication({tree,trace,proof,chains:visitChains,initialStep,back,finish}:Pick<Props,'tree'|'trace'|'back'|'finish'> & {
  proof:StatefulProof, chains:()=>void, initialStep:number
}) {
  const {guided}=useWalkthrough()
  const labels=['Leaf',...proof.siblings.map((_,i)=>'S'+(i+1)),'Compare']
  const p=useDiagramPlayer(labels.length-1,()=>1950,history.state?.fxProofStep??initialStep)
  const chains=()=>openFxChains(p.step,visitChains)
  const [reading,show]=useState<number>()
  function readSibling(h:number) {p.jump(h);show(h)}
  const slot=proof.chains.leaf
  const comparing=p.step===p.end
  const level=Math.min(p.step,proof.siblings.length)
  const result={hashes:proof.hashes,expected:trace.expected,siblings:proof.siblings,
    wrongAt:trace.edit==='signature'?proof.siblings.length:trace.edit==='message'?0:Infinity}
  useProofKeys(p,true,back)
  return <>
    <Header page="verification" path="stateful" verificationSlot={slot} pause={p.pause}/>
    <main className="fxmss tracing kp-branch sg-auth vr-auth">
      <div className="kp-heading">
        <h1>FXMSS</h1>
        <p>Rebuild the stateful root from <strong>leaf {slot}</strong> and {siblingCount(proof.siblings.length)}.</p>
        <button className="kp-back sg-back" onClick={back}><Icon name="left" size={15}/>Verification</button>
      </div>
      <div ref={p.root} className="trace-graph path-only">
        <div className="trace-tree">
          <FxDiagram tree={tree} state={{selected:slot,used:-1,inspecting:true}} proofOnly previewChains={proof.chains}
            inspect={chains} trace={{...result,readSibling,level,comparing,hashRun:p.step,toggle:chains,pause:p.pause,visit:h=>{show(undefined);p.jump(h)}}}/>
        </div>
        <div className="path-step fx-path-summary">
          <div className="path-working" aria-live={p.playing?'off':'polite'} aria-atomic="true">
            <FxPathStep chains={proof.chains} tree={result} level={level} comparing={comparing} pause={p.pause}/>
          </div>
          {!guided && !comparing && <div className="trace-experiment">
            <button className="lesson-link" onClick={()=>p.jump(p.end)}>Check root →</button>
          </div>}
        </div>
        <div className="kp-caption">
          <p>{comparing?trace.valid?<>All 16 bytes match <strong>sf_root</strong> in the public key.</>:
            <>The reconstructed root differs from <strong>sf_root</strong>. Reject this signature.</>
            :level===0?<>Hash the <strong>32 tips</strong> to get this leaf. Stripes mark the supplied hashes.</>
            :<>Sibling {level} goes on the <strong>{(proof.chains.keyIndex>>(level-1))&1?'left':'right'}</strong>.
              {level===result.wrongAt?' Its last bit changed, so this hash changes too.':' Hash both children together, left child first.'}</>}</p>
          <button className="lesson-link" onClick={finish}>Result <Icon name="right" size={14}/></button>
        </div>
        <DiagramControls player={p} labels={labels} reset={()=>p.jump(0)} label="Reconstruct the FXMSS root"
          resetLabel="Reset FXMSS verification" slider="FXMSS verification step" buttonName={i=>labels[i]}/>
      </div>
    </main>
    {reading && <SuppliedHash proof={proof} h={reading} changed={reading===result.wrongAt} close={()=>show(undefined)}/>}
  </>
}

function SuppliedHash({proof,h,changed,close}:{proof:StatefulProof,h:number,changed:boolean,close:()=>void}) {
  const start=AUTH_START+(h-1)*16
  const {siblingFirst,result}=pairAt(proof.chains,proof.hashes,proof.siblings,h)
  const value=proof.siblings[h-1]
  const index=proof.chains.keyIndex>>(h-1)
  return <Detail title={'FXMSS · sibling '+h} close={close}>
    <p>Read this hash directly from the signature. Index {index} is {siblingFirst?'odd, so the sibling goes on the left.':'even, so the sibling goes on the right.'}</p>
    <Field label={'Signature bytes '+start+'–'+(start+15)} value={value}/>
    {changed && <p>The last bit of byte {start+15} changed. This alters the final hash.</p>}
    <Field label={siblingFirst?'H(sibling ∥ node)':'H(node ∥ sibling)'} value={result}/>
    <div className="sc-bottom">
      <button className="sc-go" onClick={close}>Show this step <Icon name="right" size={14}/></button>
      <BipCode steps={[
        code('fxPair','Sibling','level = '+(h-1),1361),
        code('fxPair','Pair','ancestor_index = '+index,siblingFirst?1366:1364),code('H','H'),
      ]}/>
    </div>
  </Detail>
}
