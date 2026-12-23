import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from './Icons.tsx'
import { BipCode } from './BipCode.tsx'
import { signatureSteps, step } from './bipSteps.ts'
import { N_LAYERS } from './digest.ts'
import { FORS_COUNT } from './fors.ts'
import { TW_CHAINS } from './xmss.ts'
import { MESSAGE_DIGITS } from './wotsTw.ts'
import { byteRange, hexByte, type LocatedByte } from './decoder.ts'
import { indexBits, type SignatureFormat } from './signatureFormat.ts'
import { forsWords, packetSlice, xmssWords } from './signingFlow.ts'
import { byteSize } from './signing.ts'
import type { Walkthrough } from './walkthrough.ts'

type Props={
  part:LocatedByte, bytes:Uint8Array, offset:number, choose:(n:number)=>void,
  format:SignatureFormat, trace?:Walkthrough, verification:string, slot:number
}

function ValueStrip({label,items,active,select,kind,digits}:{label:string,items:string[],active:number,
  select:(i:number)=>void,digits?:boolean,kind?:'chain'|'auth'|'group'|'byte'}){
  function move(e:KeyboardEvent<HTMLDivElement>){
    const buttons=Array.from(e.currentTarget.querySelectorAll('button'))
    const current=buttons.indexOf(e.target as HTMLButtonElement)
    const columns=buttons.findIndex(btn=>btn.offsetTop!==buttons[0].offsetTop)
    const next={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:items.length-1,
      ArrowUp:columns>0?current-columns:undefined,ArrowDown:columns>0?current+columns:undefined}[e.key]
    if(next===undefined||e.altKey||e.ctrlKey||e.metaKey)return
    e.preventDefault()
    const i=Math.min(items.length-1,Math.max(0,next))
    buttons[i]?.focus()
    if(!digits)select(i)
  }
  return <div className="dc-strip" data-kind={kind} data-size={items.length} role="group" aria-label={label} onKeyDown={move}>
    {items.map((text,i)=><button type="button" key={i} tabIndex={i===Math.max(active,0)?0:-1} aria-pressed={digits?undefined:i===active}
      aria-label={digits?'Chain '+i+', position '+text:undefined}
      data-checksum={kind==='chain'&&i>=MESSAGE_DIGITS} title={kind==='chain'&&i>=MESSAGE_DIGITS?'Checksum chain '+i:undefined}
      onClick={()=>select(i)}>{text}</button>)}
  </div>
}

const numbers=(count:number)=>Array.from({length:count},(_,i)=>String(i))
const siblings=(count:number)=>Array.from({length:count},(_,i)=>'S'+(i+1))

function PickWord({part,choose}:Pick<Props,'part'|'choose'>){
  const {field,word,count}=part
  const id=field.id
  const select=(i:number)=>choose(packetSlice(field,i).start)
  if(id==='auth'&&count>24)return <label className="dc-list">Sibling
    <select value={word} onChange={e=>select(Number(e.target.value))}>
      {siblings(count).map((name,i)=><option key={name} value={i}>{name}</option>)}
    </select> of {count}</label>
  if(id==='auth')return <div className="dc-line"><span>Path</span>
    <ValueStrip label="FXMSS siblings" kind="auth" items={siblings(count)} active={word} select={select}/></div>
  if(id==='wots')return <div className="dc-line">
    <button className="dc-counter" aria-pressed={!word} onClick={()=>select(0)}>Counter</button>
    <span>Chain</span>
    <ValueStrip label="WOTS+C chain" kind="chain" items={numbers(count-1)} active={word-1}
      select={i=>select(i+1)}/>
  </div>
  if(id!=='fors'&&id!=='hypertree')return null
  const fors=id==='fors', stride=fors?forsWords:xmssWords
  const group=Math.floor(word/stride), member=word%stride
  const name=fors?'Tree':'Layer'
  const size=fors?FORS_COUNT:N_LAYERS
  const chain=member<TW_CHAINS
  return <div className="dc-nested">
    <div className="dc-line"><span>{name}</span>
      <ValueStrip label={fors?'FORS tree':'Hypertree layer'} kind="group" items={numbers(size)} active={group}
        select={i=>select(i*stride+member)}/>
      <span className="dc-group-size">{byteSize(stride*16)} each</span>
      {!fors&&<div className="dc-part" role="group" aria-label="XMSS signature part">
        <button aria-pressed={chain} onClick={()=>select(group*stride)}>WOTS-TW</button>
        <button aria-pressed={!chain} onClick={()=>select(group*stride+TW_CHAINS)}>Path</button>
      </div>}
    </div>
    <div className="dc-line">
      <span>{fors?'Proof':chain?'Chain':'Path'}</span>
      <ValueStrip label={fors?'FORS proof':chain?'WOTS-TW chain':'XMSS siblings'}
        kind={!fors&&chain?'chain':'auth'}
        items={fors?['Secret',...siblings(stride-1)]:chain?numbers(TW_CHAINS):siblings(stride-TW_CHAINS)}
        active={fors||chain?member:member-TW_CHAINS}
        select={i=>select(group*stride+i+(fors||chain?0:TW_CHAINS))}/>
    </div>
  </div>
}

