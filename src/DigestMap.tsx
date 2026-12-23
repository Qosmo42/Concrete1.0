import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useScene } from './DiagramPlayer.tsx'
import { Icon } from './Icons.tsx'
import { BipCode } from './BipCode.tsx'
import { choiceSteps } from './bipSteps.ts'
import { decodeHex } from './merkle.ts'
import { bitOwner, digestFields, digestWidth, selectedRange, splitDigest,
  type BitRange, type Destination, type SplitDigest } from './digest.ts'
import './digestMap.css'

const hex=(b:number)=>b.toString(16).padStart(2,'0')
const label=(n:number)=>n.toLocaleString('en-US')
const bitLabel=({start,end}:BitRange)=>'Bits '+start+'–'+(end-1)
const each=(count:number)=>Array.from({length:count},(_,i)=>i)
const groups=[...digestFields,{label:'Unused',bytes:32-digestWidth,start:digestWidth}]

type State={data:SplitDigest,at:Destination,range:BitRange,choose:(to:Destination)=>void}
function Overview({at,data,range,choose,skips,toggle,back}:{skips:boolean,toggle:()=>void,back?:()=>void}&State){
  const field=at.kind==='fors'?0:at.kind==='layer'&&at.index===0?2:1
  const entries=[{kind:'fors',index:at.kind==='fors'?at.index:0},{kind:'tree'},{kind:'layer',index:0}] as const
  return <>
    <div className="dg-head">
      <span>{back?<button className="dg-back" onClick={back} aria-label="Back to H_msg_sl">
        <Icon name="left" size={14}/>H_msg_sl
      </button>:<b>H_msg_sl</b>} · 32 bytes<span className="dg-order"> · Bit 0 starts on the left</span></span>
      <button aria-expanded={skips} onClick={toggle}><i/>Unused bits<Icon name={skips?'minus':'plus'} size={14}/></button>
    </div>
    {skips&&<div className="dg-skips">
      <span><b>130–135</b> End of the FORS field</span>
      <span><b>136–139</b> High 4 bits of the tree</span>
      <span><b>176–182</b> High 7 bits of the leaf</span>
      <span><b>192–255</b> Final 8 bytes</span>
    </div>}
    <div className="dg-fields" role="group" aria-label="Digest fields in byte order">
      {groups.map(({start,bytes,label},i)=><button key={start} style={{width:100*bytes/32+'%'}}
        title={label+' · bytes '+start+'–'+(start+bytes-1)}
        aria-label={label+', bytes '+start+' to '+(start+bytes-1)}
        aria-pressed={i===3?skips:i===field} onClick={()=>i===3?toggle():choose(entries[i])}>
        <span>{['FORS','Tree','Leaf','Unused'][i]}<small> · {bytes} B</small></span>
      </button>)}
    </div>
    <div className="dg-strip" role="group" aria-label="32 digest bytes in order">
      {Array.from(data.bytes,(v,i)=>{
        const a=i*8
        return <div key={i} data-picked={range.start<a+8&&range.end>a}>
          <code>{hex(v)}</code>
          <span>{each(8).map(j=><i key={j} data-one={data.binary[a+j]==='1'}
            data-skip={!bitOwner(a+j)} data-lit={a+j>=range.start&&a+j<range.end}/>)}</span>
        </div>
      })}
      {[...data.leaves,...data.layers].map((r,i)=><button key={r.start} tabIndex={-1}
        title={bitLabel(r)+' · '+(i<data.leaves.length?'FORS tree '+i:'Layer '+(i-data.leaves.length))+' · leaf '+r.value}
        aria-label={'Select digest '+bitLabel(r).toLowerCase()} onClick={()=>choose(bitOwner(r.start)!)}
        style={{left:100*r.start/256+'%',width:100*r.bits.length/256+'%'}}/>)}
      <button className="dg-tail" aria-label="Show unused digest bits" aria-expanded={skips} tabIndex={-1} onClick={toggle}/>
    </div>
  </>
}

type WindowProps={data:SplitDigest,range:BitRange,changedBit?:number,pin?:number,
  inspect?:(i:number)=>void,flip?:(i:number)=>void,reveal?:(i:number)=>void}
