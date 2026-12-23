import { messageLabHref, messageStep, type Binding } from './flowDetail.ts'
import { Icon } from './Icons.tsx'
import { FlowReadout, Hex, withinStrip } from './FlowParts.tsx'
import type { SignState } from './SigningDiagram.tsx'
import { byteSize, type SigningView } from './signing.ts'
import { signFormula } from './signingEquations.ts'
import { signSteps, fromField, packetID, packetSlice, signBlock, signingTrial, forsWords, xmssWords, type SignFocus } from './signingFlow.ts'
import { splitDigest } from './digest.ts'
import { decodeHex } from './merkle.ts'
import { TW_CHAINS } from './xmss.ts'

type Props=SignState & {
  detailed:boolean, binding?:Binding, expand:()=>void,
  labels:string[],step:number,jump:(step:number)=>void,playing:boolean,pause:()=>void,
  visit:(view:SigningView,n?:number)=>void
}
// Offer a direct route into long fields instead of filling the page with hex.
function SignatureBytes({sample,pick}:SignState){
  return <div className="sn-bytes" role="group" aria-label="Signature bytes">
    {sample.fields.map(({id,value,label,start,end})=><button key={id} onClick={()=>pick(`send-${id}`)}>
      <span>{label}</span><small>{byteSize(end-start)}</small>
      <code>{value.length<=32?value:value.slice(0,32)+'…'}</code>
      <Icon name="right" size={14}/>
    </button>)}
  </div>
}

// Keep the chart, exact slice and selected item on the same ordinal.
function PacketControl({sample,focus,first,second,pick}:Props){
  const sf=sample.path==='stateful'
  const id=packetID(focus)
  const part=id?fromField(id):focus
  const tail=part==='second'
  const block=tail||part==='first'
  const fieldID=id??(sf?tail?'auth':'wots':tail?'hypertree':'fors')
  const field=sample.fields.find(f=>f.id===fieldID)!
  const index=!block?0:tail?second:first
  const slice=packetSlice(field,index)
  const target=slice.target
  const label=target?.label??field.label
  const from=part==='first'&&sf&&!index?'positions':part
  const location=slice.end-slice.start===1?'Byte '+slice.start:'Bytes '+slice.start+'–'+(slice.end-1)
  // On the wire, scan the whole field. Inside a tree, keep its index fixed.
  const group=id?slice.count:tail?xmssWords:forsWords
  const minimum=Math.floor(index/group)*group,maximum=minimum+group-1
  const change=(i:number)=>pick(focus,i,id?undefined:'piece')
  return <div className="sn-packet-control">
    {block&&<div className="sn-scrub">
      <button title="Previous value" aria-label="Previous value" disabled={index<=minimum} onClick={()=>change(index-1)}><Icon name="left" size={15}/></button>
      <input type="range" min={minimum} max={maximum} value={index} aria-label={'Inspect '+field.label+(id?' values':tail?' layer values':' tree values')}
        aria-valuetext={label} onChange={e=>change(e.currentTarget.valueAsNumber)}/>
      <button title="Next value" aria-label="Next value" disabled={index===maximum} onClick={()=>change(index+1)}><Icon name="right" size={15}/></button>
    </div>}
    <span>{label}</span><span>{location}</span>
    {id&&<Hex value={slice.bytes}/>}
    {id?<button className="sn-link-btn" onClick={()=>pick(from,index,!sf&&block?'piece':undefined)}>
      <Icon name="left" size={13}/> {from==='R'?'Calculate R':from==='counter'?'Path selection':'Trace '+label.toLowerCase()}
    </button>:<button className="sn-link-btn" onClick={()=>pick(focus,minimum)}>
      <Icon name="left" size={13}/> {tail?'Layer overview':'Tree overview'}
    </button>}
  </div>
}

