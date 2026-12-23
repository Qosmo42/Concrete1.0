import type { KeyboardEvent } from 'react'
import type { Destination } from './digest.ts'
import type { Location } from './hashLesson.ts'
import { SignatureR } from './MessageGraph.tsx'
import { Icon } from './Icons.tsx'
import { DigestSplit } from './FormulaLink.tsx'
import { difference } from './messageTrace.ts'
import { decodeHex } from './merkle.ts'
import type { MessageExperiment } from './useMessageExperiment.ts'
import './messageBytes.css'

const pairs=(hex:string)=>hex.match(/../g)??[]

// The unkeyed SHA-256 calls use all 32 bytes. HMAC discards its second
// half and the stateless digest has three independently rounded fields.
function Strip({value,label,dim,open}:{value:string,label:string,dim?:boolean,open?:()=>void}){
  const group=<>
    <span className="mb-caption">{label} {open&&<Icon name="right" size={13}/>}</span>
    <span className="mb-values">{pairs(value).map((byte,i)=><code key={i}>{byte}</code>)}</span>
  </>
  return open?<button className="mb-strip" onClick={open} aria-label={label}>{group}</button>:
    <div className="mb-strip" data-dim={dim}>{group}</div>
}

type OutputProps={
  lab:MessageExperiment,at:Location,next?:()=>void,split:(to:Destination)=>void
}

export function MessageOutput({lab,at,next,split}:OutputProps){
  const {sf,trace:{values,inputs,edit}}=lab
  const {digest}=values
  const edited=edit.bit!==undefined
  if(at.node==='randomizer')return <div className="mb-output mb-cut" role="group" aria-label="HMAC output, 32 bytes">
    <Strip label={edited?'Original R · follow R′ into the digest':'Use the first 16 bytes as R in the digest'} value={inputs.R} open={next}/>
    <Strip label="Discard the last 16 bytes" value={inputs.mac.slice(32)} dim/>
  </div>
  if(at.node==='inner'||sf)return <div className="mb-output">
    <Strip label={at.node==='inner'?'Use all 32 bytes in the second hash':
      edited?'Check the original counter with this digest':'Use the 32-byte digest in grinding'}
      value={at.node==='inner'?values.inner:digest} open={next}/>
  </div>
  return <div className="mb-output mb-split" aria-label="Stateless digest fields" role="group">
    <Strip label="FORS · 17 B" value={digest.slice(0,34)} open={()=>split({kind:'fors',index:0})}/>
    <Strip label="Tree · 5 B" value={digest.slice(34,44)} open={()=>split({kind:'tree'})}/>
    <Strip label="Leaf · 2 B" value={digest.slice(44,48)} open={()=>split({kind:'layer',index:0})}/>
    <Strip label="Unused · 8 B" value={digest.slice(48)} dim/>
  </div>
}

// The amount is in the middle of the example. Locate the actual edited
// byte so the same view also works for custom text.
function TextBit({before,message}:{before:string,message:string}){
  const from=new TextEncoder().encode(before),to=decodeHex(message)
  const index=from.findIndex((byte,i)=>byte!==to[i])
  if(index<0||from.length!==to.length)return null
  const previous=from[index],current=to[index]
  function byte(n:number){
    return <code>0x{n.toString(16).padStart(2,'0')} <span>{Array.from(n.toString(2).padStart(8,'0'),(bit,i)=>
      <span key={i} data-changed={!!((previous^current)&(128>>i))}>{bit}</span>)}</span></code>
  }
  return <div className="mb-text-bit">
    <span>Text byte {index}</span>
    <div>{byte(previous)}<span>→</span>{byte(current)}</div>
  </div>
}

export function BoundMessage({lab,advance}:{lab:MessageExperiment,advance?:()=>void}){
  const {sf,trace:{inputs:v,edit},boundField,focusField}=lab
  const fields=[
    ['mode','Mode',v.prefix.slice(0,2),'The first byte selects a plain message.'],
    ['length','len(ctx)',v.prefix.slice(2,4),'One byte records the length of the context.'],
    ['context','ctx',v.prefix.slice(4),'The example uses an empty context. It contributes no bytes.'],
    ['root',sf?'sl_root':'sf_root',sf?v.sl_root:v.sf_root,
      'Including the '+(sf?'stateless':'stateful')+' root binds the message to both halves of the public key.'],
    ['message','Message',v.message,'The text contributes '+v.message.length/2+(v.message.length===2?' byte':' bytes')+' in UTF-8.'],
  ] as const
  const selection=boundField==='prefix'?
    ['prefix','Prefix',v.prefix,'The first 00 marks a plain message. The second 00 gives the length of the empty context.']:
    fields.find(([id])=>id===boundField)
  return <section className="mb-bound" aria-label="Bound message layout">
    {!advance&&<div className="mb-heading">
      <strong>M · {v.bound.length/2} bytes</strong><span>Join the fields from left to right before deriving R.</span>
    </div>}
    <div className="mb-fields" data-join={!!advance}>
      {fields.map(([id,name,data],i)=><button key={id} aria-pressed={boundField===id||boundField==='prefix'&&i<3}
        onClick={()=>focusField(boundField===id?undefined:id)}>
        <span>{name}</span><code dir="auto">{id==='message'?(edit.text?'“'+edit.text+'”':'empty'):id==='root'?data.slice(0,10)+'…':data||'empty'}</code>
      </button>)}
      {advance&&<button type="button" className="mb-assembled" onClick={advance} aria-label="Use M in the randomizer">
        <span><b>M</b> · {v.bound.length/2} bytes</span><span>Use in randomizer <Icon name="right" size={13}/></span>
      </button>}
    </div>
    <div aria-live="polite">
      {selection&&<div className="mb-selection">
        <span>{selection[3]}</span>
        {selection[2]&&<code aria-label={selection[1]+' in hex'}>{pairs(selection[2]).join(' ')}</code>}
      </div>}
    </div>
    {(!boundField||boundField==='message')&&!lab.pending&&!lab.error&&lab.beforeFlip!==undefined&&<TextBit before={lab.beforeFlip} message={v.message}/>}
  </section>
}

