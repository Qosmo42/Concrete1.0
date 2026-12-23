import { decodeHref, decodeSelection } from './decoder.ts'
import { stateHref } from './signingState.ts'
import { siblingCount } from './fxmss.ts'
import { useRef } from 'react'
import { Name, useBipNames } from './BipNames.tsx'
import { Icon } from './Icons.tsx'
import { sampleMessage } from './demoSignatures.ts'
import { LEAVES } from './merkle.ts'
import { type KeyLayout } from './generationPlan.ts'
import { byteSize, signingHref, type SigningSample, type StateCounter } from './signing.ts'
import { columnFor, forsWords, signingTrace, xmssWords, type SignFocus, type SignProbe } from './signingFlow.ts'
import type { OpenDiagram } from './flowDetail.ts'
import { FlowHeading, MobileDiagramButton, previewNode, HashPrint } from './FlowParts.tsx'
import { SigningWires } from './SigningWires.tsx'
import { SigningFigure } from './SigningFigure.tsx'

export type SignState={
  sample:SigningSample, counter:StateCounter, secret:KeyLayout['secret'],
  focus:SignFocus, first:number, second:number, tracing:boolean,
  probe?:SignProbe, pick:(focus:SignFocus, index?:number, detail?:SignProbe)=>void,
  preview:(focus?:SignFocus)=>void,
}
type Props=SignState & {
  selectStage:(id:SignFocus)=>void, openDiagram:OpenDiagram, mark:SignFocus, select:(counter:StateCounter)=>void, clear:()=>void
}

const stages=[
  ['Inputs','Inputs','inputs'],['Hash the message','Message','bound'],
  ['Sign the digest','Sign','positions'],['Assemble','Assemble','signature']
] as const