function PositionStrip({sample,pick,probe,first,detailed}:Props){
  if(sample.path==='stateful'){
    const {counter,positions,sum,accepted}=signingTrial(sample,probe)
    const restart=sample.chains.counter>0&&<button type="button" className="sn-link-btn sn-restart" aria-label="Try counter 0"
      title="Try counter 0" disabled={!counter} onClick={()=>pick('positions',undefined,0)}>
      <Icon name="replay" size={14}/>{detailed?'Try counter 0':'Try 0'}
    </button>
    return <div className="sn-strip">
      {detailed?restart:<div className="sn-trials">
        <button aria-label="Previous search counter" disabled={!counter} onClick={()=>pick('positions',undefined,counter-1)}><Icon name="left" size={14}/></button>
        <span>Counter <b>{counter}</b></span>
        <button aria-label="Next search counter" disabled={accepted} onClick={()=>pick('positions',undefined,counter+1)}><Icon name="right" size={14}/></button>
        {restart}
      </div>}
      <div className="sn-digits" onKeyDown={withinStrip} role="group" aria-label="32 positions in chain order">
        {positions.map((start,index)=><button key={index} disabled={!accepted} tabIndex={index===first-1?0:-1} aria-label={'Chain '+index+', position '+start}
          title={'Chain '+index+' · position '+start} onClick={()=>pick('first',index+1)}>{start}</button>)}
      </div>
      <span>Sum <b>{sum}</b></span>
    </div>
  }
  const d=splitDigest(decodeHex(sample.inputs.digest))
  return <div className="sn-strip">
    <span>Leaf indices</span>
    <div className="sn-indices" onKeyDown={withinStrip} role="group" aria-label="Leaves selected by the digest">
      {d.leaves.map(({value,start,end},i)=><button key={i} tabIndex={i===Math.floor(first/forsWords)?0:-1} aria-label={'Tree '+i+', bits '+start+' to '+(end-1)+', leaf '+value}
        title={'Tree '+i+' · bits '+start+'–'+(end-1)} onClick={()=>pick('first',i*forsWords)}>{value}</button>)}
    </div>
    <button className="sn-link-btn" onClick={()=>pick('second',0)}>Tree {d.tree.value} · leaf {d.leaf.value}<Icon name="right" size={14}/></button>
  </div>
}

function UnitGuide(props:Props) {
  const {sample,focus,first,second,pick,probe}=props
  if(focus==='positions')return <PositionStrip {...props}/>
  if(focus!=='first'&&focus!=='second')return null
  if(sample.path==='stateful'){
    if(focus==='second')return <div className="sn-siblings" role="group" aria-label="Siblings in signature order">
      <span>Leaf {sample.slot}</span>
      {sample.proof.siblings.map((f,i)=><button key={i} aria-pressed={i===second} onClick={()=>pick('second',i)}>
        S{i+1} · {f.index%2?'right':'left'}
      </button>)}
      <span>Root</span>
    </div>
    const row=sample.chains.rows[Math.max(first-1,0)]
    return <div className="sn-chain" onKeyDown={withinStrip} aria-label={'PRF start to position '+row.start} role="group">
      <span>PRF</span>
      {Array.from({length:16},(_,i)=><button key={i} data-hit={i===row.start} data-past={i<row.start}
        disabled={i>row.start} tabIndex={i===(typeof probe==='number'&&probe<=row.start?probe:0)?0:-1}
        aria-pressed={i===probe} onClick={()=>pick('first',first,probe===i?undefined:i)}
        aria-label={i>row.start?'Unused position '+i:i?'Hash to position '+i:'Derive position 0 with PRF'}
        title={i>row.start?'Beyond the signing position':i?'F · '+(i-1)+' → '+i:'PRF · derive the start'}>{i}</button>)}
      <span>16 B</span>
    </div>
  }
  if(focus==='first'){
    const i=Math.floor(first/forsWords)
    const leaf=splitDigest(decodeHex(sample.inputs.digest)).leaves[i]
    return <div className="sn-bits">
      <span>Tree {i}</span><small>Bits {leaf.start}–{leaf.end-1}</small>
      <code>{leaf.bits}</code><span>→ Leaf {leaf.value}</span> →
      <button className="sn-link-btn" aria-pressed={probe==='piece'&&first%forsWords===0}
        onClick={()=>pick('first',i*forsWords,'piece')}>Secret</button> +
      <button className="sn-link-btn" aria-pressed={probe==='piece'&&first%forsWords!==0}
        onClick={()=>pick('first',i*forsWords+1,'piece')}>13 siblings</button>
    </div>
  }
  const n=Math.floor(second/xmssWords),j=second%xmssWords
  const key=sample.data.original.proof.layers[n].key
  return <div className="sn-bits">
    <span>{n?'Root '+(n-1):'FORS key'}</span> → <span>Leaf {key}</span> →
    <button className="sn-link-btn" aria-pressed={probe==='piece'&&j<TW_CHAINS} onClick={()=>pick('second',n*xmssWords,'piece')}>35 WOTS-TW values</button>
    + <button className="sn-link-btn" aria-pressed={probe==='piece'&&j>=TW_CHAINS} onClick={()=>pick('second',n*xmssWords+TW_CHAINS,'piece')}>9 siblings</button>
  </div>
}

