import { useEffect, useState } from 'react'
import { HypertreeMap } from './HypertreeMap.tsx'
import { Calculation as Detail } from './Calculation.tsx'
import { PublicKey } from './KeyGeneration.tsx'
import { TwInspector, XmssHash } from './XmssDetails.tsx'
import { BipCode } from './BipCode.tsx'
import { step as code, tipSteps } from './bipSteps.ts'
import { Field } from './Equation.tsx'
import { Icon } from './Icons.tsx'
import { hex, seedBlock } from './wots.ts'
import { statelessInputs } from './xmss.ts'
import { traceExample, type Walkthrough } from './walkthrough.ts'
import { publicKeyFields } from './generationPlan.ts'
import type { FxTree } from './fxmss.ts'
import './hypertree.css'

type Proof = Extract<Walkthrough['proof'], {kind:'stateless'}>
type Link = Proof['layers'][number]
type Topic = 'seeds' | 'leaves' | 'root' | 'input' | 'leaf' | 'hash'
const titles = {
  seeds:'Chain starts · leaf 0', leaves:'One of 512 leaves · leaf 0', root:'The public key',
  input:'What this tree signs', leaf:'The WOTS-TW leaf', hash:'Nine hashes to the root',
}
const short = (value:string) => value.slice(0,8)+'…'

function LevelHashes({n,step}: {n:number,step:Link}) {
  const [height,set] = useState(9)
  const index = step.key >> height
  const node = step.path[height-1]
  const sibling = step.siblings[height-1]
  const left = (step.key >> (height-1)) % 2 === 0
  const inputs = statelessInputs(seedBlock, n, step.tree)
  const parts = inputs(2,0,height,index, left ? node : sibling, left ? sibling : node)
  return <>
    <div className="ht-heights" role="group" aria-label="Hash height">
      {step.siblings.map((_,i) => <button key={i} aria-label={'Height '+(i+1)} aria-pressed={height === i+1}
        onClick={() => set(i+1)}>{i+1}</button>)}
    </div>
    <XmssHash keypair={step.key} parts={parts} layer={n} height={height} index={index} result={hex(step.path[height])}/>
  </>
}

function LinkDetail({topic,n,step}: {topic:Topic,n:number,step:Link}) {
  const [chain,pick] = useState(0)
  if (topic === 'hash') return <LevelHashes n={n} step={step}/>
  if (topic === 'input') return <>
    <p>{n ? `Tree ${step.tree} uses the WOTS-TW key at leaf ${step.key} to sign the root of tree ${step.tree*512+step.key} in layer ${n-1}.`
      : 'FORS combines ten tree roots into a single public key. This 16-byte value is the first input to the hypertree.'}</p>
    {n > 0 && <code className="part-formula">Tree {step.tree*512+step.key} = {step.tree} × 512 + {step.key}</code>}
    <Field label={n ? 'Root from layer '+(n-1) : 'FORS public key'} value={step.signed}/>
    <div className="part-links"><BipCode steps={[code('htSign','Layer','j = '+n+'   ·   leaf_index = '+step.key),code('slSign','Input',undefined,1638)]}/><a className="lesson-link" href="#signing/stateless">See signing →</a></div>
  </>
  const position = step.digits[chain]
  return <>
    <p>The signature supplies a value on each of 35 chains. Hash forward to each tip, then hash the tips together to recover leaf {step.key}.</p>
    <div className="kg-selectors">
      <label>Chain <select value={chain} onChange={e => pick(Number(e.target.value))}>
        {step.digits.map((_,i) => <option key={i}>{i}</option>)}
      </select></label>
      <span>Position {position} → 15</span>
    </div>
    <Field label={'Signature value at position '+position} value={hex(step.values[chain])}/>
    <Field label={`Tip after ${15-position} hashes`} value={hex(step.tips[chain])}/>
    <Field label="T_sl · all 35 tips → one leaf" value={hex(step.path[0])}/>
    <div className="hash-source"><BipCode steps={[code('twRead','Signature','i = '+chain+'   ·   indexes['+chain+'] = '+position),...tipSteps(true,false)]}/></div>
  </>
}

function Term({name,value,open}: {name:string,value:string,open:()=>void}) {
  return <button className="ht-term" aria-label={name} aria-controls="calculation-panel" onClick={open}>
    <span>{name}</span><code>{value}</code><Icon name="plus" size={13}/>
  </button>
}

function Up({label}: {label:string}) {
  return <div className="ht-up"><Icon name="right" size={11}/>{label}</div>
}

function RootPanel({root,open}:{root:string,open:(t:Topic)=>void}) {
  return <>
    <h2>The top tree</h2>
    <p>Key generation builds only layer 4. Its root fills 16 bytes of the public key.</p>
    <div className="ht-steps">
      <Term name="Stateless root" value={short(root)} open={() => open('root')}/>
      <Up label="9 rounds of hashing"/>
      <Term name="512 leaves" value="WOTS-TW" open={() => open('leaves')}/>
      <Up label="35 chains per leaf"/>
      <Term name="Two seeds" value="Public + secret" open={() => open('seeds')}/>
    </div>
    <a className="follow" href="#key-generation/stateless/tree">Build the top tree <span aria-hidden="true">→</span></a>
  </>
}

