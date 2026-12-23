import { decodeHref, decodeSelection } from './decoder.ts'
import { verificationHref } from './VerificationNavigation.ts'
import { siblingCount } from './fxmss.ts'
import { useRef, type RefObject } from 'react'
import { Name, useBipNames } from './BipNames.tsx'
import type { OpenDiagram } from './flowDetail.ts'
import { FlowHeading, MobileDiagramButton, HashPrint, previewNode, withinStrip } from './FlowParts.tsx'
import { Icon } from './Icons.tsx'
import { SigningFigure } from './SigningFigure.tsx'
import { byteSize } from './signing.ts'
import { paths, usePorts } from './SigningWires.tsx'
import { forsWords, xmssWords } from './signingFlow.ts'
import { comparison } from './verification.ts'
import { verificationTrace, verifyStage, type VerifyFocus, type VerifyState } from './verificationFlow.ts'
import type { Edit } from './walkthrough.ts'

type Props=VerifyState & {
  selectStage:(id:VerifyFocus)=>void, openDiagram:OpenDiagram, mark:VerifyFocus,clear:()=>void,change:(edit:Edit)=>void
}
const stages=[
  ['Inputs','Inputs','inputs'],['Hash the message','Message','bound'],
  ['Rebuild the root','Rebuild','positions'],['Compare','Check','compare']
] as const

// The two roots line up by byte. Each column has eight bits, with the
// most significant bit first, just as in the two message hashes.
function RootBytes({data,byte,pick}:VerifyState){
  const pairs=comparison(data.trace)
  const start=Math.max(0,pairs.findIndex(p=>!p.match))
  return <div className="vr-pairs" role="group" aria-label="Compare all 16 bytes, one column per byte" onKeyDown={withinStrip}>
    {pairs.map(({expected,rebuilt,match},i)=><button type="button" key={i} tabIndex={i===(byte??start)?0:-1}
      aria-label={'Root byte '+i+', expected '+expected+', rebuilt '+rebuilt+(match?', match':', different')}
      title={'Byte '+i+' · '+expected+(match?' = ':' ≠ ')+rebuilt}
      data-match={match} aria-pressed={i===byte} aria-controls="sn-calculation"
      onClick={()=>pick('compare',i===byte?undefined:i)}>
      <HashPrint value={expected}/><i aria-hidden="true"/><HashPrint value={rebuilt}/>
    </button>)}
  </div>
}