export function SigningDiagram(props:Props) {
  const {sample,counter,secret,focus,first,second,tracing,mark,preview,pick,select,clear}=props
  const root=useRef<HTMLDivElement>(null)
  const {bip}=useBipNames()
  const sf=sample.path==='stateful'
  const v=sample.inputs
  const stage=columnFor(focus)
  const lit=signingTrace(sample,mark,first)
  function attrs(id:SignFocus){
    return {
      'data-sign-port':id, 'data-lit':lit(id),'data-mark':mark===id,
      'aria-pressed':focus===id, 'aria-controls':'sn-calculation',
      onClick:()=>pick(id), ...previewNode(tracing?undefined:preview,id)
    }
  }
  function graphic(last:boolean) {
    const id=last?'second':'first'
    const title=sf?last?'FXMSS':'WOTS+C':last?'Hypertree':'FORS'
    const unit=last?second:first
    const label=sf?last?siblingCount(sample.proof.siblings.length):'32 chains':last?'5 layers':'10 trees'
    const active=focus===id || (focus==='send-'+(sf?last?'auth':'wots':last?'hypertree':'fors')&&
      !(sf&&!last&&first===0))
    const selected=sf?last?'Sibling '+(second+1):'Chain '+(first-1):
      last?'Layer '+Math.floor(second/xmssWords):'Tree '+Math.floor(first/forsWords)
    return <div className="sn-plot" data-sign-port={id} data-lit={lit(id)} data-mark={mark===id}
      {...previewNode(tracing?undefined:preview,id)}>
      <button className="sn-label" aria-controls="sn-calculation" aria-pressed={focus===id}
        aria-label={'Inspect '+title+' signing'} onClick={()=>pick(id)}>
        <b>{title}</b><small>{active&&tracing?selected:label}</small>
      </button>
      <SigningFigure sample={sample} second={last} index={unit} active={active&&tracing} pick={i=>pick(id,i)}/>
    </div>
  }
  function hash(id:'R'|'inner'|'digest'){
    const label=id==='R'?'Randomizer':id==='inner'?'First hash':'Digest'
    const name=id==='digest'&&sf?'message_digest':id
    return <button className="sn-hash" {...attrs(id)} aria-label={label+', '+name+', '+v[id].length/2+' bytes'}>
      <span><b>{label}</b><code>{id==='digest'?'32 B':id}</code></span>
      <span title="Each column shows one byte of the result, highest bit first."><small>{id==='R'?'HMAC':'SHA-256'}</small><HashPrint value={v[id]}/></span>
    </button>
  }
  return <div ref={root} className="sn-diagram" role="group" aria-label="How SHRINCS signs a message"
    data-stage={stage} data-tracing={tracing} onClick={e=>{if(!(e.target as Element).closest('button,a,input,select'))clear()}}>
    <SigningWires {...{root,sf,lit,tracing}} focus={mark}/>
    {stages.map(([title,short,id],i)=><FlowHeading key={id} index={i} active={stage===i}
      title={title} short={short} select={()=>props.selectStage(id)}
      open={props.openDiagram}/>)}
    <section id="sn-stage-0" className="sn-inputs" aria-label="Signing inputs" data-open={stage===0}>
      <div className="sn-stack">
        <button {...attrs('message')} aria-label={'Message, '+sampleMessage}>
          <Name label="Message" symbol="message" bip={bip}/><span>“{sampleMessage}”</span>
        </button>
        <button {...attrs('ctx')} aria-label="Context, ctx, empty">
          <Name label="Context" symbol="ctx" bip={bip}/><span>Empty</span>
        </button>
      </div>
      <div className="sn-key">
        <button className="sn-label" {...attrs('secret')} aria-label="Secret key, shrincs_seckey, 82 bytes">
          <b>Secret key</b><small>82 B</small>
        </button>
        <div className="sn-stack sn-fields">
          {secret.parts.map(f=><button key={f.name} {...attrs(f.name)} title={f.label+' · '+f.name}
            aria-label={f.label+', '+f.name+', bytes '+f.start+' to '+(f.end-1)}>
            <Name label={f.label} symbol={f.name} bip={bip}/>
          </button>)}
        </div>
      </div>
      <div className="sn-counter" data-sign-port="counter" data-lit={lit('counter')}>
        <button {...attrs('counter')} data-sign-port={undefined} className="sn-label"
          aria-label={'State counter, state_ctr, '+(sf?counter:counter===null?'missing':'exhausted')}>
          <b><Name label="State counter" symbol="state_ctr" bip={bip}/></b>
          <small>{sf?'Leaf '+sample.slot:counter===null?'Missing':'8 spent'}</small>
        </button>
        {sf?<div className="sn-leaves" role="group" aria-label="Choose a sample counter">
          {Array.from({length:LEAVES},(_,n)=><button key={n} data-spent={n<sample.slot}
            aria-pressed={sample.slot===n} onClick={()=>select(n)}
            aria-label={'Use example counter '+n+(n<sample.slot?', previously spent':'')}>{n}</button>)}
        </div>:<div className="sn-fallback" role="group" aria-label="Reason for stateless signing">
          <button aria-pressed={counter===null} onClick={()=>select(null)}>Missing</button>
          <button aria-pressed={counter===LEAVES} onClick={()=>select(LEAVES)}>All spent</button>
        </div>}
        <div className="sn-advance">
          <a href={stateHref(counter)} onClick={()=>history.replaceState({...history.state,signingStep:'counter'},'')}>
            Manage state <Icon name="inspect" size={13}/>
          </a>
          {sf&&sample.slot===LEAVES-1&&<button onClick={()=>select(LEAVES)}>
            Exhaust tree <Icon name="right" size={13}/>
          </button>}
        </div>
      </div>
    </section>
    <section id="sn-stage-1" className="sn-hashes" aria-label="Message preparation" data-open={stage===1}>
      <button {...attrs('bound')} className="sn-hash" aria-label={'Bind message, '+(sf?'bound_message':'contextualized_msg')}>
        <span><b>Bind message</b><code>M</code></span>
        <span className="sn-bound"><i>00 00</i><i>{bip?sf?'sl_root':'sf_root':sf?'Stateless root':'Stateful root'}</i><i>msg</i></span>
      </button>
      {hash('R')}{hash('inner')}{hash('digest')}
    </section>
    <section id="sn-stage-2" className="sn-sign" aria-label={sf?'Sign with FXMSS':'Sign with SLH-DSA'} data-open={stage===2}>
      <button className="sn-map" {...attrs('positions')} aria-label={sf?'Grind the digest to 32 positions':'Split the digest into FORS leaves and a hypertree address'}>
        {sf?<><b>Grinding</b><code>Target {sample.chains.sum}</code></>:<><b>Split digest</b><small>Leaves + address</small></>}
      </button>
      {graphic(false)}{graphic(true)}
    </section>
    <section id="sn-stage-3" className="sn-output" aria-label="Signature in byte order" data-open={stage===3}>
      <div className="sn-packet-heading">
        <button className="sn-label" {...attrs('signature')} aria-label={'Inspect the '+sample.bytes.length+' byte signature'}>
          <b>Signature</b><small>{byteSize(sample.bytes.length)}</small>
        </button>
        <a href={decodeHref(signingHref(counter),decodeSelection(sample.fields,focus,first,second))}
          onClick={()=>history.replaceState({...history.state,signingStep:'signature'},'')}
          aria-label="Decode signature">Decode <Icon name="inspect" size={13}/></a>
      </div>
      <div className="sn-stack sn-packet">
        {sample.fields.map(({id,start,end,label,variable})=>{
          const size=end-start
          const caption=id==='wots'?'Counter + 32 values':id==='auth'?siblingCount(size/16):id==='fors'?'10 proofs':
            id==='hypertree'?'5 XMSS signatures':id==='R'?'Randomizer':id==='index'?'Index '+sample.bytes[17]:id==='tag'?'Stateless · ff':'Height '+sample.bytes[0]+' · '+sample.bytes[0].toString(16)
          return <button key={id} {...attrs(`send-${id}`)} aria-label={label+', '+variable+', bytes '+start+' to '+(end-1)}>
            <span><Name label={id==='R'?'R':label} symbol={variable} bip={bip}/><small>{byteSize(size)}</small></span>
            <span>{focus==='send-'+id?(size===1?'Byte '+start:'Bytes '+start+'–'+(end-1)):caption}</span>
          </button>
        })}
      </div>
      <div className="sn-scale" aria-hidden="true">
        {sample.fields.map(f=><i key={f.id} style={{flexGrow:f.end-f.start}} data-on={lit(`send-${f.id}`)}/>)}
      </div>
    </section>
    <MobileDiagramButton stage={stage} open={props.openDiagram}/>
  </div>
}
