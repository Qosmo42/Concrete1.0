import { useEffect, useMemo, useRef, useState } from 'react'
import { Header } from './Lesson.tsx'
import { Icon } from './Icons.tsx'
import { ExampleShape } from './ExampleShape.tsx'
import { useExample } from './ExampleContext.ts'
import { BipCode } from './BipCode.tsx'
import { step } from './bipSteps.ts'
import { byteSize } from './signing.ts'
import { verificationHref } from './VerificationNavigation.ts'
import { decodeHref, decoderHome, hexByte, locateByte, tryFormat, type DecoderRoute, type FormatTrial } from './decoder.ts'
import { readFormat, readFields, maxStateful, minStateful, parseSignatureHex } from './signatureFormat.ts'
import { DecoderMap } from './DecoderMap.tsx'
import { DecoderValue } from './DecoderValue.tsx'
import type { SigningPath } from './demoSignatures.ts'
import type { Walkthrough } from './walkthrough.ts'
import { hex } from './wots.ts'
import { LEAVES } from './merkle.ts'
import './signingFlow.css'
import './decoder.css'

type Props={route:DecoderRoute,samples:Record<SigningPath,Walkthrough>}
type Format=ReturnType<typeof readFormat>

function HexInput({load,close}:{load:(bytes:Uint8Array)=>void,close:()=>void}){
  const [error,report]=useState<string>()
  const input=useRef<HTMLTextAreaElement>(null)
  useEffect(()=>{input.current?.focus()},[])
  return <form className="dc-import" onSubmit={e=>{
    e.preventDefault()
    const result=parseSignatureHex(input.current!.value)
    if(result.bytes)load(result.bytes)
    else report(result.error)
  }} onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <label htmlFor="dc-hex">Public signature in hex</label>
    <textarea id="dc-hex" ref={input} rows={3} spellCheck={false} autoComplete="off" autoCapitalize="off"
      aria-invalid={!!error} aria-describedby="dc-hint" placeholder="fc …" onChange={()=>report(undefined)}/>
    <div>
      <span id="dc-hint" role="status" data-error={!!error}>{error??'Decoded only in this tab. No message or key needed.'}</span>
      <button type="button" onClick={close}>Cancel</button>
      <button type="submit" className="dc-submit">Decode hex <Icon name="right" size={14}/></button>
    </div>
  </form>
}

function CopyHex({bytes}:{bytes:Uint8Array}) {
  const [copied,report]=useState<'Copied'|'Select hex'>()
  useEffect(()=>{report(undefined)},[bytes])
  useEffect(()=>{
    if(copied!=='Copied')return
    const t=setTimeout(()=>report(undefined),2400)
    return ()=>clearTimeout(t)
  },[copied])
  async function copy(){
    try { await navigator.clipboard.writeText(hex(bytes));report('Copied') }
    catch { report('Select hex') }
  }
  return <>
    <button type="button" className="dc-copy" onClick={copy}>
      <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
        <rect x="7" y="6" width="10" height="12" rx="1.5"/><path d="M4 14H3V2h10v1"/>
      </svg><span aria-live="polite">{copied??'Copy hex'}</span>
    </button>
    {copied==='Select hex'&&<textarea className="dc-copy-text" aria-label="Signature hex" readOnly value={hex(bytes)}
      ref={el=>{el?.select()}} onBlur={()=>report(undefined)}/>}
  </>
}