export function VerificationDiagram(props:Props){
  const {data,focus,mark,first,second,pick,tracing,clear,change,preview}=props
  const {trace,sf,stopped,key,fields,inputs:v}=data
  const {proof,valid,edit}=trace
  const {bip}=useBipNames()
  const root=useRef<HTMLDivElement>(null)
  const stage=verifyStage(focus)
  const lit=verificationTrace(data,mark,first,second)
  const previewing=tracing?undefined:preview
  function attrs(id:VerifyFocus){
    return {
      'data-sign-port':id,'data-lit':lit(id),'data-mark':mark===id,
      'aria-pressed':focus===id,'aria-controls':'sn-calculation',
      onClick:()=>pick(id),...previewNode(previewing,id)
    }
  }
  function hash(id:'R'|'inner'|'digest'){
    const label=id==='R'?'Read R':id==='inner'?'First hash':'Digest'
    return <button className="sn-hash" {...attrs(id)} aria-label={label+', '+v[id].length/2+' bytes'}>
      <span><b>{label}</b><code>{id==='digest'?'32 B':id==='R'?'16 B':id}</code></span>
      <span title="Each column shows one byte, highest bit first."><small>{id==='R'?'Bytes 1–16':'SHA-256'}</small><HashPrint value={v[id]}/></span>
    </button>
  }
  function graphic(last:boolean){
    const id=last?'second':'first'
    const title=sf?last?'FXMSS':'WOTS+C':last?'Hypertree':'FORS'
    const label=sf?last?siblingCount(255-trace.sig[0]):'32 chains':last?'5 layers':'10 trees'
    const selected=sf?last?'Sibling '+(second+1):'Chain '+(first-1):
      last?'Layer '+Math.floor(second/xmssWords):'Tree '+Math.floor(first/forsWords)
    const field=sf?last?'read-auth':'read-wots':last?'read-hypertree':'read-fors'
    const active=tracing&&(focus===id||focus===field&&(!sf||last||first!==0))
    return <div className="sn-plot" data-sign-port={id} data-mark={mark===id} data-lit={lit(id)}
      {...previewNode(previewing,id)}>
      <button className="sn-label" aria-pressed={focus===id} aria-controls="sn-calculation"
        aria-label={'Inspect '+title+' verification'} onClick={()=>pick(id)}>
        <b>{title}</b><small>{active?selected:label}</small>
      </button>
      <SigningFigure sample={trace} second={last} active={active} index={last?second:first}
        pick={i=>pick(id,i)} compress={()=>pick('combine')}/>
    </div>
  }
  return <div className="sn-diagram vr-diagram" ref={root} data-tracing={tracing} data-stage={stage}
    role="group" aria-label="How SHRINCS verifies a signature"
    onClick={e=>{if(!(e.target as Element).closest('a,button,select,input'))clear()}}>
    <VerificationWires key={trace.path+stopped} {...{sf,root,stopped,tracing,lit,mark}}/>
    {stages.map(([title,short,id],i)=><FlowHeading key={id} index={i} active={stage===i}
      title={stopped&&i===3?'Result':title} short={stopped&&i===3?'Result':short} select={()=>props.selectStage(id)}
      verify open={props.openDiagram}/>)}
    <section id="sn-stage-0" className="sn-inputs" aria-label="Verification inputs" data-open={stage===0}>
      <div className="sn-stack">
        <button {...attrs('message')} data-changed={edit==='message'} aria-label={'Message, '+trace.message}>
          <Name label="Message" symbol="message" bip={bip}/><span>“{trace.message}”</span>
        </button>
        <button {...attrs('ctx')} aria-label="Context, ctx, empty">
          <Name label="Context" symbol="ctx" bip={bip}/><span>Empty</span>
        </button>
      </div>
      <div className="vr-public">
        <button className="sn-label" {...attrs('key')} aria-label="Public key, shrincs_pubkey, 48 bytes">
          <b>Public key</b><small>48 B</small>
        </button>
        <div className="sn-stack">
          {key.map(({name,label},i)=><button key={name} {...attrs(name)} aria-label={label+', '+name+', bytes '+i*16+' to '+(i*16+15)}>
            <Name {...{label,bip}} symbol={name}/><small>{i===0?'Seed':i===(sf?2:1)?'Compare':'Bind'}</small>
          </button>)}
        </div>
      </div>
      <div className="vr-received">
        <div className="sn-packet-heading">
          <button className="sn-label" {...attrs('signature')} aria-label={'Signature, '+trace.sig.length+' bytes'}>
            <b>Signature</b><small>{byteSize(trace.sig.length)}</small>
          </button>
          <a href={decodeHref(verificationHref({path:trace.path,slot:proof.kind==='stateful'?proof.slot:0,edit}),
              decodeSelection(fields,focus,first,second))}
            aria-label="Decode signature">Decode <Icon name="inspect" size={13}/></a>
        </div>
        <div className="sn-stack">
          {fields.map(({id,start,end,label,variable})=><button key={id} {...attrs(`read-${id}`)}
            aria-label={label+', '+variable+', bytes '+start+' to '+(end-1)}
            data-changed={edit==='signature'&&end===trace.sig.length}>
            <Name label={id==='R'?'R':label} symbol={variable} bip={bip}/>
            <small>{id==='height'||id==='tag'?'0x'+trace.sig[0].toString(16):id==='index'?'Index '+trace.sig[17]:byteSize(end-start)}</small>
          </button>)}
        </div>
      </div>
    </section>
    <section id="sn-stage-1" className="sn-hashes" aria-label="Recompute the message digest" data-open={stage===1}>
      <button className="sn-hash" {...attrs('bound')} aria-label={'Bind message, '+(sf?'bound_message':'contextualized_msg')}>
        <span><b>Bind message</b><code>M</code></span>
        <span className="sn-bound"><i>00 00</i><i>{bip?sf?'sl_root':'sf_root':sf?'Stateless root':'Stateful root'}</i><i>msg</i></span>
      </button>
      {hash('R')}{hash('inner')}{hash('digest')}
    </section>
    <section id="sn-stage-2" className="sn-sign vr-build" aria-label="Root reconstruction" data-open={stage===2}>
      <button className="sn-map" {...attrs('positions')} data-changed={stopped}>
        {proof.kind==='stateful'?<><b>Check sum</b><code>Σ = {proof.sum}</code></>:
          <><b>Split digest</b><small>10 leaves</small></>}
      </button>
      {stopped&&proof.kind==='stateful'?<div className="vr-halt">
        <button onClick={()=>pick('positions')} aria-label="Inspect failed position sum">
          <span>32 positions</span>
          <span className="vr-sum-digits">{proof.positions.map((n,i)=><code key={i}>{n}</code>)}</span>
          <strong>{proof.sum} ≠ 240</strong>
        </button>
        <span>WOTS+C <small>No leaf</small></span><span>FXMSS <small>No root</small></span>
      </div>:<>
        {graphic(false)}
        <button className="vr-combine" {...attrs('combine')}>
          <span>{sf?'32 tips':'10 roots'}</span><span>→</span><b>{bip?sf?'T_sf':'T_k':'Hash'}</b><span>→</span>
          <span>{proof.kind==='stateful'?'Leaf '+proof.slot:'FORS key'}</span>
        </button>
        {graphic(true)}
      </>}
    </section>
    <section id="sn-stage-3" className="vr-check" aria-label="Verification result" data-open={stage===3}>
      {stopped&&proof.kind==='stateful'?<button className="vr-no-root" onClick={()=>pick('positions')} aria-controls="sn-calculation">
        <span>WOTS+C sum</span>
        <strong>{proof.sum} ≠ 240</strong>
        <span>Root comparison skipped</span>
      </button>:<div className="vr-compare">
        <button className="sn-label" {...attrs('expected')} aria-label="Expected root from the public key">
          <b>Public key</b><small>{sf?'sf_root':'sl_root'}</small>
        </button>
        <RootBytes {...props}/>
        <button className="sn-label" {...attrs('rebuilt')} aria-label="Reconstructed root">
          <b>Rebuilt root</b><small>{sf?'FXMSS':'Layer 4'}</small>
        </button>
      </div>}
      <button className="vr-verdict" {...attrs('compare')} data-valid={valid}
        aria-label={(valid?'Valid':'Invalid')+' signature. '+(stopped?'Inspect position sum':'Compare all 16 root bytes')}>
        <strong><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
          <circle cx="10" cy="10" r="8.5"/><path d={valid?'M6 10l3 3 5-6':'M7 7l6 6m0-6-6 6'}/>
        </svg>{valid?'Valid':'Invalid'} signature</strong>
        <small>{stopped?'No root computed':comparison(trace).filter(p=>p.match).length+' of 16 bytes match'}</small>
      </button>
      <div role="group" aria-label="Flip one bit" className="vr-alter">
        <span>Flip one bit</span>
        {(['message','signature'] as const).map(id=><button key={id} aria-pressed={edit===id}
          aria-label={edit===id?'Restore original '+id:'Flip one '+id+' bit'} onClick={()=>change(edit===id?'none':id)}>
          {edit===id?<><Icon name="replay" size={13}/>Restore</>:id==='message'?'Message':'Signature'}
        </button>)}
      </div>
    </section>
    <MobileDiagramButton stage={stage} open={props.openDiagram} verify/>
  </div>
}

