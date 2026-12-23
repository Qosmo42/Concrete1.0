import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Icon } from '../Icons.tsx'
import { fingerprint } from '../merkle.ts'
import { bits, type ExampleProps } from './course.ts'
import type { BitRange } from '../digest.ts'

// Square per bit, in byte order, most significant bit first.
export function Print({value,columns=32,against}:{value:string,columns?:number,against?:string}){
  let dark='',changed=''
  for(let i=0;i<value.length;i++){
    const square='M'+i%columns+' '+Math.floor(i/columns)+'h.86v.86h-.86Z'
    if(against&&against[i]!==value[i])changed+=square
    else if(value[i]==='1')dark+=square
  }
  return <svg aria-hidden="true" className="lr-print" viewBox={'0 0 '+columns+' '+Math.ceil(value.length/columns)}>
    <path fill="currentColor" d={dark}/><path fill="var(--accent)" d={changed}/>
  </svg>
}

export function SignaturePrint({signature}:{signature:Uint8Array}){
  return <span className="lr-signature" role="img" aria-label={'Signature, '+signature.length.toLocaleString('en-US')+' bytes'}>
    <Print value={bits(signature)} columns={signature.length===580?145:480}/>
    <span>Signature</span>
  </span>
}

export function Arrow({back=false}:{back?:boolean}){
  return <svg className="lr-arrow" style={back?{transform:'rotate(180deg)'}:undefined} width="19" height="16" viewBox="0 0 20 16" aria-hidden="true">
    <path d="M1 8H18M12 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
}

export function KeyIcon({publicKey=false}:{publicKey?:boolean}){
  return <svg width="25" height="20" viewBox="0 0 29 21" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {publicKey?<path d="M1 10.5 8 3.5l7 7-7 7Z"/>:<circle cx="8" cy="10.5" r="6.2"/>}
    <circle cx="7" cy="10.5" r="1.2"/>
    <path d={publicKey?'M15 10.5h12v4m-5-4v3':'M14.5 10.5H27v4m-4-4v3m-4-3v2'}/>
  </svg>
}

// The two roots keep the same order and bit patterns as in Two signing paths.
export function SigningRoots({data,stateful}:ExampleProps&{stateful:boolean}){
  const caption='Alice’s public key contains both roots. Using the '+(stateful?'stateful':'stateless')+' root.'
  return <div className="lr-roots" role="img" aria-label={caption}>
    <div><KeyIcon publicKey/>Alice’s public key</div>
    <svg viewBox="0 0 400 24" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <path data-on={!stateful} d="M200 0C200 14 100 7 100 24"/>
      <path data-on={stateful} d="M200 0C200 14 300 7 300 24"/>
    </svg>
    {data.fields.slice(1).map(({label,value},i)=>
      <span key={label} data-on={stateful===(i===1)}><Print value={fingerprint(value)} columns={16}/>{label}</span>)}
  </div>
}

function BitChoice({range,source,unit}:{range:BitRange,source?:string,unit:'Leaf'|'Position'}){
  return <div className="lr-selection">
    <span>{source?source+' · bits':'Bits'} {range.start}–{range.end-1}</span><code>{range.bits}</code><Arrow/>
    <b>{unit} {range.value.toLocaleString('en-US')}</b>
  </div>
}

export function LeafChoice({range}:{range:BitRange}){
  return <BitChoice range={range} unit="Leaf"/>
}

// WOTS+C reads these four bits from the trial hash. WOTS-TW reads them
// directly from the value being signed. Keep the digit view identical.
export function PositionChoice({source,binary,index}:{source:string,binary:string,index:number}){
  const start=index*4,end=start+4
  const bits=binary.slice(start,end)
  return <BitChoice source={source} range={{start,end,bits,value:parseInt(bits,2)}} unit="Position"/>
}

export function Check({ok=true}:{ok?:boolean}){
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10"/>
    <path d={ok?'m7.5 12.2 3 3 6-6.5':'m8.6 8.6 6.8 6.8m0-6.8-6.8 6.8'}/>
  </svg>
}