// Preserve the surrounding bits on both sides of each cut, even when a
// 13-bit choice crosses two byte boundaries. Only the middle run is used.
export function ByteWindow({data,range,changedBit,pin,inspect,flip,reveal}:WindowProps){
  const first=Math.floor(range.start/8),end=Math.ceil(range.end/8)
  const ref=useRef<HTMLDivElement>(null)
  const cursor=pin??range.start
  return <div className="dg-window" ref={ref} role="group" data-size={end-first}
    aria-label={'Bytes '+first+' to '+(end-1)+'. '+bitLabel(range)+' selected.'}>
    {each(end-first).map(j=>{
      const b=first+j
      return <div key={b} className="dg-byte">
        <div className="dg-byte-label">Byte {b}<code>{hex(data.bytes[b])}</code></div>
        <div className="dg-bits">{each(8).map(k=>{
          const bit=b*8+k
          const v=data.binary[bit]
          const kept=bit>=range.start&&bit<range.end
          const skip=!bitOwner(bit)
          const action=flip&&kept?bit===changedBit?'Restore':'Flip':'Inspect'
          const title=action+' bit '+bit+', currently '+v+(skip?', unused':kept?', weight '+(2**(range.end-1-bit)):', neighboring leaf')
          const mark=bit===range.start||bit===range.end-1
          const disabled=!inspect&&!reveal&&(!kept||!flip)
          return <button key={k} aria-label={title} title={title} data-pos={bit}
            aria-pressed={reveal?undefined:flip?bit===changedBit:pin===bit}
            aria-controls={reveal? "calculation-panel" : undefined} data-selected={kept}
            data-skip={skip} data-changed={changedBit===bit} data-limit={mark}
            tabIndex={flip?undefined:bit===cursor?0:-1} disabled={disabled}
            onKeyDown={e=>{
              if(flip||!['ArrowLeft','ArrowRight'].includes(e.key))return
              e.preventDefault()
              e.stopPropagation()
              const next=bit+(e.key==='ArrowRight'?1:-1)
              const node=ref.current?.querySelector<HTMLButtonElement>('[data-pos="'+next+'"]')
              if(node){inspect?.(next);node.focus()}
            }} onClick={()=>flip&&kept?flip(bit):(inspect??reveal)?.(bit)}>
            <span>{v}</span><small>{bit}</small>
          </button>
        })}</div>
      </div>
    })}
  </div>
}

function Conversion({at,data,range}:State){
  if(at.kind==='tree')return <>
    <code>tree_index = 0x{Array.from(data.bytes.slice(17,22),hex).join('')} mod 2³⁶ = {label(range.value)}</code>
    <span>Keep the low 36 bits of bytes 17–21. Four groups of nine select leaves in layers 4 through 1.</span>
  </>
  const powers=Array.from(range.bits,(b,i)=>b==='1'?2**(range.bits.length-i-1):0).filter(Boolean)
  if(at.kind==='layer'&&at.index>0){
    const prev=data.layers[at.index-1]
    return <>
      <code>{label(prev.tree)} = {label(data.layers[at.index].tree)} × 512 + {range.value}</code>
      <span>Divide the layer {at.index-1} tree number by 512. The quotient is this tree and the remainder is its leaf.</span>
    </>
  }
  return <>
    {at.kind==='layer'&&<code>leaf_index = 0x{Array.from(data.bytes.slice(22,24),hex).join('')} mod 2⁹ = {range.value}</code>}
    {at.kind==='fors'&&<code>{powers.join(' + ')||'0'} = {range.value}</code>}
    <span>{at.kind==='fors'?'Tree '+at.index+' starts at bit '+at.index+' × 13 = '+range.start+'. Read 13 bits from left to right, highest weight first.':
      'The low nine bits of bytes 22–23 select one of 512 leaves in layer 0.'}</span>
  </>
}

