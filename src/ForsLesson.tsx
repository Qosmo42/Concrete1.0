import { BipCode } from './BipCode.tsx'
import { choiceSteps } from './bipSteps.ts'
import { useVerification } from './VerificationNavigation.ts'
import { useSigningNavigation } from './SigningNavigation.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Header } from './Lesson.tsx'
import { Icon } from './Icons.tsx'
import { DiagramControls, useDiagramPlayer } from './DiagramPlayer.tsx'
import { ForestView, prefix } from './ForestView.tsx'
import { ForsPath, ForsPathPreview } from './ForsPath.tsx'
import { TreeLocator } from './TreeLocator.tsx'
import { ByteWindow } from './DigestMap.tsx'
import { splitDigest } from './digest.ts'
import { decodeHex } from './merkle.ts'
import { ForsDetails, displayedDigest, type Experiment, type ForsTopic } from './ForsDetails.tsx'
import { FORS_COUNT, FORS_HEIGHT, forkHeights, treeNumbers, type ForsTree } from './fors.ts'
import { changeForsBit } from './walkthrough.ts'
import type { HyperExample } from './hyperPath.ts'
import './hyperLesson.css'
import './forsLesson.css'

const stages=['Digest','Indices','Signature','Leaves','Roots','Public key']
const steps=['Secret','Leaf',...forkHeights.map(h=>'H'+h)]
const duration=[850,1950,1900,2000,2900,2300]
const explain=[
  <>One digest picks <strong>one leaf in each of ten trees</strong>. Hash the ten roots into one public key.</>,
  <>Each group of <strong>13 bits</strong> selects one of 8,192 leaves. Try flipping a bit.</>,
  <>The signature supplies <strong>one secret value and 13 sibling hashes</strong> per tree.</>,
  <>Hash each revealed secret at its selected address with <i>F</i> to get <strong>ten leaves</strong>.</>,
  <>Hash each leaf with its siblings, one level at a time. <strong>Open a tree</strong> to see all 13 steps.</>,
  <>Hash the ten roots in order. A <strong>WOTS-TW</strong> key in the hypertree signs these 16 bytes.</>,
]
type Open = (topic:ForsTopic,height?:number,bit?:number)=>void
type Detail = {topic:ForsTopic,height:number,bit?:number}
function PathHint({tree,step}:{tree:ForsTree,step:number}) {
  const verification=useVerification()
  if (!step) return verification ? <>Read the secret and 13 siblings from the signature. Start at <strong>leaf {tree.position}</strong>.</>
    : <>The signer uses the PRF to derive the secret for <strong>leaf {tree.position}</strong>. Hash it with F to start the path.</>
  if (step===1) return <>Hash the revealed secret with <i>F</i> at its address to recover <strong>leaf {tree.position}</strong>.</>
  if (step===FORS_HEIGHT+1) return <>This is <strong>root {tree.number}</strong>. Combine it with the other nine roots to get the FORS public key.</>
  const right=tree.bits[FORS_HEIGHT-(step-1)]==='1'
  return <>Bit <strong>{Number(right)}</strong> puts the current node on the <strong>{right?'right':'left'}</strong>. Hash {right?'sibling '+(step-1):'the current node'} first.</>
}

function TreePicker({n,pick,changed}:{n:number,pick:(i:number)=>void,changed:number|null}) {
  return <div className="fs-pick-tree" role="group" aria-label="Choose a FORS tree">
    <span>Tree</span>
    {treeNumbers.map(i=><button key={i} aria-label={'Tree '+i} aria-pressed={n===i}
      className={changed===i?'flipped':''} onClick={()=>pick(i)}>{i}</button>)}
  </div>
}

function Value({name,hash}:{name:string,hash:Uint8Array}) {
  return <span className="hp-value">{name}<code>{prefix(hash)}</code></span>
}

