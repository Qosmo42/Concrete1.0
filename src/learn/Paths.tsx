import { fingerprint, LEAVES } from '../merkle.ts'
import { signingPath, type StateCounter } from '../signing.ts'
import { Arrow, Print } from './Illustrations.tsx'
import { moveAlong } from './Chains.tsx'
import { useDemo } from './useDemo.ts'
import type { ExampleProps, Place } from './course.ts'

const roots=Array.from({length:10},(_,i)=>i)
const groups=[-39,-13,13,39]
const center=233
const tier=(layer:number)=>24+(4-layer)*51
const forestX=(i:number)=>21+i*40
const join=(x:number,y:number,X:number,Y:number)=>'M'+x+' '+y+'C'+x+' '+(y+Y)/2+' '+X+' '+(y+Y)/2+' '+X+' '+Y

// A silhouette of the single selected XMSS tree at each level. Its four
// terminal marks stand for four groups of 128 leaves, as on the home page.
function MiniTree({group}:{group?:number}){
  return <g className="lr-mini">
    {[-1,1].map(i=><path key={i} d={'M0 0L'+i*26+' 13'} data-on={group!==undefined&&(group<2?-1:1)===i}/>)}
    {groups.map((x,i)=><g key={i} data-on={group===i}>
      <path d={'M'+(i<2?-26:26)+' 13L'+x+' 26'}/>
      <circle cx={x} cy={26} r={group===i?3.4:2.4}/>
    </g>)}
    <circle r="4" data-on={group!==undefined}/>
  </g>
}

type ForestProps=ExampleProps&{at:Place,go:(p:Place)=>void}
function StackedTrees({data,at,go}:ForestProps){
  const {layers}=data.stateless
  return <div className="lr-stack" aria-label="Follow a tree in the forest and five hypertree layers" role="group">
    <svg viewBox="0 0 402 340" aria-hidden="true">
      {layers.map(({key},i)=>{
        const y=tier(i)
        const selected=at.layer===i
        const slot=Math.floor(key/128)
        const above=layers[i+1]
        const exclude=above?Math.floor(above.key/128):-1
        return <g key={i} data-lit={selected}>
          {i<4&&<g className="lr-far">
            <path d={join(center-91,y,center+groups[exclude===0?1:0],y-25)}/>
            <path d={join(center+91,y,center+groups[exclude===3?2:3],y-25)}/>
            <g transform={'translate('+(center-91)+' '+y+') scale(.68)'}><MiniTree/></g>
            <g transform={'translate('+(center+91)+' '+y+') scale(.68)'}><MiniTree/></g>
          </g>}
          <path className="lr-join-line" d={join(center+groups[slot],y+26,center,y+51)}/>
          <g transform={'translate('+center+' '+y+')'}><MiniTree group={slot}/></g>
        </g>
      })}
      <text x={center} y="10" textAnchor="middle">Stateless root</text>
      {roots.map(i=><path key={i} d={join(center,279,forestX(i),310)} data-picked={at.layer===null&&i===at.tree}/>)}
      <rect x={center-27} y="269" width="54" height="20" rx="3" className="lr-fk"/>
      <text x={center} y="283" textAnchor="middle">FORS</text>
    </svg>
    {layers.toReversed().map((_,n)=>{
      const i=4-n
      return <button key={i} style={{top:(tier(i)-10)/3.4+'%'}} className="lr-tier"
        aria-pressed={at.layer===i} onClick={()=>go({...at,layer:i})}>Layer {i}</button>
    })}
    <div className="lr-grove" role="group" aria-label="Select a FORS tree" onKeyDown={moveAlong}>
      {roots.map(i=><button key={i} aria-label={'FORS tree '+i} aria-pressed={at.layer===null&&at.tree===i} tabIndex={i===at.tree?0:-1}
        onClick={()=>go({tree:i,layer:null})}>
        <svg viewBox="0 0 30 23" aria-hidden="true"><path d="M2 19l6-7 5 7m4 0 5-7 6 7M8 12l7-8 7 8"/><circle cx="15" cy="4" r="2.5"/></svg>
        <span>{i}</span>
      </button>)}
    </div>
  </div>
}