function Rejection({format,bytes,restore,trial}:{format:Format,bytes:Uint8Array,restore:()=>void,trial?:FormatTrial}) {
  const n=bytes.length
  if(format.issue==='empty')return <div className="dc-reject" role="alert">No indicator byte. The signature is empty.
    <BipCode steps={[step('readEmpty','Empty')]}/></div>
  const {issue,indicator,path,depth,index,expected,indexBytes}=format
  const badIndex=issue==='index'
  const diff=expected-n
  const reason=badIndex?'Index out of range':issue==='bounds'?'Outside the stateful size limits':
    Math.abs(diff).toLocaleString('en-US')+' '+(Math.abs(diff)===1?'byte':'bytes')+(diff>0?' missing':' extra')
  const check=badIndex?step('readIndexLimit','Index'):issue==='stateless'?step('readSlLength','Length'):
    issue==='bounds'?step('readBounds','Length'):step('readProof','Length',undefined,[1954,1955])
  return <section className="dc-reject" tabIndex={-1} aria-labelledby="dc-reason">
    <div className="dc-reject-flow">
      <div>First byte<code>0x{hexByte(indicator)}</code></div>
      <Icon name="right" size={16}/><div>Path<strong>{path==='stateful'?'Stateful':'Stateless'}</strong></div>
      <Icon name="right" size={16}/><div>{badIndex?'Allowed index':'Expected'}<strong>{badIndex?'0–'+(2**depth-1):byteSize(expected)}</strong></div>
      <Icon name="right" size={16}/><div>Received<strong>{badIndex?index:byteSize(n)}</strong></div>
    </div>
    <div className="dc-failure" role="status">
      <strong id="dc-reason">Format rejected · {reason}</strong>
      <p>{badIndex?'At depth '+depth+', the '+indexBytes+'-byte index must be smaller than 2^'+depth+'.':
        issue==='stateless'?'The ff indicator requires 16 bytes of R, 2,240 bytes of FORS and 3,520 bytes of hypertree data.':
        issue==='bounds'?'Stateful signatures must contain '+byteSize(minStateful)+' to '+byteSize(maxStateful)+'. The verifier stops before reading the index.':
        'Depth '+depth+' requires '+depth+' sibling '+(depth===1?'hash':'hashes')+' of 16 bytes each. The proof length must match exactly.'}</p>
    </div>
    <div className="dc-actions"><BipCode steps={[check,step('readIndicator','Indicator',undefined,1928)]}/>
      {trial&&<button className="dc-restore" onClick={restore}><Icon name="replay" size={15}/>Restore original</button>}
    </div>
  </section>
}

