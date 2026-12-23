import { useVerification } from './VerificationNavigation.ts'
import { useSigningNavigation } from './SigningNavigation.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Header } from './Lesson.tsx'
import { ForestView } from './ForestView.tsx'
import { ForsLesson, ForsReadout } from './ForsLesson.tsx'
import { ForsDetails, type ForsTopic } from './ForsDetails.tsx'
import { Icon } from './Icons.tsx'
import { SignerChains } from './SignerChains.tsx'
import { ChainLesson } from './ChainLesson.tsx'
import { LayerCount, LayerForest, LayerProof, MiniLayers } from './LayerForest.tsx'
import { BalancedXmss } from './BalancedXmss.tsx'
import { HyperDetails, type HyperTopic } from './HyperDetails.tsx'
import { HyperControls, useHyperPlayer, type HyperPlayer } from './HyperPlayer.tsx'
import { TOP, type HyperExample } from './hyperPath.ts'
import type { TwChains } from './wotsTw.ts'
import type { FxTree } from './fxmss.ts'
import { childTree, numberLabel } from './hyperStructure.ts'
import { TOP_LEAVES, XMSS_HEIGHT } from './xmss.ts'
import { hex } from './wots.ts'
import { KeyEquation } from './Equation.tsx'
import './hyperLesson.css'
import './hyperStructure.css'

type Topic = {topic:HyperTopic, height:number, n:number}
type Actions = {
  p:HyperPlayer, sample:HyperExample, open:(topic:HyperTopic,height?:number,n?:number)=>void,
  zoom:(n:number)=>void, chains:()=>void, change:()=>void, finish?:()=>void
}
function Value({name,hash}:{name:string,hash:string}) {
  return <span className="hp-value">{name} <code>{hash.slice(0,8)}…</code></span>
}

function Readout({sample,p,open,zoom,chains,change,finish}:Actions) {
  const n = p.current
  const verification=useVerification()
  const step = sample.proof.layers[n]
  const input = <button onClick={()=>n ? open('hash',XMSS_HEIGHT,n-1) : open('fors')} aria-controls="calculation-panel">
    <Value name={n ? 'Root '+(n-1) : 'FORS key'} hash={step.signed}/>
  </button>
  if (p.step===p.end) {
    if (finish) return <div className="hp-equation hp-check">
      <button className="hp-comparison" onClick={()=>open('bytes')} aria-controls="calculation-panel">
        5 × (560 + 144) = <strong>3,520 B</strong> <Icon name="plus" size={14}/>
      </button>
      <button className="hp-action" onClick={finish}>Signature <Icon name="right" size={14}/></button>
    </div>
    return <div className="hp-equation hp-check">
      <button className="hp-comparison" onClick={()=>open('check')} aria-controls="calculation-panel">
        <Value name="Rebuilt" hash={sample.proof.root}/>
        <strong>{sample.valid ? '=  Match' : '≠  Mismatch'}</strong>
        <Value name="Expected" hash={sample.expected}/>
        <Icon name="plus" size={14}/>
      </button>
      {verification?<button className="hp-action" onClick={verification.finish}>Result <Icon name="right" size={14}/></button>
        :<button className="hp-action" onClick={change}>{sample.valid ? 'Flip last bit' : 'Restore bit'}</button>}
    </div>
  }
  return <div className="hp-equation">
    <div className="hp-sequence">
      {input}
      <span className="hp-op">→</span>
      <button className="hp-key hp-open-chains" onClick={chains} aria-label={'Explore the 35 WOTS-TW chains of leaf '+step.key}>
        WOTS-TW <Icon name="inspect" size={14}/>
      </button>
      <span className="hp-op">→</span>
      <button onClick={chains}><Value name={'Leaf '+step.key} hash={hex(step.path[0])}/></button>
      <span className="hp-op">→</span>
      <button className="hp-climb-label" onClick={()=>zoom(n)}>9 hashes</button>
      <span className="hp-op hp-climb-label">→</span>
      <button onClick={()=>open('hash')} aria-controls="calculation-panel"><Value name={'Root '+n} hash={step.root}/></button>
    </div>
    <button className="hp-action" onClick={()=>zoom(n)}>Open layer {n} <Icon name="inspect" size={14}/></button>
  </div>
}