export function SigningReadout(props:Props) {
  const {sample,focus,step,labels,pick,pause,jump,visit,playing,preview}=props
  const sf=sample.path==='stateful'
  const formula=signFormula(props)
  const next=labels[step+1]
  const verification='#verification'+(sf?sample.slot?'/'+sample.slot:'':'/stateless')
  const target=packetID(focus)
  const full=focus==='first'||focus==='second'
  const trial=sf&&focus==='positions'?signingTrial(sample,props.probe):null
  const previousLayer=Math.floor(props.second/xmssWords)-1
  function saveStep(){
    pause()
    history.replaceState({...history.state,signingStep:signSteps[step],signingDetail:props.detailed},'')
  }
  function back(){
    if(!step)return
    jump(step-1)
  }
  return <FlowReadout title="Signing" binding={props.binding} {...{formula,playing,pause,preview}}
    selection={[sample.inputs.sf_structure,focus,props.counter,props.first,props.second,props.probe].join('/')}
    bytes={target?false:focus==='signature'?<SignatureBytes {...props}/>:undefined}
    navigation={<>
        <button type="button" aria-label="Previous signing step" title={step?labels[step-1]:undefined} disabled={step===0} onClick={back}><Icon name="left" size={16}/><span>Back</span></button>
        {trial&&!trial.accepted&&sf?<button type="button" onClick={()=>pick('positions')}>
          Match {sample.chains.counter} <Icon name="right" size={15}/>
        </button>:next?<button type="button" onClick={()=>jump(step+1)} aria-label={'Next step, '+next}>{next} <Icon name="right" size={15}/></button>:
          <a href={verification} onClick={saveStep}>Verification <Icon name="right" size={15}/></a>}
    </>}
    actions={part=><>
        {sf&&focus==='first'&&part.name==='sk'?<button className="sn-link-btn" onClick={()=>pick('first',props.first,0)}>
          Derive position 0 <Icon name="right" size={14}/>
        </button>:part.node&&part.node!==focus&&<button className="sn-link-btn" onClick={()=>pick(part.node!,focus==='positions'&&part.node==='second'?0:undefined)}>
          {part.node.startsWith('send-')?'Inspect field':'Inspect '+part.name} <Icon name="right" size={14}/>
        </button>}
        {!sf&&focus==='second'&&previousLayer>=0&&part.name==='root['+previousLayer+']'&&
          <button className="sn-link-btn" onClick={()=>pick('second',previousLayer*xmssWords)}>
            <Icon name="left" size={14}/> Layer {previousLayer}
          </button>}
    </>}
    tools={<>
      {props.detailed&&messageStep(focus)&&<a className="sn-link-btn" onClick={saveStep} href={messageLabHref(sample,focus)}>
        Edit in message lab <Icon name="inspect" size={14}/>
      </a>}
      {!props.detailed&&(messageStep(focus)||focus==='positions'&&sf)&&<button className="sn-link-btn sn-diagram-link" onClick={()=>props.expand()}>
        {focus==='positions'?'Explore grinding':'Message diagram'} <Icon name="expand" size={15}/>
      </button>}
      {focus==='positions'&&!sf&&<a className="sn-link-btn" onClick={saveStep} href="#adrs/digest">Inspect bits <Icon name="inspect" size={14}/></a>}
      {!props.detailed&&full&&<button className="sn-link-btn" onClick={()=>visit(signBlock(sf,focus==='second'),focus==='second'?props.second:props.first)}>
        {sf?focus==='first'?'All 32 chains':'Full FXMSS tree':focus==='first'?'Open this tree':'Open this layer'} <Icon name="inspect" size={14}/>
      </button>}
    </>}>
    <UnitGuide {...props}/>
    {(target||(!sf&&full&&props.probe==='piece'))&&<PacketControl {...props}/>}
  </FlowReadout>
}