export function DecoderLesson({route,samples}:Props) {
  const {slot,setSlot}=useExample()
  const {page,path,edit}=route
  // A visit to the stateful example should not change the reason for fallback.
  const [exhausted]=useState(route.exhausted)
  const [pasted,setPasted]=useState<Uint8Array>()
  const [localOffset,move]=useState(0)
  const [paste,open]=useState(false)
  const [testing,toggle]=useState(false)
  const [trial,simulate]=useState<FormatTrial>()
  const pasteToggle=useRef<HTMLButtonElement>(null)
  const main=useRef<HTMLElement>(null)
  const trace=samples[path]
  const home=decoderHome(route,slot)
  const verify=verificationHref({path,slot,edit})
  const source=pasted??trace.sig
  const decoded=useMemo(()=>{
    const format=readFormat(source)
    return {format,fields:format.issue?undefined:readFields(source,format).fields}
  },[source])
  const {fields,format}=decoded
  const bytes=trial&&!format.issue?tryFormat(source,format,trial):source
  const offset=Math.min(pasted?localOffset:route.offset,Math.max(source.length-1,0))
  const part=fields&&locateByte(fields,offset)
  useEffect(()=>{
    // A shallower leaf can have fewer siblings than the previous one.
    if(!pasted&&route.offset!==offset)setSlot(slot,decodeHref(home,offset))
  },[home,offset,pasted,route.offset,setSlot,slot])
  function focusAfterChange(selector:string){
    requestAnimationFrame(()=>main.current?.querySelector<HTMLElement>(selector)?.focus())
  }
  function restore(){
    reset()
    focusAfterChange('.dc-format button')
  }
  function experiment(which:FormatTrial){
    simulate(which)
    focusAfterChange('.dc-restore')
  }
  function reset(){
    simulate(undefined)
    toggle(false)
    open(false)
  }
  function change(next:SigningPath,index=slot,at=0){
    reset()
    setPasted(undefined)
    setSlot(index,decodeHref(decoderHome({...route,path:next,exhausted},index),at))
  }
  function choose(n:number){
    if(n<0||n>=source.length||!Number.isInteger(n))return
    if(pasted)move(n)
    else setSlot(slot,decodeHref(home,n))
  }
  function load(sig:Uint8Array){
    reset()
    setPasted(sig)
    move(0)
    focusAfterChange('.dc-fields button[aria-pressed="true"],.dc-reject')
  }
  return <>
    <Header page={page} path={path} verificationSlot={slot} pageHref={home} specSection="shrincs_verify"/>
    <main ref={main} className="dc-lesson" onKeyDown={e=>{
      if(e.defaultPrevented||e.key!=='Escape')return
      if(paste){open(false);pasteToggle.current?.focus()}
      else if(trial)restore()
      else toggle(false)
    }}>
      <div className="dc-heading">
        <h1>Signature decoder</h1>
        <div className="sn-paths" role="group" aria-label="Signature examples">
          {(['stateful','stateless'] as const).map(id=><button key={id} aria-pressed={!pasted&&id===path}
            onClick={()=>change(id)} aria-label={id==='stateful'?'Stateful example':'Stateless example'}>
            {id==='stateful'?'Stateful':'Stateless'}<small>{byteSize(samples[id].sig.length)}</small>
          </button>)}
        </div>
        <a className="dc-back" href={home}><Icon name="left" size={15}/>{page==='signing'?'Signing':'Verification'}</a>
      </div>
      <div className="dc-toolbar">
        {pasted?<div className="dc-local"><strong>Pasted hex · {byteSize(pasted.length)}</strong>
          <button onClick={()=>change(path)}>Return to example</button></div>:<>
          <ExampleShape pause={reset}/>
          {path==='stateful'&&<label className="dc-leaf">Leaf {slot} <Icon name="down" size={14}/>
            <select aria-label="Example leaf" value={slot} onChange={e=>change(path,Number(e.target.value),offset)}>
              {Array.from({length:LEAVES},(_,n)=><option key={n} value={n}>Leaf {n}</option>)}
            </select>
          </label>}
        </>}
        <div className="dc-files">
          <CopyHex bytes={bytes}/>
          <button ref={pasteToggle} aria-expanded={paste} onClick={()=>open(!paste)}>Paste hex <Icon name={paste?'minus':'plus'} size={14}/></button>
        </div>
      </div>
      {paste&&<HexInput load={load} close={()=>{open(false);pasteToggle.current?.focus()}}/>}
      {!trial&&!pasted&&edit!=='none'&&<div className="dc-edited">
        {edit==='message'?'Edited message · signature bytes unchanged':'Edited signature · last bit changed'}
        {edit==='signature'&&(offset===source.length-1?
          <code>Byte {offset} · 0x{hexByte(source[offset]^1)} → 0x{hexByte(source[offset])}</code>:
          <button onClick={()=>choose(source.length-1)}>Find byte {source.length-1} <Icon name="right" size={13}/></button>)}
      </div>}
      {trial||format.issue||!fields||!part?
        <Rejection format={readFormat(bytes)} restore={restore} {...{bytes,trial}}/>:<>
          <DecoderMap {...{fields,bytes,offset,choose,part}} changed={!pasted&&edit==='signature'}/>
          <DecoderValue {...{part,bytes,offset,choose,format}} trace={pasted?undefined:trace}
            verification={verify} slot={slot}/>
          <div className="dc-format" data-local={!!pasted}>
            <span><svg viewBox="0 0 18 18" width="17" height="17" aria-hidden="true"><circle cx="9" cy="9" r="7.5"/><path d="m5.7 9 2.2 2.2 4.5-4.6"/></svg>
              <strong>Format matches</strong><span>{pasted?'Signature unverified':byteSize(source.length)+' expected'}</span></span>
            <button aria-expanded={testing} onClick={()=>{
              toggle(!testing)
              if(!testing)requestAnimationFrame(()=>main.current?.querySelector('.dc-tests')?.scrollIntoView({block:'nearest'}))
            }}>Test format <Icon name={testing?'minus':'plus'} size={14}/></button>
            {!pasted&&<a href={verify}>Verify signature <Icon name="right" size={15}/></a>}
          </div>
          {testing&&<div className="dc-tests" role="group" aria-label="Try an invalid format">
            <span>Try a change before hashing</span>
            <button onClick={()=>experiment('indicator')}>Change first byte to {format.path==='stateful'?'ff':'fc'}</button>
            <button onClick={()=>experiment('truncate')}>Remove last byte</button>
            {format.path==='stateful'&&format.depth<8*format.indexBytes&&<button onClick={()=>experiment('index')}>Out-of-range index</button>}
          </div>}
        </>}
    </main>
  </>
}