export function HyperLesson({tree,data,initialLayer,initialForest,initialStep,initialChain,initialPosition,finish}:{
  tree:FxTree, data:{original:HyperExample,changed?:HyperExample,keys:TwChains[]}, initialLayer?:number, initialForest?:boolean,
  initialStep?:number, initialChain?:number, initialPosition?:number, finish?:()=>void
}) {
  const signingBack=useSigningNavigation()?.back
  const verification=useVerification()
  const p = useHyperPlayer(initialLayer,initialForest,initialStep)
  const [chosen,pick] = useState(0)
  const [inFors,showPath] = useState(false)
  const [forsDialog,setForsDialog] = useState<{topic:ForsTopic,height:number,bit?:number}|null>(null)
  const [isolated,isolate] = useState(false)
  const [pathOnly,focusPath] = useState(!!initialStep || initialChain!==undefined)
  const [preview,browse] = useState<{leaf:number,height:number}>()
  const [edited,edit] = useState(false)
  const [inChains,showChains] = useState(initialChain!==undefined)
  const [dialog,setDialog] = useState<Topic|null>(null)
  const focusNext = useRef<string | null>(null)
  const beforeForest = useRef(0)
  const fromTreePreview = useRef(false)
  const sample = edited && data.changed ? data.changed : data.original
  const n = p.current
  const forest = sample.proof.forest
  const readingFors = p.joined && p.step<p.offset
  const {tree:id,key} = sample.proof.layers[n]
  function clearDetail() {
    setDialog(null)
    setForsDialog(null)
  }
  function chooseLeaf(leaf:number){
    clearDetail()
    p.pause()
    if(leaf===key){
      browse(undefined)
      p.jump(0)
    } else browse({leaf,height:0})
  }
  function restoreExample(){
    browse(undefined)
    p.root.current?.querySelector<HTMLInputElement>('.hx-scrub')?.focus({preventScroll:true})
  }
  function open(topic:HyperTopic,height=XMSS_HEIGHT,layer=n) {
    setForsDialog(null)
    if (topic==='hash'&&p.detail&&layer===n) {
      setDialog(null)
      p.jump(height)
      return
    }
    if (topic==='hash'&&!p.detail) p.trace(layer+1)
    else p.pause()
    setDialog({topic,height,n:topic==='fors'?chosen:layer})
  }
  function inspectFors(topic:ForsTopic,height=0,bit?:number) {
    p.pause()
    setDialog(null)
    setForsDialog({topic,height,bit})
  }
  function openTree(i:number,fromPreview=false) {
    fromTreePreview.current=fromPreview
    clearDetail()
    p.pause()
    pick(i)
    showPath(true)
  }
  function returnToHyper(i:number,collect:boolean) {
    pick(i)
    showPath(false)
    focusNext.current=collect?'.fs-merge':fromTreePreview.current?'.fs-path-preview':'.fs-group[aria-pressed="true"]'
    if (collect) p.animate(p.offset)
  }
  function toggleForest() {
    clearDetail()
    if (!p.joined) beforeForest.current=window.scrollY
    focusNext.current='.hp-fors-toggle'
    p.toggleForest()
  }
  function zoom(layer:number,only=isolated) {
    clearDetail()
    browse(undefined)
    if (!p.detail) {
      focusNext.current = '.hp-back'
      focusPath(only)
    }
    p.zoom(layer)
  }
  function advance() {
    clearDetail()
    if (n<TOP) {
      focusNext.current = '.hp-open-chains'
      p.zoom(n+1)
    } else {
      focusNext.current = '.hp-comparison'
      p.back(true)
    }
  }
  function bridge(layer:number) {
    if (layer!==n || readingFors) p.trace(layer+1)
    chains()
  }
  function chains() {
    clearDetail()
    p.pause()
    focusNext.current = signingBack ? '.sg-back' : '.hp-crumb button'
    showChains(true)
  }
  function back() {
    clearDetail()
    browse(undefined)
    focusNext.current = inChains ? '.hp-open-chains' : '.hp-zoom[data-layer="'+n+'"]'
    if (inChains) showChains(false)
    else p.back()
  }
  useLayoutEffect(()=>{
    if (!focusNext.current) return
    const target=document.querySelector<HTMLElement>(focusNext.current)
    target?.focus({preventScroll:true})
    focusNext.current = null
    if (p.joined && !inChains && !inFors) {
      p.root.current?.scrollIntoView({block:'end'})
      target?.scrollIntoView({block:'nearest'})
    } else if (target?.matches('.hp-fors-toggle')) {
      window.scrollTo(0,beforeForest.current)
      target.scrollIntoView({block:'nearest'})
    } else {
      window.scrollTo(0,0)
      if (target?.matches('.hp-open-chains')) target.scrollIntoView({block:'nearest'})
    }
  },[inChains,inFors,p.detail,p.joined,n,p.root])

  // Keep the relevant end of the combined diagram visible on entry
  // and when playback crosses the shared public key.
  const onForestSide=p.frame===0
  useEffect(()=>{
    if (!p.joined || inFors || inChains) return
    const stage=p.root.current
    if (!stage) return
    if (onForestSide) stage.scrollIntoView({block:'end'})
    else if (stage.offsetHeight>window.innerHeight) stage.querySelector('.hp-forest')?.scrollIntoView({block:'nearest'})
  },[p.joined,onForestSide,inChains,inFors,p.root])
  useEffect(()=>{
    if (inChains || inFors) return
    function keydown(e:KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey ||
        e.target instanceof HTMLSelectElement || document.querySelector('dialog[open], .block-menu')) return
      if (e.target instanceof HTMLInputElement && e.key!=='Escape') return
      if(preview){
        if(e.key==='Escape') { e.preventDefault(); restoreExample() }
        else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          e.preventDefault()
          browse({...preview,height:Math.max(0,Math.min(XMSS_HEIGHT,preview.height+(e.key==='ArrowUp'?1:-1)))})
        }
        return
      }
      if (e.key === 'Escape' && !e.repeat && (p.detail || p.joined || signingBack || verification)) {
        e.preventDefault()
        if (p.detail) back()
        else if (p.joined) toggleForest()
        else (signingBack??verification?.back)?.()
      } else if (e.key===' ' && e.target===document.body) {
        e.preventDefault()
        if (!e.repeat) p.play()
      } else if (['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].includes(e.key)) {
        e.preventDefault()
        p.jump(p.step+(['ArrowUp','ArrowRight'].includes(e.key) ? 1 : -1))
      }
    }
    document.addEventListener('keydown',keydown)
    return ()=>document.removeEventListener('keydown',keydown)
  })
  if (inFors) return <ForsLesson sample={sample} initialTree={chosen} returnToHyper={returnToHyper}/>
  if (inChains && signingBack) return <SignerChains chains={data.keys[n]} initialChain={initialLayer===n?initialChain:undefined} back={back} returnTo={p.detail?'Layer '+n:'Hypertree'}/>
  if (inChains) return <ChainLesson chains={data.keys[n]} back={back} verifying={!!verification}
    initialChain={initialLayer===n?initialChain:undefined} initialPosition={initialPosition} header={pause=><>
    <Header page={verification?'verification':'hypertree'} path={verification?'stateless':undefined} pause={pause} inChains/>
    <div className="hp-crumb">
      <button className="sg-back" onClick={back}><Icon name="left" size={15}/> {p.detail ? 'Layer '+n : 'Hypertree'}</button>
      <span>{!p.detail && <span className="hp-where">Layer {n} · </span>}Tree {id} · Leaf {key}</span>
      <span>{n===0 ? 'FORS public key' : 'Layer '+(n-1)+' root'} → WOTS-TW</span>
    </div>
  </>}/>
  const change = () => { p.pause(); edit(!edited) }
  const reset = () => { clearDetail(); edit(false); p.reset() }
  // Only the signed path has known hash inputs. Other leaves are address previews.
  const live = p.detail && !preview && !dialog && !forsDialog
  const current:Topic|null = dialog ?? (live && p.step>0 ? {topic:'hash',height:p.step,n} : null)
  const pairAction = p.detail && p.step===XMSS_HEIGHT && <button className="hp-action" onClick={advance}>
    {n===TOP ? finish?'Finish':'Check roots' : 'Layer '+(n+1)} <Icon name="right" size={14}/>
  </button>
  return <>
    <Header page={verification?'verification':signingBack?'signing':'hypertree'} path={signingBack||verification?'stateless':undefined} pause={p.pause}/>
    <main className={'hp-lesson'+(sample.edit==='signature' ? ' hp-mismatch' : '')+(p.joined?' hp-joined':'')}>
      <div className="hp-title">
        <h1>Hypertree</h1>
        <p>{preview ? <>Exploring <strong>leaf {preview.leaf}</strong>. The signature uses leaf {key}.</>
          : verification && sample.edit==='signature' && (p.detail || p.step!==p.end)
          ? <>One bit changed in <strong>layer 4, sibling 9</strong>. Only the last hash changes.</>
          : verification && sample.edit==='message' && !p.detail
          ? <>The edited message selects a <strong>different path</strong> through the same signature.</>
          : verification && !p.detail && !p.joined
          ? <>Recover a WOTS-TW key and climb <strong>nine levels</strong> in each tree, starting at layer 0.</>
          : edited && (p.detail || p.step!==p.end)
          ? <>One bit in <strong>layer 4, sibling 9</strong> has changed. <button onClick={change}>Restore bit</button></>
          : finish && !p.detail && p.step===p.end
          ? <>Each layer contributes <strong>560 bytes</strong> from WOTS-TW and <strong>144 bytes</strong> from its nine siblings.</>
          : finish && p.detail && p.step===XMSS_HEIGHT && n===TOP
          ? <>This is the <strong>stateless root</strong>. Pack all five XMSS signatures in order, starting at layer 0.</>
          : p.detail && !pathOnly ? <>Each split doubles the node count. Nine splits give <strong className="hp-power">2<sup>{XMSS_HEIGHT}</sup> = {TOP_LEAVES} leaves.</strong></>
          : p.detail ? p.step===XMSS_HEIGHT
          ? n===TOP ? <>Compare this root with the <strong>stateless root</strong> in the public key.</>
            : <>The WOTS-TW key at <strong>leaf {sample.proof.layers[n+1].key} in layer {n+1}</strong> signs this root.</>
          : <>Follow leaf {key} to the root. <strong>Nine striped siblings</strong> represent the rest of the balanced tree.</>
          : p.joined ? <>Ten FORS roots form <strong>one key</strong>. WOTS-TW at <strong>leaf {sample.proof.layers[0].key}</strong> signs it in layer 0.</>
          : <>Five layers of balanced XMSS trees. Each tree has height {XMSS_HEIGHT} and{' '}
            <button data-diagram className="hp-leaf-count" onClick={()=>zoom(n,false)} aria-label={'Open layer '+n+' to see how 9 splits give 512 leaves'}>
              <span>2<sup>{XMSS_HEIGHT}</sup> = {TOP_LEAVES} leaves</span><Icon name="inspect" size={14}/>
            </button></>}</p>
        <div className="sg-actions">
        {verification && <button className="kp-back sg-back" onClick={verification.back}><Icon name="left" size={15}/>Verification</button>}
        {signingBack && <button className="kp-back sg-back" onClick={signingBack}><Icon name="left" size={15}/>Signing</button>}
        <button className="hp-bytes-link" onClick={()=>open('bytes')} aria-controls="calculation-panel">
          3,520 bytes <Icon name="plus" size={14}/>
        </button>
        </div>
      </div>
      <div data-diagram ref={p.root} className="hp-stage">
        <div className="hp-tools">
          {p.detail ? <>
            <button className="hp-back" onClick={back}><Icon name="left" size={16}/> Five layers</button>
            <span className="hp-tree-name">Layer {n} <small>· Tree {numberLabel(id)} <span>· <LayerCount layer={n}/> {n===TOP?'tree':'trees'} total</span></small></span>
            {pathOnly&&<span className="hp-keymark"><i/> Sibling</span>}
          </> : <>
            <span className="hp-keymark sign"><i/> WOTS-TW signature</span>
            <span className="hp-keymark hashes"><i/> XMSS hashes</span>
            <span className="hp-scale-note">Each upper leaf signs one root below.</span>
          </>}
          <button className="hp-address" onClick={()=>open('address')} aria-controls="calculation-panel">
            <span>How leaves are chosen</span><span>Leaf index</span> <Icon name="plus" size={14}/>
          </button>
          <label className="proof-only">
            <input type="checkbox" checked={p.detail?pathOnly:isolated}
              onChange={e=>{browse(undefined);p.detail?focusPath(e.target.checked):isolate(e.target.checked)}}/>
            <span aria-hidden="true"/> Path only
          </label>
        </div>
        {p.detail && !pathOnly ? <BalancedXmss layer={n} step={sample.proof.layers[n]}
          height={preview?.height??p.step} leaf={preview?.leaf??key} choose={chooseLeaf}
          explainCount={()=>open('counts')}
          jump={h=>{if(preview)browse({...preview,height:h});else{clearDetail();p.jump(h)}}}
          inspect={h=>open('hash',h)} chains={chains}>
          <MiniLayers layer={n} proof={sample.proof} zoom={zoom}/>
        </BalancedXmss>
          : p.detail ? <LayerProof proof={sample.proof} layer={n} frame={p.step} jump={h=>{clearDetail();p.jump(h)}} zoom={zoom}
          inspect={h=>open('hash',h)} chains={chains}/>
          : <LayerForest focusLayer={dialog?.topic==='address'||dialog?.topic==='counts'?dialog.n:dialog?.topic==='fors'?-1:undefined}
            counting={dialog?.topic==='counts'} proof={sample.proof} expected={sample.expected} frame={p.frame} isolated={isolated}
            jump={i=>{clearDetail();p.trace(i)}} zoom={zoom} input={()=>open('fors')} output={()=>{p.jump(p.end);open('public')}}
            expanded={p.joined} toggleForest={toggleForest} bytes={()=>inspectFors('bytes')}
            bits={i=>open('address',XMSS_HEIGHT,i)} countTrees={i=>open('counts',XMSS_HEIGHT,i)} bridge={bridge} root={i=>open('hash',XMSS_HEIGHT,i)}/>}
        <div id="hp-fors" hidden={!p.joined}>
          {p.joined && <ForestView joined collecting={dialog?.topic==='fors'} frozen={p.frame>0} forest={forest} stage={p.forestStage} selected={chosen}
            choose={i=>{if(dialog)setDialog(null);pick(i);p.jump(0)}} zoom={openTree}
            aggregate={()=>open('fors')} digest={()=>inspectFors('digest')}/>}
        </div>
        <div className="hp-foot">
          {preview ? <div className="hp-equation hp-preview">
            <strong>Address preview</strong>
            <span>{n>0?<code>{numberLabel(id)} × {TOP_LEAVES} + {preview.leaf} = {numberLabel(childTree(n,id,preview.leaf))}</code>
              :'Each leaf has its own FORS address.'}</span>
            <button className="hp-action" onClick={restoreExample}>Return to leaf {key} <Icon name="replay" size={14}/></button>
          </div> : readingFors ? <div className="fs-stage">
            <ForsReadout pause={p.pause} expanded={forsDialog?.topic} inspecting={!!(dialog||forsDialog)} digest={sample.digest} tree={forest.trees[chosen]} publicKey={forest.publicKey} step={p.forestStage}
              changedBit={null} open={inspectFors} zoom={()=>openTree(chosen,true)}/>
          </div> : !p.detail && <Readout {...{p,sample,open,zoom,chains,change,finish}}/>}
          <p className="sr-only" aria-live="polite">{preview ? 'Previewing leaf '+preview.leaf+' at height '+preview.height : p.detail
            ? 'Layer '+n+' · '+(p.step ? 'Hash with sibling '+p.step : 'Start at leaf '+key)
            : p.step===p.end ? finish ? 'Five XMSS signatures, 3,520 bytes' : sample.valid ? 'The roots match' : 'The roots differ'
              : readingFors ? 'FORS · '+p.labels[p.step]+' · tree '+chosen+' · leaf '+forest.trees[chosen].position
              : p.frame ? 'Layer '+n+' · tree '+id+' · leaf '+key : 'Start with the FORS public key'}</p>
          {!preview&&<HyperControls player={p} reset={reset} signing={!!finish}/>}
        </div>
      </div>
    </main>
    {forsDialog && <ForsDetails {...forsDialog} inspect={inspectFors} selectTree={i=>{p.pause();pick(i)}} n={chosen} sample={sample} change={null} close={()=>setForsDialog(null)}
      onFors={i=>{setForsDialog(null);openTree(i)}}/>}
    {live && p.step===0 && <KeyEquation chains={data.keys[n]} persistent asLeaf pause={p.pause} controls={<>
      <button className="hp-action" onClick={()=>n ? open('hash',XMSS_HEIGHT,n-1) : open('fors')} aria-controls="calculation-panel">
        Signs {n ? 'root '+(n-1) : 'FORS key'} <Icon name="inspect" size={14}/>
      </button>
    </>}/>}
    {current && <HyperDetails {...current} pairAction={live&&pairAction}
      onHeight={h=>open('hash',h,current.n)} tree={tree} sample={sample} pause={p.pause} close={dialog?()=>setDialog(null):undefined}
      onLayer={i=>{setDialog(null);zoom(i)}}/>}
  </>
}
