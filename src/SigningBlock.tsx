import { step as code } from './bipSteps.ts'
import { useEffect } from 'react'
import { DiagramControls, useDiagramPlayer } from './DiagramPlayer.tsx'
import { Equation, Field } from './Equation.tsx'
import { ForsLesson } from './ForsLesson.tsx'
import { FxDiagram } from './FxmssLesson.tsx'
import { HyperLesson } from './HyperLesson.tsx'
import { Icon } from './Icons.tsx'
import { Header } from './Lesson.tsx'
import { SignatureSize } from './SignatureSize.tsx'
import { openFxChains } from './SigningNavigation.ts'
import { SignerChains } from './SignerChains.tsx'
import { siblingCount, type FxTree } from './fxmss.ts'
import { signingHref, signingTarget, type SigningView, type SigningSample, type StatefulSample } from './signing.ts'

type Props = {
  tree:FxTree, view:SigningView, value?:number, sample:SigningSample,
  back:()=>void, visit:(view:SigningView)=>void, finish:()=>void
}

export function SigningBlock({view,value,sample,tree,back,visit,finish}:Props) {
  const target=value===undefined?undefined:signingTarget(view,value,sample.path==='stateful'?sample.proof.siblings.length:0)
  if (sample.path==='stateless') {
    if (view==='fors') {
      const at=target?.view==='fors'?target:undefined
      return <ForsLesson sample={sample.data.original} initialTree={at?.tree} initialStep={at?.step}/>
    }
    const at=target?.view==='hypertree'?target:undefined
    return <HyperLesson tree={tree} data={sample.data} finish={finish} initialLayer={at?.layer} initialStep={at?.step} initialChain={at?.chain}/>
  }
  if (view==='wots-c') {
    const at=target?.view==='wots-c'?target:undefined
    const fromProof=history.state?.fromFxProof
    return <SignerChains key={sample.slot} chains={sample.chains} back={fromProof?()=>history.back():back}
      returnTo={fromProof?'FXMSS':'Signing'} initialChain={at?.chain} search={value===0}
      follow={fromProof?undefined:()=>visit('fxmss')}/>
  }
  return <AuthenticationPath tree={tree} finish={finish} sample={sample} back={back} chains={()=>visit('wots-c')}
    initialStep={target?.view==='fxmss'?target.step:undefined}/>
}

function AuthenticationPath({tree,sample,back,chains:visitChains,initialStep,finish}:{
  tree:FxTree, sample:StatefulSample, back:()=>void, chains:()=>void, initialStep?:number, finish:()=>void
}) {
  const {slot,proof} = sample
  const hashes = proof.siblings.map(s=>s.digest)
  const stages = ['Leaf',...hashes.map((_,i)=>'S'+(i+1)),'Signature']
  const p = useDiagramPlayer(stages.length-1,()=>1900,history.state?.fxProofStep??initialStep)
  const chains=()=>openFxChains(p.step,visitChains)
  const sibling = proof.siblings[p.step-1]
  const offset = sample.fields.find(f=>f.id==='auth')!.start
  const level = Math.min(proof.siblings.length,p.step)
  function choose(index:number) {
    p.jump(0)
    location.hash=signingHref(index,'fxmss')
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
        document.querySelector('dialog[open],.block-menu') || e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLInputElement) return
      if (e.key==='Escape' && !e.repeat) {e.preventDefault();back()}
      else if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
        e.preventDefault()
        p.jump(p.step+(e.key==='ArrowRight'?1:-1))
      } else if (e.key===' ' && !e.repeat && e.target===document.body) {e.preventDefault();p.play()}
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  })
  return <>
    <Header page="signing" pause={p.pause}/>
    <main className="fxmss tracing kp-branch sg-auth">
      <div className="kp-heading">
        <h1>FXMSS</h1>
        <p>Leaf <strong>{slot}</strong> sits at index {proof.leaf.index}, height {sample.chains.leafHeight}. Take the striped sibling at each fork.</p>
        <button className="kp-back sg-back" onClick={back}><Icon name="left" size={15}/>Signing</button>
      </div>
      <div ref={p.root} className="trace-graph path-only">
        <div className="trace-tree">
          <FxDiagram tree={tree} state={{selected:slot,used:slot,inspecting:true}} inspect={choose} proofOnly={false} previewChains={sample.chains}
            trace={{level,comparing:false,wrongAt:Infinity,hashes:proof.hashes,siblings:hashes,hashRun:0,
              toggle:chains,pause:p.pause,visit:p.jump,signing:true}}/>
        </div>
        <div className="sg-packet" data-long={hashes.length>4} aria-label="FXMSS signature in byte order" role="group">
          <button className="sg-wots" onClick={chains}>WOTS+C <Icon name="inspect" size={14}/><small>514 B</small></button>
          {proof.siblings.map((node,i)=><div key={i} className={i<level?'packed':''}>
            <Equation title={'Sibling '+(i+1)} cycle={node.digest}
              steps={[code('fxSign','Sibling','level = '+i+'   ·   sibling_index = '+node.index)]}
              trigger={<>S{i+1} <small>{node.digest.slice(0,6)}…</small></>}
              triggerLabel={'How to choose sibling '+(i+1)} pause={()=>p.jump(i+1)}
              formula={<>({proof.leaf.index} &gt;&gt; {i}) ⊕ 1 = {node.index}</>}>
              <p>Move up {i} {i===1?'level':'levels'} from leaf {slot}. Flipping the last index bit picks the neighboring node on the {node.index%2?'right':'left'}.</p>
              <Field label={'Node at height '+(sample.chains.leafHeight+i)+', index '+node.index} value={node.digest}/>
              <p>Include this 16-byte hash at bytes {offset+16*i}–{offset+16*i+15} of the SHRINCS signature.</p>
            </Equation>
          </div>)}
          <SignatureSize signing chains={sample.chains} index={0} pause={p.pause} siblings={hashes} sibling={level}/>
        </div>
        <div className="kp-caption">
          <p aria-live={p.playing?'off':'polite'}>
            {!p.step ? <>Select another leaf to change the counter, or open <strong>leaf {slot}</strong> to sign with WOTS+C.</>
              : sibling ? <>S{p.step} is the <strong>{sibling.index%2?'right':'left'} sibling</strong>. Add its 16 bytes to the authentication path.</>
              : <>The <strong>{proof.bytes}-byte FXMSS signature</strong> contains the WOTS+C signature and {siblingCount(hashes.length)}.</>}
          </p>
          <button className="lesson-link" onClick={finish} title={proof.bytes+' FXMSS bytes + '+(sample.bytes.length-proof.bytes)+' header bytes'}>Signature · {sample.bytes.length} B <Icon name="right" size={14}/></button>
        </div>
        <DiagramControls player={p} labels={stages} label="Collect authentication path" reset={()=>p.jump(0)}
          resetLabel="Reset FXMSS signing" slider="FXMSS signing step" buttonName={i=>stages[i]}/>
      </div>
    </main>
  </>
}