function BitNote({bit,data,range,choose}:{bit:number}&State){
  const owner=bitOwner(bit)
  const value=data.binary[bit]
  if(!owner)return <span>Bit {bit} is skipped. It contributes nothing to this address or any leaf.</span>
  if(bit<range.start||bit>=range.end)return <button onClick={()=>choose(owner)}>
    Bit {bit} belongs to {owner.kind==='fors'?'FORS tree '+owner.index:owner.kind==='layer'?'layer '+owner.index:'the tree index'} <Icon name="right" size={13}/>
  </button>
  const power=range.end-bit-1
  return <span>Bit {bit} <span aria-hidden="true">·</span> <code>{value} × 2<sup>{power}</sup> = {label(Number(value)*2**power)}</code>
    {range===data.tree&&owner.kind==='layer'&&<button className="dg-owner" onClick={()=>choose(owner)}>
      Layer {owner.index} <Icon name="right" size={13}/>
    </button>}
  </span>
}

// Four wedges stand for the same equal groups as in the full FORS view.
// The square's horizontal position is the selected leaf's actual fraction.
function Crown({leaf}:{leaf:number}){
  const x=4+46*(leaf+.5)/8192
  const first=leaf<4096?15.5:38.5
  const second=9.75+Math.floor(leaf/2048)*11.5
  return <svg aria-hidden="true" viewBox="0 0 54 42" className="dg-crown">
    {[15.5,38.5].map(cx=><path key={cx} d={'M27 5C27 9 '+cx+' 9 '+cx+' 14'}/>)}
    {each(4).map(i=>{
      const m=9.75+11.5*i
      return <path key={i} d={'M'+(i<2?15.5:38.5)+' 14 Q'+m+' 16 '+m+' 21 l-5.3 14 h10.6 Z'}/>
    })}
    <path className="dg-trace" d={'M27 5C27 9 '+first+' 9 '+first+' 14 Q'+second+' 16 '+second+' 21 L'+x+' 35'}/>
    <circle cx="27" cy="4.5" r="3"/>
    <rect x={x-2.7} y="32" width="5.4" height="5.4" rx=".75"/>
  </svg>
}

function Destinations({data,at,choose}:State){
  const tree=at.kind==='tree'
  return <div className="dg-picks">
    <div className="dg-fors" role="group" aria-label="Ten FORS leaves">
      <div className="dg-title"><strong>FORS</strong><span>10 × 13 bits</span></div>
      <div className="dg-forest">
        {data.leaves.map((r,i)=><button key={i} aria-pressed={at.kind==='fors'&&at.index===i}
          aria-label={'FORS tree '+i+', leaf '+r.value+', '+bitLabel(r)}
          title={'Tree '+i+' · '+bitLabel(r)} onClick={()=>choose({kind:'fors',index:i})}>
          <small>{i}</small><Crown leaf={r.value}/><b>{r.value}</b>
        </button>)}
      </div>
    </div>
    <div className="dg-ht" role="group" aria-label="Hypertree address">
      <div className="dg-title"><strong>Hypertree</strong><span>36 + 9 bits</span></div>
      <div className="dg-address">
        <button onClick={()=>choose({kind:'tree'})} aria-label={'Bottom tree '+data.tree.value+', '+bitLabel(data.tree)}
          aria-pressed={tree} data-part={at.kind==='layer'&&at.index>0}>Tree {label(data.tree.value)}</button>
        <button onClick={()=>choose({kind:'layer',index:0})} aria-pressed={at.kind==='layer'&&!at.index}>Leaf {data.leaf.value}</button>
      </div>
      <div className="dg-layers">
        {[...data.layers].reverse().map(r=><button key={r.layer} onClick={()=>choose({kind:'layer',index:r.layer})}
          data-part={tree&&r.layer>0} aria-pressed={at.kind==='layer'&&at.index===r.layer}
          aria-label={'Layer '+r.layer+', tree '+r.tree+', leaf '+r.value+', '+bitLabel(r)}>
          <code>{r.bits}</code><small>Layer {r.layer}</small><b>{r.value}</b>
        </button>)}
      </div>
    </div>
  </div>
}

// Compact entry point from a hash or from height zero of the tree view.
export function DigestSource({digest,at,open}:{digest:string,at:Destination,open:()=>void}){
  const data=useMemo(()=>splitDigest(decodeHex(digest)),[digest])
  const range=selectedRange(data,at)
  return <button className="dg-source" title="Locate these bits in the message digest" onClick={open}>
    {bitLabel(range)} <code>{range.bits}</code><Icon name="inspect" size={14}/>
  </button>
}