export function Stateless({data,at,go}:ForestProps) {
  const {layer,tree}=at
  const {layers}=data.stateless
  const current=layer===null?undefined:layers[layer]
  const last=layer===layers.length-1
  const leaf=data.locations.leaves[tree]
  return <div className="lr-stateless">
    <StackedTrees {...{data,at,go}}/>
    <div className="lr-explanation">
      <div aria-live="polite" aria-atomic="true">
        {current&&layer!==null?<div key={layer}>
          <h2>{last?'The top layer':'Hypertree · layer '+layer}</h2>
          <p>A WOTS-TW one-time key signs {layer===0?'the FORS public key':'the root of layer '+(layer-1)}.
            The four dots group 512 leaves in sets of 128.</p>
          <div className="lr-linkage">
            <span><Print value={fingerprint(current.signed)} columns={16}/>{layer===0?'FORS key':'Root '+(layer-1)}</span>
            <Arrow/><strong>Leaf {current.key}</strong><Arrow/>
            <span><Print value={fingerprint(current.root)} columns={16}/>{last?'Top root':'Root '+layer}</span>
          </div>
          <p>{last?'Bob has reached the stateless root in Alice’s public key.':
            'Bob uses nine neighbors to reach the root. The next layer signs it.'}</p>
        </div>:<>
          <h2>Start in the forest</h2>
          <p>Pick a FORS tree. Its 13 bits of the message hash select one of 8,192 leaves.</p>
          <div className="lr-linkage">
            Tree {tree}<code>{leaf.bits}</code><Arrow/><strong>Leaf {leaf.value.toLocaleString('en-US')}</strong>
          </div>
          <p>Bob rebuilds all ten roots and hashes them together to get the FORS public key.</p>
        </>}
      </div>
      <button className="lr-button" onClick={()=>go({tree,layer:layer===null?0:last?null:layer+1})}>
        {last?'Back to the forest':layer===null?'Enter the hypertree':'Climb to layer '+(layer+1)}<span data-down={last}><Arrow/></span>
      </button>
    </div>
  </div>
}

const keyParts=[
  'Both paths use this public value in their hashes. Our example uses 16 zero bytes.',
  'Bob compares the root he rebuilds at the top of the hypertree with these 16 bytes.',
  'Bob compares the root he rebuilds from one leaf and three neighbors with these 16 bytes.',
]

type TwoProps=ExampleProps&{counter:StateCounter,setCounter:(n:StateCounter)=>void}
export function TwoPaths({data,counter,setCounter}:TwoProps){
  const [part,inspect]=useDemo<number|null>('keyPart',null)
  const stateful=signingPath(counter)==='stateful'
  const {original,fields}=data
  const ratio=original.stateful.sig.length*100/original.stateless.sig.length
  return <div className="lr-two">
    <div className="lr-situations" role="group" aria-label="Alice’s counter">
      {([0,null,LEAVES] as const).map((n,i)=><button key={i} aria-pressed={counter===n}
        onClick={()=>{inspect(null);setCounter(n)}}>{['Next key known','Count lost','All keys spent'][i]}</button>)}
    </div>
    <div className="lr-fork">
      <strong>One public key · 48 bytes</strong>
      <div className="lr-key-fields" role="group" aria-label="Parts of the SHRINCS public key">
        {fields.map(({value,label},i)=><button key={i} aria-label={label} aria-pressed={part===i}
          aria-controls="lr-key-role" data-selected={i===(stateful?2:1)} onClick={()=>inspect(part===i?null:i)}>
          {i===0?<code title="16 zero bytes in this example">00 × 16</code>:<Print value={fingerprint(value)} columns={16}/>}<span>{label}</span>
        </button>)}
      </div>
      <svg viewBox="0 0 600 62" preserveAspectRatio="none" aria-hidden="true">
        <path data-lit={!stateful} d="M300 0C300 36 150 24 150 62"/>
        <path data-lit={stateful} d="M420 0C420 38 450 20 450 62"/>
      </svg>
      <div className="lr-pair">
        {(['stateless','stateful'] as const).map((path,i)=>{
          const {sig}=original[path]
          return <div key={path} data-selected={stateful===(i===1)}>
            <b>{i?'Stateful':'Stateless'}</b>
            <span>Starts with <code>0x{sig[0].toString(16).padStart(2,'0')}</code></span>
            <div className="lr-meter"><i style={{width:(i?ratio:100)+'%'}}/></div>
            <strong>{sig.length.toLocaleString('en-US')} bytes</strong>
          </div>
        })}
      </div>
    </div>
    <div className="lr-response" id="lr-key-role" role="status" aria-atomic="true">
      {part!==null?<><strong>{fields[part].label}</strong><p>{keyParts[part]}</p></>:<>
      <strong>{stateful?'Keeping count makes smaller signatures possible':'Alice can still use her original public key'}</strong>
      <p>{stateful?'In this example, Alice starts with a fresh tree and knows which key comes next. She can still choose the stateless path.':
        (counter===null?'The count is uncertain.':'All eight one-time keys are spent.')+' Alice uses a larger stateless signature. Bob checks it against the stateless root.'}</p>
      </>}
    </div>
  </div>
}
