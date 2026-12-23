import { useState, type KeyboardEvent } from 'react'
import type { HyperExample } from './hyperPath.ts'
import { digestByte, digestFields, digestWidth, formatNumber, parameterLink, signatureParts } from './parameterGuide.ts'

// Each strip is a single Tab stop. The larger named buttons underneath
// provide another target for very small fields like the one-byte header.
function move(event:KeyboardEvent<HTMLButtonElement>, index:number, select:(i:number)=>void) {
  const keys=['ArrowLeft','ArrowRight','Home','End']
  if (!keys.includes(event.key)) return
  event.preventDefault()
  const buttons=event.currentTarget.parentElement!.querySelectorAll('button')
  const to=event.key==='Home'?0:event.key==='End'?buttons.length-1:
    (index+(event.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length
  select(to)
  buttons[to].focus()
}

export function SignatureMeasure({name,size}:{name:string,size:number}) {
  const parts=signatureParts(name)
  const [selected,pick]=useState(()=>parts.findIndex(p=>p.size===Math.max(...parts.map(f=>f.size))))
  const start=parts.slice(0,selected).reduce((a,p)=>a+p.size,0)
  const field=parts[selected]
  return <div className="pm-bytes">
    <div className="pm-brace">{formatNumber(size)} bytes</div>
    <div className="pm-bar" role="group" aria-label="Signature byte ranges">
      {parts.map((p,i)=><button key={i} aria-label={p.label+', '+p.size+(p.size===1?' byte':' bytes')}
        aria-pressed={i===selected} title={p.label+' · '+formatNumber(p.size)+' B'}
        tabIndex={i===selected?0:-1} onClick={()=>pick(i)} onKeyDown={e=>move(e,i,pick)} style={{flex:p.size}}/>)}
    </div>
    <div className="pm-fields" data-many={parts.length>5} role="group" aria-label="Signature components">
      {parts.map((p,i)=><button key={i} aria-pressed={i===selected} onClick={()=>pick(i)}>
        {p.label} <code>{formatNumber(p.size)} B</code>
      </button>)}
    </div>
    <div aria-live="polite" className="pm-offset">
      <div><b>{field.label}</b> · {field.size===1?'Byte '+start:'Bytes '+formatNumber(start)+'–'+formatNumber(start+field.size-1)}</div>
      <p>{field.detail}</p>
      {field.ref && <a href={parameterLink(field.ref)}>{field.ref} →</a>}
    </div>
  </div>
}

const boundary = (field:typeof digestFields[number]) => field.start || field.bytes-1

export function DigestMeasure({name,sample}:{name:string,sample:HyperExample}) {
  const [offset,pick]=useState(()=>boundary(digestFields.find(f=>f.name===name)??digestFields[0]))
  const {field,skipLeft,skipRight}=digestByte(offset)
  const bytes=sample.digest.slice(0,digestWidth*2).match(/../g)!
  const discarded=skipLeft+skipRight
  const value=parseInt(bytes[offset],16).toString(2).padStart(8,'0')
  const layer=sample.proof.layers[0]
  return <div className="pm-bytes">
    <div className="pm-brace">Digest prefix · {digestWidth} bytes</div>
    <div className="pm-bar pm-byte-grid" role="group" aria-label="Digest bytes, select a byte to read its bits">
      {bytes.map((b,i)=><button key={i} aria-label={`Byte ${i}, ${b}, ${digestByte(i).field.label}`}
        aria-pressed={i===offset} tabIndex={i===offset?0:-1} data-field={digestByte(i).field===field}
        onClick={()=>pick(i)} onKeyDown={e=>move(e,i,pick)}>{b}</button>)}
    </div>
    <div className="pm-fields" role="group" aria-label="Digest fields">
      {digestFields.map(f=><button key={f.name} aria-pressed={field===f} onClick={()=>pick(boundary(f))}>
        {f.label} <code>{f.bytes} B</code>
      </button>)}
    </div>
    <div className="pm-partial" aria-live="polite" aria-atomic="true">
      <span>Byte {offset}</span>
      <div>{value.split('').map((b,i)=><code key={i} data-unused={i<skipLeft||i>=8-skipRight}>{b}</code>)}</div>
      <span>{discarded?discarded+' bits unused':'8 bits used'}</span>
    </div>
    <div className="pm-offset" aria-live="polite">
      <div>{field.bits} bits → {field===digestFields[0]?'10 leaf choices':field===digestFields[1]?'Tree '+formatNumber(layer.tree):'Leaf '+layer.key}</div>
      <a href={parameterLink(name===field.name?field.ref:field.name)}>{name===field.name?field.ref:field.name} →</a>
    </div>
  </div>
}
