import { useState } from 'react'
import { DESCENDING, pathLayout, type HyperExample } from './hyperPath.ts'
import { FORS_HEIGHT } from './fors.ts'
import { hex } from './wots.ts'
import { XMSS_HEIGHT } from './xmss.ts'
import { parameterLink, formatNumber } from './parameterGuide.ts'

type Props = { name:string, sample:HyperExample }

// Each miniature folds a full tree into four subtrees. The highlighted
// branch uses the top two bits of the leaf in this lesson's proof.
function TinyTree({leaf,height}:{leaf:number,height:number}) {
  const choice = leaf >> (height-2)
  return <svg className="pm-tiny" viewBox="0 0 66 33" aria-hidden="true">
    {[16,50].map((x,i)=><path key={i} className={(choice>>1)===i?'pm-on':''}
      d={`M33 4C33 10 ${x} 9 ${x} 16`}/>)}
    {[7,25,41,59].map((x,i)=><g key={i} className={choice===i?'pm-on':''}>
      <path d={`M${i<2?16:50} 16L${x} 26`}/>
      <path className="pm-folded" d={`M${x} 24l-5 7h10z`}/>
    </g>)}
    {[16,50].map((x,i)=><circle key={i} cx={x} cy="16" r="2.3"/>)}
    <circle cx="33" cy="4" r="3"/>
  </svg>
}

export function LayerMeasure({name,sample}:Props) {
  const index = name==='SPHX_TREE_INDEX_BITS'
  const [chosen,pick]=useState(index?1:0)
  const [step,follow]=useState(1)
  const steps = sample.proof.layers
  const tree = steps[chosen]
  const zoom = name==='SPHX_XMSS_HEIGHT'
  const points=pathLayout(tree.key,216,298)
  const bits = tree.key.toString(2).padStart(XMSS_HEIGHT,'0')
  return <div className="pm-layers">
    <div className="pm-tower" data-index={index} data-measured={!zoom}>
      <a href={parameterLink('SPHX_LAYER_COUNT')} aria-current={!zoom&&!index?'true':undefined}>{index?'4 × 9 bits':'5 layers'}</a>
      <div className="pm-stack">
      {DESCENDING.map(layer=>
        <button key={layer} aria-pressed={layer===chosen} onClick={()=>pick(layer)}
          aria-label={'Inspect layer '+layer} data-included={index&&layer>0}>
          <span>{index?'L':'Layer '}{layer}</span>
          <TinyTree leaf={steps[layer].key} height={XMSS_HEIGHT}/>
          {index&&<code>{steps[layer].key.toString(2).padStart(XMSS_HEIGHT,'0')}</code>}
        </button>)}
      </div>
      {index?<small><a href={parameterLink('SPHX_DIGEST_LEAF_INDEX_SIZE')}>L0 uses the leaf field →</a></small>:<small>FORS public key</small>}
    </div>
    <div className="pm-xmss" data-measured={zoom||name==='h'}>
      <a href={parameterLink('SPHX_XMSS_HEIGHT')} aria-current={zoom?'true':undefined}>9 levels per tree</a>
      <div className="pm-zoom" key={chosen}>
        <a className="pm-root-label" href={'#hypertree/'+chosen}>Open layer {chosen} →</a>
        <div className="pm-forks" role="group" aria-label="XMSS authentication path">
          {Array.from({length:XMSS_HEIGHT},(_,i)=>{
            const level=XMSS_HEIGHT-i
            const parent=points[level].x
            const {x,siblingX}=points[level-1]
            const branch=(to:number)=>`M${parent} 0 C${parent} 12 ${to} 12 ${to} 24`
            return <button key={level} aria-pressed={level===step}
              onClick={()=>follow(level)} aria-label={`Level ${level}, sibling on the ${siblingX!<x?'left':'right'}`}>
              <span aria-hidden="true">
                <svg viewBox="0 0 216 24" preserveAspectRatio="none">
                  <path d={branch(siblingX!)} vectorEffect="non-scaling-stroke"/>
                  <path className="pm-on" d={branch(x)} vectorEffect="non-scaling-stroke"/>
                </svg>
                <i style={{left:parent/216*100+'%'}}/>
                <b style={{left:siblingX!/216*100+'%'}}/>
                {level===1&&<i style={{left:x/216*100+'%',top:'100%'}}/>}
              </span>
              <code>{level}</code>
            </button>
          })}
        </div>
        <span>Leaf {tree.key} <code>{bits.slice(0,-step)}<b>{bits[bits.length-step]}</b>{bits.slice(bits.length-step+1)}</code></span>
      </div>
      <small aria-live="polite">Sibling {step} · <code>{hex(tree.siblings[step-1]).slice(0,8)}…</code></small>
    </div>
  </div>
}

export function ForestMeasure({name,sample}:Props) {
  const {trees}=sample.proof.forest
  const [selected,pick]=useState(0)
  const [digit,select]=useState(0)
  const tree=trees[selected]
  const width=2**(FORS_HEIGHT-digit-1)
  const start=Math.floor(tree.position/width)*width
  const count=name==='SPHX_FORS_COUNT'
  return <div className="pm-forest">
    <a className="pm-trees-title" href={parameterLink('SPHX_FORS_COUNT')} aria-current={count?'true':undefined}>
      10 roots → FORS public key
    </a>
    <svg className="pm-forest-merge" viewBox="0 0 500 34" preserveAspectRatio="none" aria-hidden="true">
      {trees.map((_,i)=><path key={i} className={i===selected?'pm-on':''}
        d={`M${i*50+25} 34C${i*50+25} 13 250 21 250 0`}/>)}
    </svg>
    <div className="pm-ten" role="group" aria-label="FORS trees" data-measured={count}>
      {trees.map((t,i)=><button key={i} aria-label={'Inspect FORS tree '+i} aria-pressed={selected===i}
        onClick={()=>pick(i)}><TinyTree leaf={t.position} height={FORS_HEIGHT}/><code>{i}</code></button>)}
    </div>
    <div className="pm-choices-label">
      <a className="pm-open-tree" href={'#fors/'+selected}>Open tree {selected} →</a>
      <a href={parameterLink('SPHX_FORS_HEIGHT')} aria-current={!count?'true':undefined}>13 levels</a>
      <span>Leaf {formatNumber(tree.position)}</span>
    </div>
    <div className="pm-decisions" data-measured={!count} role="group" aria-label="Read the leaf index from the root down">
      {tree.bits.split('').map((bit,i)=>
        <button aria-label={`Bit ${i}, ${bit==='1'?'right':'left'}, depth ${i+1}`} aria-pressed={i===digit} data-read={i<digit}
          key={i} onClick={()=>select(i)}>
          <svg viewBox="0 0 36 52" aria-hidden="true" className={bit==='0'?'pm-up':''}>
            <path d="M0 26Q11 26 18 10"/>
            <rect x="15" y="7" width="6" height="6" rx="1"/>
            <path className="pm-on" d="M0 26C10 26 11 42 18 42S26 26 36 26"/>
            <circle cx="18" cy="42" r="3"/>
          </svg>
          <code>{bit}</code>
        </button>)}
    </div>
    <div className="pm-note" aria-live="polite">
      <span>{digit+1} {digit?'bits':'bit'} · {tree.bits[digit]==='0'?'Left half':'Right half'}</span>
      <span>{width===1?'Leaf ':'Leaves '}<code>{formatNumber(start)}{width>1?'–'+formatNumber(start+width-1):''}</code></span>
    </div>
  </div>
}