function BytePicker({offset,bytes,choose}:Pick<Props,'offset'|'bytes'|'choose'>){
  const [draft,type]=useState<string>()
  function commit(){
    if(draft?.length&&Number(draft)<bytes.length&&Number(draft)!==offset)choose(Number(draft))
    type(undefined)
  }
  return <div className="dc-jump">
    <button type="button" aria-label="Previous byte" disabled={offset===0} onClick={()=>choose(offset-1)}>
      <Icon name="left" size={15}/></button>
    <label>Byte <input aria-label="Go to byte" inputMode="numeric" enterKeyHint="go" aria-invalid={Number(draft)>=bytes.length} title={'Byte 0 to '+(bytes.length-1)}
      value={draft??offset} onChange={e=>type(e.target.value.replace(/\D/g,'').slice(0,4))}
      onFocus={e=>e.currentTarget.select()} onBlur={commit}
      onKeyDown={e=>{
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          e.preventDefault()
          type(undefined)
          choose(offset+(e.key==='ArrowUp'?1:-1))
        }
        if(e.key==='Escape'){e.stopPropagation();type(undefined)}
      }}/></label>
    {Number(draft)>=bytes.length&&<span className="dc-range" role="status">0–{bytes.length-1}</span>}
    <button type="button" aria-label="Next byte" disabled={offset===bytes.length-1} onClick={()=>choose(offset+1)}>
      <Icon name="right" size={15}/></button>
  </div>
}

function ByteView({part,offset,bytes,choose,trace}:Props){
  const changed=trace?.edit==='signature'&&offset===bytes.length-1
  const byte=bytes[offset]
  const bits=byte.toString(2).padStart(8,'0')
  const values=Array.from(bytes.subarray(part.start,part.end),hexByte)
  return <div className="dc-raw" data-long={values.length===16}>
    {values.length>1&&<ValueStrip label={byteRange(part.start,part.end)+' in hexadecimal'} kind="byte"
      items={values} active={offset-part.start} select={n=>choose(part.start+n)}/>}
    <div className="dc-binary" role="img" aria-label={'Byte '+offset+', hex '+hexByte(byte)+', binary '+bits+', decimal '+byte+(changed?', last bit changed':'')}>
      {values.length>1&&<Icon name="right" size={15}/>}
      <code>0x{hexByte(byte)}</code>
      <span className="dc-bits" aria-hidden="true">{bits.split('').map((bit,i)=><i key={i} data-on={bit==='1'} data-changed={changed&&i===7}>{bit}</i>)}</span>
      <span>=</span><code>{byte}</code>
    </div>
  </div>
}

function HeaderMath({format}:{format:SignatureFormat}){
  const {path,indicator,depth,indexBytes,expected}=format
  const sf=path==='stateful'
  return <div className="dc-math">
    <div><span>Path</span><strong>{sf?'Stateful':'Stateless'}</strong></div>
    {sf&&<>
      <Icon name="right" size={14}/>
      <div><span>Depth</span><code>255 − {indicator} = <b>{depth}</b></code></div>
      <Icon name="right" size={14}/>
      <div><span>Index width</span><code>⌈{Math.min(depth,indexBits)} / 8⌉ = <b>{indexBytes} B</b></code></div>
    </>}
    <Icon name="right" size={14}/>
    <div><span>Expected signature length</span>
      <code>{sf?'1 + 16 + '+indexBytes+' + 514 + '+depth+' × 16':'1 + 16 + 10 × 224 + 5 × 704'} = <b>{byteSize(expected)}</b></code>
    </div>
  </div>
}

