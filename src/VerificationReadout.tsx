import { FlowReadout, Hex, withinStrip } from './FlowParts.tsx'
import { messageStep, type Binding } from './flowDetail.ts'
import { Icon } from './Icons.tsx'
import { comparison } from './verification.ts'
import { verifyFormula } from './verificationEquations.ts'
import { readID, readTarget, receivedValue, type VerifyState } from './verificationFlow.ts'
import { forsWords, signBlock, xmssWords } from './signingFlow.ts'
import { TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'
import { FORS_HEIGHT } from './fors.ts'
import { LEAVES, decodeHex } from './merkle.ts'
import { splitDigest } from './digest.ts'
import type { ChainSet } from './wotsTw.ts'
import type { SigningView } from './signing.ts'

type Props=VerifyState & {
  detailed:boolean, binding?:Binding, expand:()=>void,
  step:number,labels:string[],jump:(step:number)=>void,playing:boolean,pause:()=>void,
  visit:(view:SigningView,word?:number)=>void,select:(slot:number)=>void,restore:()=>void
}

function Received({data,focus,first,second,pick}:VerifyState){
  const id=readID(focus)!
  const field=data.fields.find(f=>f.id===id)!
  const i=id==='wots'||id==='fors'?first:id==='auth'||id==='hypertree'?second:0
  const part=receivedValue(field,i)
  const title=part.label
  const target=readTarget(id,i)
  const skipped=data.stopped&&(target==='first'||target==='second')
  const destination=skipped?'positions':target
  const label=skipped?'Why skipped?':target==='signature'?'Read header':target==='R'?'Read R':target==='positions'?'Check counter':'Trace '+title.toLowerCase()
  return <div className="sn-packet-control">
    {part.count>1&&<div className="sn-scrub">
      <button aria-label="Previous value" disabled={!i} onClick={()=>pick(focus,i-1)}><Icon name="left" size={15}/></button>
      <input type="range" min={0} max={part.count-1} step={1} value={i} aria-label={'Inspect '+field.label+' values'}
        aria-valuetext={title} onChange={e=>pick(focus,e.currentTarget.valueAsNumber)}/>
      <button aria-label="Next value" disabled={i===part.count-1} onClick={()=>pick(focus,i+1)}><Icon name="right" size={15}/></button>
    </div>}
    <span>{title}</span><span>{part.end-part.start===1?'Byte '+part.start:'Bytes '+part.start+'–'+(part.end-1)}</span>
    <Hex value={part.bytes}/>
    <button className="sn-link-btn" onClick={()=>pick(destination,i,id==='hypertree'?'piece':undefined)}>
      {label} <Icon name="right" size={14}/>
    </button>
  </div>
}

function Positions({data,pick,first,detailed}:Props){
  const {proof}=data.trace
  if(proof.kind==='stateful'&&data.stopped)return null
  if(proof.kind==='stateful')return <div className="sn-strip">
    {!detailed&&<button className="sn-link-btn" onClick={()=>pick('read-wots',0)}>Counter {proof.counter}</button>}
    <div className="sn-digits" onKeyDown={withinStrip} role="group" aria-label="32 positions in chain order">
      {proof.positions.map((pos,i)=><button key={i} tabIndex={i===first-1?0:-1}
        title={'Chain '+i+' · position '+pos} aria-label={'Chain '+i+', position '+pos} onClick={()=>pick('first',i+1)}>{pos}</button>)}
    </div>
    <span>Sum <b>{proof.sum}</b></span>
  </div>
  const d=splitDigest(decodeHex(data.trace.digest))
  return <div className="sn-strip">
    <span>Leaf indices</span>
    <div className="sn-indices" role="group" aria-label="Leaves selected by the digest" onKeyDown={withinStrip}>
      {d.leaves.map(({start,end,value},i)=><button key={i} tabIndex={i===Math.floor(first/forsWords)?0:-1}
        title={'Tree '+i+' · bits '+start+'–'+(end-1)} aria-label={'Tree '+i+', bits '+start+' to '+(end-1)+', leaf '+value}
        onClick={()=>pick('first',i*forsWords)}>{value}</button>)}
    </div>
    <button className="sn-link-btn" onClick={()=>pick('second',0)}>Tree {d.tree.value} · leaf {d.leaf.value}<Icon name="right" size={14}/></button>
  </div>
}

function Chain({chains,i,pick,probe,focus,first,second}:VerifyState&{chains:ChainSet,i:number}){
  const {start}=chains.rows[i]
  const selected=typeof probe==='number'&&probe>=start?probe:start
  return <div className="sn-chain" onKeyDown={withinStrip} role="group" aria-label={'Chain '+i+' from signature to tip'}>
    <span>Chain {i}</span>
    {Array.from({length:16},(_,pos)=><button key={pos} disabled={pos<start}
      data-hit={pos===start} data-past={pos>start&&pos<=selected} aria-pressed={pos===probe} tabIndex={pos===selected?0:-1}
      aria-label={pos<start?'Unavailable position '+pos:pos===start?'Read signature at position '+start:'Hash to position '+pos}
      title={pos<start?'Unavailable to the verifier':pos===start?'Received signature value':'F · '+(pos-1)+' → '+pos}
      onClick={()=>pick(focus,focus==='first'?first:second,probe===pos?'piece':pos)}>{pos}</button>)}
    <span>Tip</span>
  </div>
}

function ProofGuide(props:VerifyState){
  const {data,focus,first,second,probe,pick}=props
  const {proof}=data.trace
  if(data.stopped)return null
  if(focus==='combine'){
    const sf=proof.kind==='stateful'
    return <div className="sn-strip">
      <span>{sf?'32 tips':'10 roots'}</span>
      <div className={sf?'sn-digits':'sn-indices'} role="group" aria-label={sf?'Choose a tip':'Choose a tree root'} onKeyDown={withinStrip}>
        {proof.positions.map((_,i)=><button key={i} tabIndex={i===(sf?first-1:Math.floor(first/forsWords))?0:-1}
          aria-label={sf?'Chain '+i+' tip':'Tree '+i+' root'}
          onClick={()=>pick('first',sf?i+1:i*forsWords+FORS_HEIGHT,sf?15:undefined)}>{i}</button>)}
      </div>
    </div>
  }
  if(focus!=='first'&&focus!=='second')return null
  if(proof.kind==='stateful'){
    if(!proof.chains)return null
    if(focus==='first')return <Chain {...props} chains={proof.chains} i={first-1}/>
    const slot=proof.chains.leaf
    return <div className="sn-siblings" role="group" aria-label="FXMSS authentication path">
      <button onClick={()=>pick('combine')}>Leaf {slot}</button>
      {proof.siblings.map((_,i)=><button key={i} aria-pressed={i===second} onClick={()=>pick('second',i)}>
        S{i+1} · {(proof.chains.keyIndex>>i)&1?'left':'right'}
      </button>)}
      <button onClick={()=>pick('compare')}>Compare root <Icon name="right" size={14}/></button>
    </div>
  }
  if(focus==='first'){
    const i=Math.floor(first/forsWords),h=first%forsWords
    return <div className="sn-bits">
      <span>Tree {i}</span><code>{proof.forest.trees[i].bits}</code><span>→ Leaf {proof.positions[i]}</span>
      <div className="vr-levels" onKeyDown={withinStrip} role="group" aria-label="FORS leaf and 13 parent hashes">
        {Array.from({length:forsWords},(_,j)=><button key={j} aria-pressed={j===h} tabIndex={j===h?0:-1}
          aria-label={j?'Hash FORS sibling '+j:'Hash the revealed secret'} onClick={()=>pick('first',i*forsWords+j)}>{j||'F'}</button>)}
      </div>
      <button className="sn-link-btn" onClick={()=>pick('combine')}>10 roots <Icon name="right" size={14}/></button>
    </div>
  }
  const layer=Math.floor(second/xmssWords),base=layer*xmssWords,k=second-base
  const chains=proof.layers[layer].chains
  const showing=probe!==undefined&&probe!=='tips'
  return <>
    <div className="sn-bits">
      <button className="sn-link-btn" onClick={()=>pick('second',base)}>Layer {layer}</button>
      <label>WOTS-TW <select aria-label="WOTS-TW chain" value={showing&&k<TW_CHAINS?k:''}
        onChange={e=>pick('second',base+Number(e.target.value),e.target.value===''?undefined:'piece')}>
        <option value="">35 chains</option>
        {chains.rows.map((row,i)=><option value={i} key={i}>Chain {i} · {row.start} → 15</option>)}
      </select></label> →
      <button className="sn-link-btn" aria-pressed={probe==='tips'} onClick={()=>pick('second',base,'tips')}>Leaf {chains.leaf}</button> →
      <span>Siblings</span>
      <div className="vr-levels" onKeyDown={withinStrip} role="group" aria-label="XMSS parent hashes">
        {Array.from({length:XMSS_HEIGHT},(_,i)=><button key={i} aria-pressed={showing&&k===TW_CHAINS+i}
          tabIndex={i===(showing&&k>=TW_CHAINS?k-TW_CHAINS:0)?0:-1} aria-label={'Hash XMSS sibling '+(i+1)}
          onClick={()=>pick('second',base+TW_CHAINS+i,'piece')}>{i+1}</button>)}
      </div>
    </div>
    {showing&&k<TW_CHAINS&&<Chain {...props} chains={chains} i={k}/>}
  </>
}

function RootTable({data,byte,pick}:VerifyState){
  const pairs=comparison(data.trace)
  const start=Math.max(0,pairs.findIndex(p=>!p.match))
  return <div className="vr-bytes" role="group" aria-label="Root bytes in hexadecimal" onKeyDown={withinStrip}>
    {[0,8].map(offset=><div className="vr-byte-row" key={offset}>
      <span><small>Byte</small><b>{data.sf?'sf_root':'sl_root'}</b><b>Rebuilt</b></span>
      {pairs.slice(offset,offset+8).map(({expected,rebuilt,match},j)=>{
        const i=offset+j
        return <button key={i} aria-pressed={byte===i} data-match={match} tabIndex={i===(byte??start)?0:-1}
          aria-label={'Byte '+i+', expected '+expected+', rebuilt '+rebuilt} onClick={()=>pick('compare',byte===i?undefined:i)}>
          <small>{i}</small><code>{expected}</code><code>{rebuilt}</code>
        </button>
      })}
    </div>)}
  </div>
}

function Difference({data,pick}:VerifyState){
  const {trace,sf}=data
  const msg=trace.edit==='message'
  const bytes=msg?new TextEncoder().encode(trace.message):trace.sig
  const after=bytes.at(-1)!
  const binary=(n:number)=>n.toString(2).padStart(8,'0')
  return <div className="vr-flipped">
    <span>{msg?'Message':sf?'Sibling '+(255-trace.sig[0]):'Layer 4 · Sibling 9'} · byte {bytes.length-1}</span>
    <code>{binary(after^1)} → {binary(after).slice(0,7)}<b>{after&1}</b></code>
    <button className="sn-link-btn" onClick={()=>msg?pick('message'):pick('second',trace.proof.kind==='stateful'?trace.proof.siblings.length-1:5*xmssWords-1,'piece')}>
      {msg?'Changed message':'Last hash'} <Icon name="right" size={14}/>
    </button>
  </div>
}

export function VerificationReadout(props:Props){
  const {data,focus,first,second,probe,pick,preview,pause,step,labels,playing,jump,visit,select,restore}=props
  const {sf,stopped,trace}=data
  const formula=verifyFormula(props)
  const field=readID(focus)
  const n=Math.floor(second/xmssWords)
  const next=labels[step+1]
  const compare=focus==='compare'
  const isProof=!stopped&&['first','combine','second'].includes(focus)
  const edited=trace.edit!=='none'
  const last=trace.proof.kind==='stateful'?trace.proof.siblings.length-1:5*xmssWords-1
  return <FlowReadout title="Verification" binding={props.binding} {...{formula,preview,playing,pause}}
    selection={[trace.path,trace.digest,trace.address,trace.edit,focus,first,second,probe,props.byte].join('/')}
    bytes={field?false:compare&&!stopped?<RootTable {...props}/>:undefined}
    navigation={<>
      <button aria-label="Previous verification step" title={labels[step-1]} disabled={!step} onClick={()=>jump(step-1)}>
        <Icon name="left" size={16}/><span>Back</span>
      </button>
      {next?<button aria-label={'Next step, '+next} onClick={()=>jump(step+1)}>{next}<Icon name="right" size={15}/></button>:
        <button onClick={()=>jump(0)}>Start again<Icon name="replay" size={14}/></button>}
    </>}
    actions={part=>{
      if(!part.node)return
      const previous=focus==='second'&&part.name==='root['+(n-1)+']'
      if(part.node===focus&&!previous)return
      const ordinal=previous?(n-1)*xmssWords:focus==='rebuilt'?last:
        focus==='positions'&&(part.node==='read-wots'||part.node==='second')?0:undefined
      return <button className="sn-link-btn" onClick={()=>pick(part.node!,ordinal,focus==='rebuilt'?'piece':undefined)}>
        {part.node.startsWith('read-')?'Inspect field':previous?'Layer '+(n-1):focus==='rebuilt'?'Last hash':'Inspect '+part.name}
        <Icon name="right" size={14}/>
      </button>
    }}
    tools={<>
      {!props.detailed&&isProof&&<button className="sn-link-btn" onClick={()=>visit(signBlock(sf,focus==='second'),
        focus==='second'?(sf||probe!==undefined&&probe!=='tips'?second:undefined):focus==='first'?first:undefined)}>
        {focus==='second'?sf?'Full FXMSS tree':'Full hypertree':sf?'All 32 chains':focus==='first'?'Open this tree':'All ten trees'}
        <Icon name="inspect" size={14}/>
      </button>}
      {compare&&!stopped&&<button className="sn-link-btn" onClick={()=>visit(signBlock(sf,true),last)}>Full path <Icon name="inspect" size={14}/></button>}
      {stopped&&focus==='positions'&&<button className="sn-link-btn" onClick={restore}>Restore message <Icon name="replay" size={14}/></button>}
      {!props.detailed&&(messageStep(focus)||focus==='positions')&&<button className="sn-link-btn sn-diagram-link" onClick={()=>props.expand()}>
        {focus==='positions'?'Root reconstruction':'Message diagram'} <Icon name="expand" size={15}/>
      </button>}
    </>}>
    {field&&<Received {...props}/>}
    {sf&&['signature','read-height','read-index'].includes(focus)&&<div className="vr-samples">
      <span>Example leaf</span>
      <div className="sn-leaves" role="group" aria-label="Stateful signature for leaf" onKeyDown={withinStrip}>
        {Array.from({length:LEAVES},(_,i)=><button key={i} aria-label={'Use signature for leaf '+i} onClick={()=>select(i)}
          tabIndex={trace.proof.kind==='stateful'&&trace.proof.slot===i?0:-1} aria-pressed={trace.proof.kind==='stateful'&&trace.proof.slot===i}>{i}</button>)}
      </div>
    </div>}
    {focus==='positions'&&<Positions {...props}/>}
    {isProof&&<ProofGuide {...props}/>}
    {edited&&(compare||focus==='signature'||focus==='message'&&trace.edit==='message')&&<Difference {...props}/>}
  </FlowReadout>
}
