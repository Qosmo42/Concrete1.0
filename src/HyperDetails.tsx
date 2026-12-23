import { Calculation as Detail, HashSteps } from './Calculation.tsx'
import { DetailName } from './BipNames.tsx'
import { useState, type ReactNode } from 'react'
import { edge, XmssShape } from './XmssShape.tsx'
import { DigestMap } from './DigestMap.tsx'
import { LayerCount } from './LayerForest.tsx'
import { PublicKey } from './KeyGeneration.tsx'
import { ForsKeyFlow } from './ForsDetails.tsx'
import { BipCode } from './BipCode.tsx'
import { layerPartSteps, step as code } from './bipSteps.ts'
import { useSigningNavigation } from './SigningNavigation.ts'
import { Field } from './Equation.tsx'
import { hex } from './wots.ts'
import { pathLabels } from './HashFlow.tsx'
import { XmssHash } from './XmssDetails.tsx'
import { Icon } from './Icons.tsx'
import { childTree, numberLabel, subtree, treeLevels } from './hyperStructure.ts'
import { TOP_LEAVES, TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'
import type { FxTree } from './fxmss.ts'
import { DESCENDING, HEIGHTS, HYPER_BYTES, LAYER_BYTES, TOP, layerPair, type HyperExample } from './hyperPath.ts'

const topics = {
  counts:'Why multiply by 512?',
  address:'How the path is chosen', bytes:<DetailName label="Five XMSS signatures" symbol="hypertree_signature"/>,
  public:<DetailName label="Stateless root" symbol="sl_root"/>,
  fors:<DetailName label="FORS public key" symbol="fors_pubkey"/>, hash:'Hash an ordered pair', check:<DetailName label="Compare the roots" symbol="sl_root"/>,
}
export type HyperTopic = keyof typeof topics
type Props = { sample:HyperExample, n:number }

// A leaf number is an offset in one block of children. Browsing the
// address space never replaces a leaf in the actual sample signature.
function Multiplication({sample,n}:Props){
  const signing=useSigningNavigation()
  const [parent,choose]=useState(n)
  const upper=sample.proof.layers[parent]
  const [offset,set]=useState<number>()
  const leaf=offset??upper.key
  const below=parent-1
  const first=childTree(parent,upper.tree,0)
  const last=first+TOP_LEAVES-1
  const selected=childTree(parent,upper.tree,leaf)
  const layout={left:10,span:380,top:6,rise:8}
  return <div data-diagram className="hp-multiply">
    <div className="hp-blocks" role="group" aria-label="Choose two neighboring layers">
      {DESCENDING.slice(0,-1).map(i=><button key={i} aria-pressed={i===parent}
        aria-label={'Layer '+i+' to layer '+(i-1)}
        onClick={()=>{choose(i);set(undefined)}}>{i} → {i-1}</button>)}
    </div>
    <p>Each tree in layer {parent} has <strong>2<sup>{XMSS_HEIGHT}</sup> = {TOP_LEAVES} leaves</strong>. Each leaf signs one root in layer {below}.</p>
    <div className="hp-total">
      <span><b><LayerCount layer={parent}/></b>Layer {parent} {parent===TOP?'tree':'trees'}</span>
      <i>×</i><span><b>{TOP_LEAVES}</b>Leaves per tree</span>
      <i>=</i><span><b><LayerCount layer={below}/></b>Layer {below} trees</span>
    </div>
    <div className="hp-block-title">Tree {numberLabel(upper.tree)} <span>· Layer {parent}</span></div>
    <div className="hp-picker">
      <svg viewBox="0 0 400 87" aria-hidden="true" preserveAspectRatio="none">
        <XmssShape {...layout}/>
        <path className="hp-picker-selected" d={treeLevels.slice(1)
          .map(level=>edge(layout,level.depth,subtree(leaf,level).index)).join(' ')}/>
        <circle cx={200} cy={6} r={4}/>
      </svg>
      <input type="range" min={0} max={TOP_LEAVES-1} value={leaf} aria-label="Parent leaf" onChange={e=>set(e.currentTarget.valueAsNumber)}/>
    </div>
    <div className="hp-pick-labels">
      <button onClick={()=>set(0)}>0</button>
      <div><button disabled={leaf===0} onClick={()=>set(leaf-1)} aria-label="Previous leaf"><Icon name="left" size={15}/></button>
        <strong>Leaf {leaf}</strong>
        <button disabled={leaf===TOP_LEAVES-1} onClick={()=>set(leaf+1)} aria-label="Next leaf"><Icon name="right" size={15}/></button></div>
      <button onClick={()=>set(TOP_LEAVES-1)}>{TOP_LEAVES-1}</button>
    </div>
    <div className="hp-child-result" aria-live="polite">
      <span><code>{numberLabel(upper.tree)}</code>Parent tree</span>
      <code>× {TOP_LEAVES} +</code>
      <span><code>{leaf}</code>Leaf</span>
      <code>=</code>
      <span><code>{numberLabel(selected)}</code>Tree in layer {below}</span>
    </div>
    <p>This parent covers trees {numberLabel(first)}–{numberLabel(last)}. Move the leaf to select a different child tree.</p>
    <div className="hash-source">
      {leaf!==upper.key&&<button className="lesson-link" onClick={()=>set(undefined)}>Return to leaf {upper.key}</button>}
      <BipCode steps={[code(signing?'htSign':'htVerify','Split tree index',
        'tree_index = '+selected+' → leaf_index = '+leaf+' · tree_index = '+upper.tree,
        signing?[1160,1161]:[1198,1199])]}/>
    </div>
  </div>
}

function SignatureParts({sample,n}:Props) {
  const signing=useSigningNavigation()
  const [layer,choose] = useState(n)
  const [index,select] = useState(0)
  const base = sample.sig.length-HYPER_BYTES+layer*LAYER_BYTES
  const step = sample.proof.layers[layer]
  const parts = [...step.values,...step.siblings]
  const name = index<TW_CHAINS ? 'Chain '+index+' · position '+step.digits[index] : 'Sibling '+(index-TW_CHAINS+1)
  return <>
    <p>Each layer contributes 704 bytes. Five layers use 3,520 of the 5,777 bytes in this stateless SHRINCS signature.</p>
    <div className="hp-blocks" role="group" aria-label="Signature blocks in byte order">
      {sample.proof.layers.map((_,i)=><button key={i} aria-pressed={layer===i}
        onClick={()=>choose(i)}>Layer {i}<small>704 B</small></button>)}
    </div>
    <div className="hp-fields" role="group" aria-label="Parts of the XMSS signature">
      <button aria-pressed={index<TW_CHAINS} onClick={()=>select(0)}>35 WOTS-TW values <code>560 B</code></button>
      <button aria-pressed={index>=TW_CHAINS} onClick={()=>select(TW_CHAINS)}>9 siblings <code>144 B</code></button>
    </div>
    <div className="byte-strip hp-bytes">
      {parts.map((_,i)=><i key={i} aria-hidden="true" style={{flexGrow:1}}
        className={(i<TW_CHAINS ? 'part-message' : 'part-sibling')+(i===index ? ' current-byte' : '')}/>)}
      <input type="range" aria-label="Select a 16-byte signature value" min={0} max={parts.length-1} step={1}
        value={index} aria-valuetext={name} onChange={e=>select(e.target.valueAsNumber)}/>
    </div>
    <div aria-live="polite">
      <Field label={name+' · bytes '+(base+16*index)+'–'+(base+16*index+15)} value={hex(parts[index])}/>
    </div>
    <div className="hash-source"><BipCode steps={layerPartSteps(layer,index,!!signing)}/></div>
  </>
}

function Pair({sample,n,height:h}:Props & {height:number}) {
  const step = sample.proof.layers[n]
  const {parts,index,result,siblingFirst} = layerPair(step,n,h)
  return <XmssHash labels={pathLabels(h,step.key,siblingFirst)} keypair={step.key} parts={parts} layer={n} height={h} index={index} result={result}/>
}

function LastBit({sample}:{sample:HyperExample}) {
  const last = sample.sig.at(-1)!
  const bits = (v:number) => v.toString(2).padStart(8,'0')
  return <div className="byte-field hp-last-bit">
    <span>Layer 4 · S9 · signature byte {sample.sig.length-1}</span>
    <code>{bits(last ^ 1)} → {bits(last).slice(0,-1)}<b>{last & 1}</b></code>
  </div>
}

export function HyperDetails({sample,tree,topic,n,height,close,pause,onLayer,onHeight,pairAction}:Props & {
  tree:FxTree,topic:HyperTopic,height:number,close?:()=>void,pause?:()=>void,onLayer:(i:number)=>void,onHeight:(height:number)=>void,pairAction?:ReactNode
}) {
  const signing=useSigningNavigation()
  return <Detail title={topic==='hash'?'Layer '+n+' · Hash '+height:topics[topic]} close={close} pause={pause}
    steps={topic==='hash'&&<><HashSteps height={height} levels={HEIGHTS} choose={onHeight}/>{pairAction}</>}>
    {topic==='counts' ? <Multiplication key={n} sample={sample} n={n}/> :
      topic==='address' ? <DigestMap key={n} signing={!!signing} digest={sample.digest} initial={{kind:'layer',index:n}} onLayer={onLayer}/> :
      topic==='bytes' ? <SignatureParts key={n} sample={sample} n={n}/> :
      topic==='fors' ? <ForsKeyFlow forest={sample.proof.forest} n={n} fromHypertree/> :
      topic==='hash' ? <Pair sample={sample} n={n} height={height}/> :
      topic==='public' ? <>
        <PublicKey tree={tree} field={1} inStatelessTree statelessLink={
          <a className="lesson-link" href="#key-generation/stateless/tree">Build the top XMSS tree →</a>}/>
      </> : <>
        {sample.edit==='signature' && <LastBit sample={sample}/>}
        <Field label={`Rebuilt root · layer ${TOP}`} value={hex(sample.proof.layers[TOP].path[XMSS_HEIGHT])}/>
        <Field label="Expected root · shrincs_pubkey[16:32]" value={sample.expected}/>
        <p>{sample.valid ? 'All 16 bytes match. The five XMSS signatures connect the FORS public key to the expected root.'
          : sample.edit==='message'?'The changed message selects new leaves and a new path. The supplied signature gives a different root.': 'Changing the last bit of sibling 9 changes only the final hash. The roots differ, so verification fails.'}</p>
        <div className="hash-source"><BipCode steps={[
          code('htCheck','Root','message == sl_root   →   '+(sample.valid?'True':'False')),code('slCheck','Verify'),
        ]}/></div>
      </>}
  </Detail>
}