// If a keyboard action replaces its own button, keep focus in this group.
export function Actions({children}:{children:ReactNode}){
  const group=useRef<HTMLDivElement>(null)
  const from=useRef<Element|null>(null)
  useLayoutEffect(()=>{
    if(from.current&&!from.current.isConnected&&document.activeElement===document.body){
      group.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
    }
    from.current=null
  })
  return <div className="lr-actions" ref={group} onClickCapture={e=>{
    if(e.detail===0)from.current=document.activeElement
  }}>{children}</div>
}

export function Reset({onClick,label='Reset'}:{onClick:()=>void,label?:string}){
  return <button className="lr-reset" onClick={onClick}><Icon name="replay" size={16}/>{label}</button>
}

// Two participants recur at both ends of the lesson. The drawings are
// decorative. Their roles and all actions have visible text equivalents.
export function Person({bob=false}:{bob?:boolean}){
  const id=useId()
  return <svg viewBox="0 0 132 132" className="lr-person" aria-hidden="true" fill="var(--paper)"
    stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    <defs><clipPath id={id}><circle cx="66" cy="66" r="62"/></clipPath></defs>
    <circle cx="66" cy="66" r="62" stroke="none" fill="var(--wash)"/>
    <g clipPath={'url(#'+id+')'}>
      {bob?<g transform="translate(132 0) scale(-1 1)">
        <path fill="currentColor" d="M48 79Q37 72 37 55C34 53 32 46 37 42C32 35 38 29 46 29C47 21 54 17 63 20C69 12 81 17 83 22C91 19 99 24 98 32C107 35 103 45 98 47C95 54 77 68 64 79Z"/>
        <path d="M54 61C43 50 39 69 53 72L52 93L77 104L78 84Q97 83 96 69L98 66Q100 64 96 60L93 55L92 42Q80 45 73 38Q73 45 59 48L58 60L55 63Z"/>
        <path fill="currentColor" d="M78 84Q68 84 62 79L78 91Z"/>
        <path d="M49 63L52 66M82 75q5 1 8-3M70 50q4-2 9-1m11 0q4-1 6 1"/>
        <path fill="none" strokeWidth="2.2" d="M54 56L68 58M84 58q4-2 6 0"/>
        <g fill="none" strokeWidth="2.2"><circle cx="76" cy="59" r="8"/><ellipse cx="96" cy="58" rx="6" ry="7.5"/></g>
        <path strokeWidth="3.1" d="M79 59v1M98 58v1"/>
        <path fill="var(--paper)" d="M14 136Q17 103 49 94L79 95Q110 100 117 136Z"/>
        <path fill="var(--accent)" d="M49 87Q64 98 79 89L82 97Q65 108 45 95Z"/>
        <path fill="none" stroke="var(--accent)" strokeWidth="2.2" d="M17 110H111M17 117H111M17 124H111"/>
        <path fill="none" stroke="var(--paper)" strokeWidth="1.25" d="M44 39Q48 31 57 33M59 28Q67 24 73 30M81 28Q92 27 91 35"/>
      </g>:<g>
        <path fill="currentColor" d="M33 45C17 36 26 17 41 17Q57 17 57 31Q85 19 95 48Q100 59 94 77Q87 90 94 101L38 99Q34 84 37 73Q25 55 33 45Z"/>
        <path d="M52 62Q44 55 43 63Q42 71 51 71L50 93Q65 110 78 96L76 84Q94 83 94 68L97 65Q99 63 94 59L92 51Q83 49 76 38Q71 52 53 57Z"/>
        <path fill="currentColor" d="M76 84Q69 84 61 79L77 92Z"/>
        <path d="M48 64l3 2M80 75q6 1 9-3M65 50q5-3 10-1M85 49q4-1 6 1"/>
        <path strokeWidth="3.3" d="M73 58v1M90 57v1"/>
        <circle cx="49" cy="72" r="3" fill="var(--paper)"/>
        <path fill="var(--accent)" d="M13 138Q16 104 46 94L50 87Q62 97 77 90L83 96Q110 106 114 138Z"/>
        <path stroke="var(--paper)" strokeWidth="1.3" fill="none" d="M45 95Q62 106 81 96M34 111l1 14m57-13 2 13M38 43Q47 29 66 30M37 57Q54 53 62 41M30 33Q32 24 41 24"/>
      </g>}
    </g>
  </svg>
}