function SignaturePanel({n,step,open}: {n:number,step:Link,open:(t:Topic)=>void}) {
  const input = n ? 'Layer '+(n-1)+' root' : 'FORS public key'
  return <>
    <h2>Layer {n} <small>Tree {step.tree}</small></h2>
    <p>{n === 0 ? 'The bottom tree signs the FORS public key. Its root goes up to layer 1.'
      : n === 4 ? 'The top tree signs the layer 3 root. Its own root matches the public key.'
      : `This tree signs the layer ${n-1} root. Its own root goes up to layer ${n+1}.`}</p>
    <div className="ht-steps" key={n}>
      <Term name={n === 4 ? 'Stateless root' : 'Layer '+n+' root'} value={short(step.root)} open={() => open('hash')}/>
      <Up label="9 sibling hashes"/>
      <Term name={'Leaf '+step.key} value={short(hex(step.path[0]))} open={() => open('leaf')}/>
      <Up label="WOTS-TW signature"/>
      <Term name={input} value={short(step.signed)} open={() => open('input')}/>
    </div>
  </>
}

export function Hypertree({tree,signature=false}: {tree:FxTree,signature?:boolean}) {
  const [proof, setProof] = useState<Proof>()
  const [failed, setFailed] = useState(false)
  const [n,select] = useState<number|null>(signature ? 0 : null)
  const [playing,play] = useState(false)
  const [topic,show] = useState<Topic|null>(null)
  const root = publicKeyFields(tree)[1].value
  useEffect(() => {
    let active = true
    traceExample(tree,'stateless').then(sample => {
      if (!active) return
      if (sample.valid && sample.proof.kind === 'stateless') setProof(sample.proof)
      else setFailed(true)
    }, () => {if (active) setFailed(true)})
    return () => { active = false }
  },[tree])
  useEffect(() => {
    if (!playing || n === null || !proof) return
    if (n === 4) {play(false); return}
    const timer = window.setTimeout(() => select(n+1),2600)
    const pause = () => {if (document.hidden) play(false)}
    document.addEventListener('visibilitychange',pause)
    return () => {window.clearTimeout(timer);document.removeEventListener('visibilitychange',pause)}
  },[playing,n,proof])
  const jump = (layer:number|null) => { play(false); select(layer) }
  const open = (part:Topic) => {play(false);show(part)}
  const toggle = () => {
    if (n === null || n === 4) select(0)
    play(!playing)
  }
  const keys = proof?.layers.map(l => l.key) ?? []
  const generation = n === null
  return <main className="hypertree">
    <div className="intro">
      <div className="scheme-title">
        <h1>Stateless hypertree</h1>
        <div className="ht-mode" role="group" aria-label="Explore the hypertree">
          <button aria-pressed={generation} onClick={() => jump(null)}>Public root</button>
          <button aria-pressed={!generation} onClick={() => jump(0)}>Signature path</button>
        </div>
      </div>
      <p>Five layers of XMSS trees. Each tree has 512 leaves. Select a layer to follow one signature.</p>
    </div>
    <section className="ht-stage" aria-label="Hypertree explorer">
      <div className="ht-visual">
        <HypertreeMap layer={proof ? n : null} keys={keys} select={jump}/>
        <div className="ht-legend"><span>Hash pair</span><span>Signature</span><small>Branches simplified</small></div>
      </div>
      <div className="ht-detail">
        <div aria-live={playing ? 'off' : 'polite'}>
          {generation ? <RootPanel root={root} open={open}/>
            : proof ? <SignaturePanel step={proof.layers[n]} n={n} open={open}/>
            : <p role="status">{failed ? 'Could not check the example. Reload to try again.' : 'Checking the signature…'}</p>}
        </div>
        {!generation && <div className="trace-transport" aria-label="Trace the signature" role="group">
          <button disabled={n===0} aria-label="Previous layer" onClick={() => jump(n-1)}><Icon name="left" size={16}/></button>
          <button className="trace-play" disabled={!proof} onClick={toggle}>
            <Icon name={playing ? 'pause' : n===4 ? 'replay' : 'play'} size={15}/>{playing ? 'Pause' : n===4 ? 'Replay path' : 'Play path'}
          </button>
          <button disabled={n===4} aria-label="Next layer" onClick={() => jump(n+1)}><Icon name="right" size={16}/></button>
        </div>}
      </div>
    </section>
    <div className="ht-nav">
      <a className="lesson-link" href="#key-generation">← Key generation</a>
      <a className="lesson-link" href="#signing/stateless">Stateless signing →</a>
    </div>
    {topic && <Detail title={titles[topic]} close={() => show(null)}>
      {topic === 'root' ? <PublicKey tree={tree} field={1} inStatelessTree/>
        : topic === 'seeds' ? <TwInspector index={0} topic={2} position={0}/>
        : topic === 'leaves' ? <TwInspector index={0} position={15} leaf/>
        : proof && n !== null && <LinkDetail topic={topic} n={n} step={proof.layers[n]}/>}
    </Detail>}
  </main>
}