export function ForsReadout({digest,tree,publicKey,step,changedBit,flip,open,zoom,pause,expanded,inspecting}:{
  expanded?:ForsTopic,inspecting?:boolean,
  digest:string,tree:ForsTree,publicKey:Uint8Array,step:number,changedBit:number|null,flip?:(i:number)=>void,
  open:Open,zoom:()=>void,pause:()=>void
}) {
  const verification=useVerification()
  const signing=useSigningNavigation()??verification
  const n=tree.number
  const secret=<button onClick={()=>open('secret')} aria-label={(verification?'Read the secret for tree ':'Derive the secret for tree ')+n} aria-controls="calculation-panel">
    <Value name="Secret" hash={tree.preimage}/><Icon name="plus" size={12}/>
  </button>
  const leaf=<button onClick={()=>open('hash',0)} aria-controls="calculation-panel" aria-label="Calculate the leaf hash">
    <Value name={'Leaf '+tree.position} hash={tree.path[0]}/><Icon name="plus" size={12}/>
  </button>
  const arrow=<span className="hp-op">→</span>
  const inspect=<ForsPathPreview tree={tree} open={zoom}/>
  if (step<2) {
    if (expanded==='digest') return null
    const data=splitDigest(decodeHex(digest))
    const range=data.leaves[n]
    return <div className="fs-digest-row">
      <button className="fs-bit-source" aria-controls="calculation-panel" onClick={()=>open('digest')}>
        <span>Bits {range.start}–{range.end-1} <Icon name="inspect" size={14}/></span>
        <small>{flip?'Flip a bit':'Trace digest'}</small>
      </button>
      <div className="fs-byte-window">
        <ByteWindow data={data} range={range} changedBit={changedBit??undefined}
          flip={flip} reveal={flip?undefined:bit=>open('digest',0,bit)}/>
      </div>
      <div className="fs-number">{arrow} Leaf <b>{tree.position}</b></div>
      {!inspecting && <BipCode pause={pause} steps={choiceSteps(data,{kind:'fors',index:n},!!signing&&!verification)}/>}
      {inspect}
    </div>
  }
  if (step===2) {
    return <div className="hp-equation fs-packet">
      {secret}
      <span className="fs-plus">+</span>
      <span className="fs-count">13 siblings</span>
      <div className="fs-sibling-list" role="group" aria-label="13 supplied siblings">
        {forkHeights.map(i=><button key={i} aria-controls="calculation-panel" onClick={()=>open('sibling',i)}
          title={'S'+i+' · '+prefix(tree.siblings[i-1])} aria-label={'Inspect sibling '+i}>
          <b>S</b>{i}</button>)}
      </div>
      <span className="fs-subtotal">= 224 B</span>
      {inspect}
    </div>
  }
  if (step===5) {
    return <div className="hp-equation fs-final">
      <div className="hp-sequence hp-leaf-input">
        <button className="fs-key-formula" onClick={()=>open('key')} aria-controls="calculation-panel">
          <i>T<sub>k</sub></i>(<span>Root 0 ∥ … ∥ Root 9</span>)
        </button>
        {arrow}
        <button onClick={()=>open('key')} aria-controls="calculation-panel">
          <Value name="FORS key" hash={publicKey}/> <Icon name="plus" size={12}/>
        </button>
        <span className="fs-to-layer">{arrow} WOTS-TW · Layer 0</span>
      </div>
      {changedBit!==null ? <button className="hp-action" onClick={()=>open('compare')} aria-controls="calculation-panel">
        Compare <Icon name="plus" size={14}/>
      </button> : <a className="hp-action" href={signing?.hypertree??'#hypertree'}>Hypertree <Icon name="right" size={13}/></a>}
    </div>
  }
  return <div className="hp-equation">
    <div className="hp-sequence hp-leaf-input">
      {secret}{arrow}<button className="hp-key fs-f" onClick={()=>open('hash',0)} aria-controls="calculation-panel"><i>F</i></button>
      {arrow}{leaf}
      <span className="fs-hashes">{arrow}
        <button onClick={zoom}>13 hashes</button>{arrow}
        <button onClick={()=>open('hash',FORS_HEIGHT)} aria-controls="calculation-panel">
          <Value name={'Root '+n} hash={tree.root}/><Icon name="plus" size={12}/>
        </button>
      </span>
    </div>
    {inspect}
  </div>
}