function chainEnd(start:number){
  const left=15-start
  return left?'Position '+start+' → '+left+' '+(left===1?'hash':'hashes')+' → tip 15':
    'Position 15 · already at the tip'
}

function explain({part,format,trace,slot}:Props){
  const {field,word,bytes}=part
  const {depth,index,path}=format
  const proof=trace?.proof
  switch(field.id){
    case 'height':return ['Leaf height','A first byte below 0xff gives the leaf height. Each level below the root adds one 16-byte sibling.'+
      (depth>indexBits?' The index uses at most 32 bits.':'')]
    case 'tag':return ['Stateless tag','0xff selects stateless verification. R comes next, followed by ten FORS proofs and five XMSS signatures.']
    case 'R':return ['Randomizer','The verifier reads R from the signature and uses it in both hashes that produce the message digest.']
    case 'index':return ['Leaf index','At depth '+depth+', the encoded index must fit in '+Math.min(indexBits,depth)+(depth===1?' bit. ':' bits. ')+
      (trace?'Leaf '+slot+' in signing order has index '+index+' at this depth.':'Read this unsigned integer most significant byte first.'),
      '0x'+bytes+' = '+index+' < 2^'+Math.min(depth,indexBits)]
    case 'wots':{
      if(!word)return ['WOTS+C search counter','The signer searches for 32 digits that sum to 240. The verifier checks the transmitted counter once.',
        '0x'+bytes+' = '+parseInt(bytes,16)+(proof?.kind==='stateful'?'   ·   Σ digits = '+proof.sum:'')]
      if(proof?.kind==='stateful'&&proof.root===null)return ['WOTS+C · Chain '+(word-1),
        'This chain value is present, but the changed message failed the digit sum check before verification reached it.',
        'Σ digits = '+proof.sum+' ≠ 240']
      const pos=proof?.kind==='stateful'?proof.positions[word-1]:undefined
      return ['WOTS+C · Chain '+(word-1),'This 16-byte value starts the verifier’s walk to the chain tip. The digest and search counter determine the starting position.',
        pos!==undefined?chainEnd(pos):'32 chain values × 16 bytes = 512 bytes']
    }
    case 'auth':{
      const right=Math.floor(index/2**word)%2===1
      return ['FXMSS · Sibling '+(word+1),'This hash sits on the '+(right?'left':'right')+' of the current node. The verifier hashes the pair in left-to-right order.',
        'H(pk_seed, ADRS, '+(right?'S'+(word+1)+' ‖ node':'node ‖ S'+(word+1))+') → '+(word+1===depth?'stateful root':'parent hash')]
    }
    case 'fors':{
      const tree=Math.floor(word/forsWords), i=word%forsWords
      const pos=proof?.kind==='stateless'?proof.positions[tree]:undefined
      return ['FORS · Tree '+tree+' · '+(i?'Sibling '+i:'Secret'),
        i?'This sibling helps rebuild the selected tree’s root. S1 is next to the leaf, S13 is just below the root.':
          'The signature reveals one secret for this tree. Hashing it produces the leaf chosen by 13 bits of the message digest.',
        (pos===undefined?'':'Leaf '+pos+'   ·   ')+'1 secret + 13 siblings = 224 bytes']
    }
    case 'hypertree':{
      const layer=Math.floor(word/xmssWords), n=word%xmssWords
      const curr=proof?.kind==='stateless'?proof.layers[layer]:undefined
      const i=n-TW_CHAINS+1
      const signed=layer?'the root of layer '+(layer-1):'the FORS public key'
      if(n>=TW_CHAINS)return ['Layer '+layer+' · XMSS sibling '+i,
        'This hash is part of the nine-level path from a WOTS-TW public key to '+(layer===4?'the stateless root.':'this layer’s root.'),
        '560 B WOTS-TW + 9 × 16 B = 704 B']
      const checksum=n>=MESSAGE_DIGITS
      return ['Layer '+layer+' · WOTS-TW chain '+n,
        checksum?'Chains 32–34 encode the three checksum digits for '+signed+'.':
          'This chain signs a digit of '+signed+'. Its tip joins the other 34 tips to form one XMSS leaf.',
        curr?'Leaf '+curr.key+' · '+chainEnd(curr.digits[n]):'35 chain values × 16 bytes = 560 bytes']
    }
  }
}