type MapProps={
  digest:string, signing?:boolean, initial?:Destination, initialBit?:number, changedBit?:number, back?:()=>void,
  onFors?:(i:number)=>void,onLayer?:(i:number)=>void,selectTree?:(i:number)=>void,flip?:(bit:number)=>void,
}
export function DigestMap({digest,signing,initial={kind:'fors',index:0},initialBit,changedBit,back,onFors,onLayer,selectTree,flip}:MapProps){
  const [at,set]=useState<Destination>(initial)
  const [pin,mark]=useState(initialBit)
  const [math,expand]=useState(false)
  const [skips,toggle]=useState(false)
  // Keep a mounted code view and keyboard focus when the surrounding forest changes.
  const tree=selectTree && initial.kind==='fors' ? initial.index : undefined
  useLayoutEffect(()=>{
    if(tree===undefined)return
    set({kind:'fors',index:tree})
    mark(initialBit)
  },[tree,initialBit])
  const {width,ref}=useScene()
  const data=useMemo(()=>splitDigest(decodeHex(digest)),[digest])
  const range=selectedRange(data,at)
  const start=Math.floor(range.start/8),end=Math.ceil(range.end/8)
  const span=Math.min(width,(end-start)*218)
  const inset=(width-span)/2
  const jump=at.kind==='fors'?onFors:onLayer
  const n=at.kind==='tree'?0:at.index
  function choose(to:Destination){
    if(to.kind==='fors') selectTree?.(to.index)
    set(to)
    mark(undefined)
  }
  const state={data,range,at,choose}
  const name=at.kind==='tree'?'Layer 0 · Tree '+label(range.value):
    (at.kind==='fors'?'FORS tree '+n:'Layer '+n+' · Tree '+label(data.layers[n].tree))+' · Leaf '+range.value
  return <div data-diagram className="digest-map" ref={ref}>
    {changedBit!==undefined&&<div className="dg-edited">After hashing · bit {changedBit} flipped</div>}
    <Overview {...state} back={back} skips={skips} toggle={()=>toggle(!skips)}/>
    <svg className="dg-zoom" width="100%" height="30" aria-hidden="true">
      <path d={'M'+width*start/32+' 0 Q'+width*start/32+' 5 '+(width*start/32-3)+' 7 L'+(inset+1)+' 27 V30'+
        ' H'+(width-inset-1)+' V27 L'+(width*end/32+3)+' 7 Q'+width*end/32+' 5 '+width*end/32+' 0Z'}/>
    </svg>
    <div className="dg-lens" style={{width:span}}>
      <ByteWindow {...{data,range,changedBit,pin}} inspect={pos=>{mark(pos===pin?undefined:pos);expand(false)}}/>
    </div>
    <div className="dg-out" aria-live="polite" data-address={at.kind!=='fors'}>
      <button aria-expanded={math} onClick={()=>{mark(undefined);expand(!math)}} title="See the calculation">
        <span>{bitLabel(range)}</span>
        {at.kind!=='tree'&&<code>{range.bits}₂</code>}
        <span aria-hidden="true">→</span><b>{name}</b>
        <Icon name={math?'minus':'plus'} size={14}/>
      </button>
      {pin!==undefined&&<div className="dg-note"><BitNote {...state} bit={pin}/>
        {flip&&at.kind==='fors'&&pin>=range.start&&pin<range.end&&
          <button className="dg-owner" onClick={()=>flip(pin)}>{pin===changedBit?'Restore':'Flip'} bit {pin}</button>}
      </div>}
      {math&&<div className="dg-note"><Conversion {...state}/></div>}
    </div>
    <Destinations {...state}/>
    <div className="dg-foot">
      {jump?<button onClick={()=>jump(n)}>Open {at.kind==='fors'?'FORS tree ':'layer '}{n}<Icon name="right" size={14}/></button>:
        <span>Choose a leaf to trace its bits.</span>}
      <BipCode steps={choiceSteps(data,at,signing)}/>
    </div>
  </div>
}