export function ForsLesson({sample,initialTree,initialStep,returnToHyper}:{
  sample:HyperExample,initialTree?:number,initialStep?:number,returnToHyper?:(tree:number,collect:boolean)=>void
}) {
  const signingBack=useSigningNavigation()?.back
  const verification=useVerification()
  const [n,pick]=useState(initialTree??0)
  const [detail,setDetail]=useState(initialTree!==undefined)
  const [dialog,setDialog]=useState<Detail|null>(null)
  const [change,setChange]=useState<Experiment|null>(null)
  const [pending,setPending]=useState<number|null>(null)
  const [failed,setFailed]=useState(false)
  const saved=useRef({step:0,at:1,fromPreview:false})
  const focusNext=useRef<string|null>(returnToHyper?'.fs-back':null)
  const p=useDiagramPlayer(detail?FORS_HEIGHT+1:stages.length-1,
    i=>detail?(i?1380:790):duration[i],initialStep)
  const original=sample.proof.forest
  const forest=change?.proof.forest ?? original
  const digest=displayedDigest(sample,change)
  const tree=forest.trees[n]
  const changed=change?Math.floor(change.bit/FORS_HEIGHT):null
  function restore() {
    if (dialog?.topic==='compare') setDialog(null)
    setPending(null)
    setChange(null)
    setFailed(false)
    p.pause()
  }
  const flip=(bit:number)=>{
    p.pause()
    if (bit===change?.bit || pending===bit) restore()
    else {setFailed(false);setPending(bit)}
  }
  useEffect(()=>{
    if (pending===null) return
    let keep=true
    changeForsBit(sample.sig,original,pending).then(proof=>{
      if (keep) {setChange({bit:pending,proof});setPending(null)}
    },()=>{if (keep) {setPending(null);setFailed(true)}})
    return ()=>{keep=false}
  },[pending,sample,original])
  function open(topic:ForsTopic,height=0,bit?:number) {
    if (detail && (topic==='hash'||topic==='sibling')) p.jump(height+1)
    else if (detail && topic==='secret') p.jump(0)
    else p.pause()
    // The proof always has a live equation. Only auxiliary views cover it.
    setDialog(detail && (topic==='hash'||topic==='secret') ? null : {topic,height,bit})
  }
  function choose(i:number) {
    if(!detail && p.step>=2)p.jump(1)
    else p.pause()
    pick(i)
    if (dialog?.topic==='digest'&&dialog.bit!==undefined) setDialog({...dialog,bit:undefined})
    // On short screens the choice may be above the fold while its bytes are below it.
    if(!detail)requestAnimationFrame(()=>{
      p.root.current?.querySelector('.fs-digest-row')?.scrollIntoView({block:'nearest'})
    })
  }
  function zoom(i:number,fromPreview=false) {
    setDialog(null)
    saved.current={step:p.step,at:p.progress.current,fromPreview}
    focusNext.current='.fs-back'
    setDetail(true)
    pick(i)
    p.seek(0)
  }
  function back(collect=false) {
    setDialog(null)
    if (returnToHyper) {returnToHyper(n,collect);return}
    focusNext.current=collect?'.fs-merge':saved.current.fromPreview?'.fs-path-preview':'.fs-group[aria-pressed="true"]'
    setDetail(false)
    if (collect) p.animate(stages.length-1)
    else p.seek(saved.current.step,saved.current.at)
  }
  useLayoutEffect(()=>{
    if (!focusNext.current) return
    const target=p.root.current?.querySelector<HTMLElement>(focusNext.current)
    target?.focus({preventScroll:true})
    focusNext.current=null
    window.scrollTo(0,0)
    target?.scrollIntoView({block:'nearest'})
  },[detail,p.root])
  useEffect(()=>{
    function keydown(e:KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey ||
        e.target instanceof HTMLSelectElement || document.querySelector('dialog[open], .block-menu')) return
      if (e.key==='Escape' && !e.repeat && (detail || signingBack || verification)) {
        e.preventDefault()
        if (detail) back()
        else (signingBack??verification?.back)?.()
      } else if (e.target instanceof HTMLInputElement) return
      else if (e.key===' ' && e.target===document.body) {
        e.preventDefault()
        if (!e.repeat) p.play()
      } else if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
        e.preventDefault()
        p.jump(p.step+(e.key==='ArrowLeft'?-1:1))
      } else if (e.key==='ArrowUp' || e.key==='ArrowDown') {
        e.preventDefault()
        const next=(n+(e.key==='ArrowUp'?-1:1)+FORS_COUNT)%FORS_COUNT
        choose(next)
      }
    }
    document.addEventListener('keydown',keydown)
    return ()=>document.removeEventListener('keydown',keydown)
  })
  const height=p.step-1
  const current:Detail|null = dialog ?? (detail ? {topic:height<0?'secret':'hash',height:Math.max(0,height)} : null)
  const pairAction=detail && !dialog && (height<0
    ? <button className="hp-action" onClick={()=>open('hash',0)}>Leaf hash <Icon name="right" size={14}/></button>
    : height===0
    ? <button className="hp-action" onClick={()=>open('secret')}>{verification?'Secret':'PRF'} <Icon name="inspect" size={14}/></button>
    : height===FORS_HEIGHT
    ? <button className="hp-action" onClick={()=>back(true)}>All roots <Icon name="right" size={14}/></button>
    : <button className="hp-action" onClick={()=>open('sibling',height)} aria-controls="calculation-panel">
        Sibling {height} <Icon name="inspect" size={14}/>
      </button>)
  const labels=detail?steps:stages
  const name=(i:number)=>detail && i>1?'Hash '+(i-1)+' with sibling '+(i-1):labels[i]
  return <>
    <Header page={verification?'verification':signingBack?'signing':returnToHyper?'hypertree':'fors'} path={signingBack||verification?'stateless':undefined} inFors={!!returnToHyper || !!signingBack || !!verification} pause={p.pause}/>
    <main className="fs-lesson">
      <div className="hp-title">
        <h1>FORS</h1>
        <p>{failed ? <>Couldn’t recompute this choice. <button onClick={restore}>Restore original</button></>
          : pending!==null ? 'Recomputing the FORS key and the five hypertree layers…'
          : change && changed!==null ? <>Bit {change.bit} changed <strong>tree {changed}</strong> from leaf {original.trees[changed].position} to {forest.trees[changed].position}.
            <button onClick={()=>open('compare')} aria-controls="calculation-panel">Compare</button> <button onClick={restore}>Restore bit</button></>
          : detail ? <PathHint tree={tree} step={p.step}/>
          : (signingBack || verification) && p.step===1 ? <>Read <strong>13 bits</strong> per tree to choose one of 8,192 leaves.</>
          : signingBack && p.step===2 ? <>For each tree, include <strong>one secret value</strong> and <strong>13 sibling hashes</strong> in the signature.</>
          : explain[p.step]}</p>
        <div className="sg-actions">
        {verification && <button className="kp-back sg-back" onClick={verification.back}><Icon name="left" size={15}/>Verification</button>}
        {signingBack && <button className="kp-back sg-back" onClick={signingBack}><Icon name="left" size={15}/>Signing</button>}
        {detail&&<TreeLocator tree={n} digest={digest} trace={()=>open('digest')} leaf={tree.position} height={Math.max(0,p.step-1)}
          pause={p.pause} preview={h=>p.jump(h+1)} jump={h=>open('hash',h)}/>}
        <button className="hp-bytes-link" onClick={()=>open('bytes')} aria-controls="calculation-panel">
          {detail && '224 B × 10 = '}2,240 bytes <Icon name="plus" size={14}/>
        </button>
        </div>
      </div>
      <div data-diagram className={'fs-stage'+(detail?' fs-detail':'')} ref={p.root}>
        <div className="hp-tools fs-tools">
          {detail ? <>
            <button className="hp-back fs-back" onClick={()=>back()}><Icon name="left" size={15}/> {returnToHyper?'Hypertree':'All trees'}</button>
            <TreePicker n={n} pick={choose} changed={changed}/>
            <span className="fs-legend fs-siblings"><i/> Sibling</span>
          </> : <>
            <span className="fs-legend fs-circles"><i/> Tree root</span>
            <span className="fs-legend fs-squares"><i/> Chosen leaf</span>
            <span className="fs-legend fs-wedge" title="Four groups of 2,048 leaves per tree">
              <svg viewBox="0 0 20 13" width="20" height="13" aria-hidden="true"><path d="M1 12 10 1 19 12Z"/></svg>
              <span>4 × 2,048 leaves</span>
            </span>
          </>}
          <button className="fs-digest" onClick={()=>open(detail?'digest':'message')} aria-controls="calculation-panel">
            {detail ? <span>Digest bits</span> : <><span className="fs-meet">“{sample.message}” → </span>Digest</>}
            <Icon name="plus" size={14}/>
          </button>
        </div>
        {detail ? <ForsPath digest={()=>open('digest')} branch={tree} step={p.step} edited={changed===n}
          changedBit={change && changed===n ? change.bit%FORS_HEIGHT : null}
          jump={i=>open('hash',i-1)} secret={()=>open('secret')} inspect={h=>open('hash',h)} sibling={h=>open('sibling',h)}/>
          : <ForestView collecting={dialog?.topic==='key'||dialog?.topic==='compare'} forest={forest} stage={p.step} selected={n} changed={changed}
            choose={choose} zoom={zoom} aggregate={()=>open('key')} digest={()=>open('digest')} compare={()=>open('compare')}/>}
        {!detail && <ForsReadout pause={p.pause} expanded={dialog?.topic} inspecting={!!dialog} digest={digest} publicKey={forest.publicKey} {...{tree,open}} flip={signingBack||verification?undefined:flip} step={p.step} changedBit={change?.bit??null}
          zoom={()=>zoom(n,true)}/>}
        <p className="sr-only" aria-live="polite">
          Tree {n}, leaf {tree.position}. {name(p.step)}.
          {change && 'Bit '+change.bit+' changed. The rebuilt stateless root differs from the expected root.'}
        </p>
        <DiagramControls player={p} labels={labels} reset={()=>{setDialog(null);restore();p.jump(0)}}
          label={detail?'Follow a FORS proof':'Explore the FORS forest'} resetLabel="Reset FORS"
          slider={detail?'Hash step':'FORS stage'} buttonName={name}
          stage={i=>detail?<b className="fs-step" data-short={i===0?'sk':i===1?'F':i-1}>{labels[i]}</b>:
            <b className="fs-label" data-short={['Digest','Indices','Proof','Leaves','Roots','Key'][i]}>{labels[i]}</b>}/>
      </div>
    </main>
    {current && (current.topic!=='compare'||change) && <ForsDetails {...{sample,change,n,pairAction,...current}} inspect={open}
      selectTree={i=>{p.pause();pick(i);if(dialog?.bit!==undefined)setDialog({...dialog,bit:undefined})}} flip={signingBack||verification?undefined:flip}
      close={dialog?()=>setDialog(null):undefined} pause={p.pause}
      onFors={i=>{setDialog(null);if(detail){choose(i);p.jump(1)}else zoom(i)}}/>}
  </>
}