function CounterDigits({positions,sum,part,choose}:Props&{positions:number[],sum:number}){
  const [open,toggle]=useState(false)
  return <>
    <button type="button" className="dc-show-sum" aria-expanded={open} onClick={e=>{
      const parent=e.currentTarget.parentElement
      toggle(!open)
      if(!open)requestAnimationFrame(()=>parent?.querySelector('.dc-sum')?.scrollIntoView({block:'nearest'}))
    }}>
      {open?'Hide digits':'Show 32 digits'} <Icon name={open?'minus':'plus'} size={14}/>
    </button>
    {open&&<div className="dc-sum">
      <p>Each digit gives one chain’s starting position. Select a digit to find its 16 bytes.</p>
      <div className="dc-line"><ValueStrip label="Chain starting positions" items={positions.map(String)}
        active={-1} digits kind="chain" select={i=>choose(packetSlice(part.field,i+1).start)}/>
        <code>Σ = {sum}{sum!==240?' ≠ 240':''}</code>
      </div>
    </div>}
  </>
}

export function DecoderValue(props:Props){
  const {part,format,trace,verification}=props
  const {field,word,target}=part
  const inspector=useRef<HTMLElement>(null)
  const fromDigit=useRef(false)
  useLayoutEffect(()=>{
    if(fromDigit.current&&field.id==='wots'&&word>0){
      inspector.current?.querySelector<HTMLButtonElement>('.dc-strip[data-kind=chain] [aria-pressed=true]')?.focus()
      fromDigit.current=false
    }
  },[field.id,word])
  const [title,note,equation]=explain(props)
  const sf=format.path==='stateful'
  const first=field.start===0
  const code=first?[step('readIndicator','Indicator',undefined,1928),...(sf?
    [step('readSf','Depth & width',undefined,[1942,1944]),step('readProof','Length',undefined,1954)]:
    [step('readIndicator','Stateless',undefined,1933),step('readSlLength','Length')])]:
    signatureSteps(sf,true,field.id,word)
  if(field.id==='index')code.push(step('readIndexLimit','Check'))
  const counter=field.id==='wots'&&word===0
  const traceable=trace&&target&&!counter&&trace.proof.root!==null
  const traceLabel=target?.view==='wots-c'?'Trace chain':target?.view==='fors'?'Trace tree':
    target?.view==='hypertree'&&target.chain!==undefined?'Trace chain':'Trace sibling'
  return <section ref={inspector} className="dc-inspect" id="dc-inspect" aria-labelledby="dc-value-name">
    <div className="dc-title">
      <h2 id="dc-value-name" aria-live="polite">{title}</h2>
      <code>{field.id==='height'?'leaf_height':field.id==='tag'?'indicator':
        field.id==='auth'?'xmss_auth':field.id==='wots'?word?'wots_sig':'counter':field.variable}</code>
      <span>{byteRange(part.start,part.end)}</span>
      <BytePicker {...props}/>
    </div>
    <PickWord {...props}/>
    <ByteView {...props}/>
    {first&&<HeaderMath format={format}/>}
    <div className="dc-note"><p>{note}</p>{equation&&<code>{equation}</code>}</div>
    <div className="dc-actions">
      <BipCode steps={code}/>
      {counter&&trace?.proof.kind==='stateful'&&<CounterDigits positions={trace.proof.positions} sum={trace.proof.sum} {...props}
        choose={n=>{fromDigit.current=true;props.choose(n)}}/>}
      {trace&&trace.edit!=='message'&&field.id==='R'&&
        <a href={'#adrs/message/'+(sf?props.slot:'stateless')+'/randomizer'}>How R is made <Icon name="right" size={14}/></a>}
      {trace&&trace.proof.root!==null&&field.id==='index'&&
        <a href={verification+'/fxmss'}>Trace leaf <Icon name="right" size={14}/></a>}
      {traceable&&<a href={verification+'/'+target.view+'/value/'+word}>{traceLabel} <Icon name="right" size={14}/></a>}
    </div>
  </section>
}