// Keyboard users can move along a row without tabbing through all 16
// bytes. Arrow keys move the byte selection, but never edit the message.
export function moveInRow(e:KeyboardEvent<HTMLButtonElement>,i:number,count:number,select?:(n:number)=>void){
  const n=e.key==='ArrowLeft'?i-1:e.key==='ArrowRight'?i+1:e.key==='Home'?0:e.key==='End'?count-1:-1
  if(n<0||n>=count)return
  e.preventDefault()
  select?.(n)
  e.currentTarget.parentElement?.querySelectorAll('button')[n]?.focus({preventScroll:true})
}

export function PositionBytes({lab,full}:{lab:MessageExperiment,full?:string}){
  const {pair,focusPair,trace:{mapping}}=lab
  if(!mapping)return null
  const bytes=pairs(mapping.mapped)
  const [high,low]=mapping.positions.slice(2*pair,2*pair+2)
  const four=(n:number)=>n.toString(2).padStart(4,'0')
  return <section className="mb-positions" aria-label="From 16 bytes to 32 chain positions">
    <div className="mb-heading">
      <strong>16 bytes → 32 positions</strong>
      <span>Each half of a byte picks a position from 0 to 15.</span>
      <span className="mb-sum" data-met={mapping.sum===240}>Σ {mapping.sum===240?'= 240':mapping.sum+' ≠ 240'}</span>
    </div>
    <div className="mb-row" role="group" aria-label="H_grind bytes and positions">
      {bytes.map((byte,i)=><button key={i} onClick={()=>focusPair(i)} onKeyDown={e=>moveInRow(e,i,bytes.length,focusPair)}
        aria-pressed={i===pair} tabIndex={i===pair?0:-1} aria-label={'Byte '+i+', hex '+byte+', chains '+2*i+' and '+(2*i+1)}>
        <code>{byte}</code>
        <span><small>{mapping.positions[2*i]}</small><small>{mapping.positions[2*i+1]}</small></span>
      </button>)}
    </div>
    <div className="mb-decode" aria-live="polite">
      <span>Byte {pair} <code>0x{bytes[pair]}</code></span>
      <span>Chain {pair*2} <code>{four(high)} → {high}</code></span>
      <span>Chain {pair*2+1} <code>{four(low)} → {low}</code></span>
    </div>
    {full&&<details><summary>Full SHA-256 result <Icon name="down" size={13}/></summary>
      <DigestSplit kept={full.slice(0,32)} discarded={full.slice(32)}/></details>}
  </section>
}

export function RandomizerBytes({lab,source}:{lab:MessageExperiment,source?:()=>void}){
  const {trace:{values,inputs,edit},byte,focusByte,changeR}=lab
  const bytes=pairs(values.R)
  const before=pairs(inputs.R)[byte]
  const after=bytes[byte]
  const changed=edit.bit!==undefined
  const bits=difference(inputs.digest,values.digest)
  return <section className="mb-r" aria-label="Edit the received randomizer">
    <div className="mb-heading">
      <strong>{changed?'R′':'R'} · signature bytes 1–16</strong>
      <span>Select a byte, then flip any bit below.</span>
      <SignatureR lab={lab}/>
      {source&&<button className="ah-follow" onClick={source}><Icon name="left" size={14}/>How R was made</button>}
    </div>
    <div className="mb-row" role="group" aria-label="16 randomizer bytes">
      {bytes.map((b,i)=><button key={i} aria-pressed={byte===i} tabIndex={byte===i?0:-1}
        data-edited={changed&&Math.floor(edit.bit!/8)===i}
        aria-label={'R byte '+i+', hex '+b} onClick={()=>focusByte(i)}
        onKeyDown={e=>moveInRow(e,i,16,focusByte)}>
        <code>{b}</code><small>{i}</small>
      </button>)}
    </div>
    <div className="mb-binary">
      <div className="mb-hex"><code>R[{byte}]</code> = <code>0x{before}</code>{before!==after&&<> → <code>0x{after}</code></>}</div>
      <div role="group" aria-label={'Bits of byte '+byte}>
        {Array.from(parseInt(after,16).toString(2).padStart(8,'0'),(value,i)=>{
          const j=byte*8+i
          return <button key={i} aria-label={(edit.bit===j?'Restore':'Flip')+' bit '+j+', currently '+value}
            aria-pressed={edit.bit===j} onClick={()=>changeR(j)} onKeyDown={e=>moveInRow(e,i,8)}>
            <code>{value}</code><small>{j}</small>
          </button>
        })}
      </div>
      <div className="mb-result" aria-live="polite">
        {changed?<span><b>{bits}</b> of 256 digest bits changed</span>:
          <span>Each column is one byte.</span>}
      </div>
    </div>
  </section>
}