function VerificationWires({root,sf,stopped,tracing,lit,mark}:{
  root:RefObject<HTMLDivElement|null>,sf:boolean,stopped:boolean,tracing:boolean,
  lit:(id:VerifyFocus)=>boolean,mark:VerifyFocus
}){
  const ports=usePorts(root,sf)
  if(!ports)return null
  const {wire,across,down}=paths(ports,mark,lit,tracing)
  const other=sf?'sl_root':'sf_root',own=sf?'sf_root':'sl_root'
  const first=sf?'read-wots':'read-fors',second=sf?'read-auth':'read-hypertree'
  // Longer paths run in the whitespace above or below the calculations
  // and appear only while their source or destination is being inspected.
  function bypass(from:VerifyFocus,to:VerifyFocus,above=false){
    const a=ports![from].right,b=ports![to].left
    const lane=above?ports!.bound.top.y-9:ports!.digest.bottom.y+10
    const x=a.x+(ports!.bound.left.x-a.x)*.42,y=b.y
    const z=b.x-(b.x-(above?ports!.positions.right.x:ports!.digest.right.x))*.44
    const end={x:b.x-4,y}
    const path='M'+a.x+' '+a.y+' C'+x+' '+a.y+' '+x+' '+lane+' '+(x+14)+' '+lane+' H'+(z-14)+
      ' C'+z+' '+lane+' '+z+' '+y+' '+end.x+' '+y
    return wire(from+to,path,end,true,false,true)
  }
  function around(from:'R'|'bound',to:'inner'|'digest'){
    const a=ports![from].right,b=ports![to].right
    const end={x:b.x+4,y:b.y}
    const d='M'+a.x+' '+a.y+' q14 0 14 13 V'+(b.y-11)+' q0 11 -10 11'
    return <g key={from} data-on="true"><path className="sn-link" d={d}/><path d={'M'+end.x+' '+end.y+'m4 -3 -4 3 4 3'}/></g>
  }
  const show=(id:VerifyFocus)=>tracing&&lit(id)
  return <svg className="sn-wires" width="100%" height="100%" aria-hidden="true">
    {across(mark==='ctx'?'ctx':'message','bound',show(other)?-10:0)}
    {show(other)&&across(other,'bound',10)}
    {across('read-R','R')}
    {down('R','inner')}{down('inner','digest')}
    {across('digest','positions')}
    {show('inner')&&show('bound')&&around('bound','inner')}
    {show('digest')&&show('R')&&around('R','digest')}
    {show('pk_seed')&&(mark==='inner'||mark==='digest')&&across('pk_seed',mark)}
    {stopped?across('positions','compare'):<>
      {down('positions','first')}
      {across('second','rebuilt')}
      {show(own)&&show('expected')&&bypass(own,'expected',true)}
      {show(first)&&show('first')&&bypass(first,'first')}
      {show(second)&&show('second')&&bypass(second,'second')}
    </>}
  </svg>
}
