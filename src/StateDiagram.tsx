import { Icon } from './Icons.tsx'
import type { FxTree } from './fxmss.ts'
import { keyLayout } from './generationPlan.ts'
import { LEAVES } from './merkle.ts'
import type { SigningSample } from './signing.ts'
import { interrupted, leafStatus, type CounterDemo } from './signingState.ts'

export type StateDetail='secret'|'counter'|'public'|'signature'|'stateless'|'tree'|number
type Props={
  tree:FxTree, run:CounterDemo, sample:SigningSample, detail?:StateDetail,
  inspect:(target:StateDetail)=>void
}
type Controls=Pick<Props,'detail'|'inspect'>

function control({detail,inspect}:Controls,id:StateDetail) {
  return {onClick:()=>inspect(id),'aria-expanded':detail===id,'aria-controls':detail===id?'state-detail':undefined}
}

// Both tree shapes use the real parent links. Only the drawing coordinates
// differ. The leaf number denotes signing order, not the address index.
function LeafTree(props:Props) {
  const {tree,run,sample,detail}=props
  const balanced=tree.shape==='balanced'
  const chosen=sample.path==='stateful'?sample.proof:undefined
  const path=typeof detail==='number'?tree.proofs[detail].path:chosen?.path
  const rows=tree.rows.map(row=>row.map(n=>({
    x:balanced?(n.index+.5)*400/2**n.depth:24+42*(7-n.depth+2*n.index),
    y:balanced?16+n.depth*48:14+n.depth*22,
    active:!!path?.includes(n), slot:n.slot,
  })))
  const available=run.next===null?null:LEAVES-run.next
  const unknown=available===null
  return <section className="sm-fx" data-live={!!chosen} aria-label="Stateful signing with FXMSS">
    <button className="sm-route-title" {...control(props,'tree')}>
      <strong>Stateful <span>· FXMSS</span></strong>
      <span>{unknown?'Counter unknown':available===0?'No fresh leaves':available+' of '+LEAVES+' available'}</span>
    </button>
    <div className="sm-tree" data-balanced={balanced}>
      <svg viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
        {rows.slice(1).flatMap((row,d)=>row.map((node,i)=>{
          const p=rows[d][i>>1]
          const mid=(node.y+p.y)/2
          return <path key={d+'-'+i} data-active={node.active}
            d={'M'+node.x+' '+node.y+' C'+node.x+' '+mid+' '+p.x+' '+mid+' '+p.x+' '+p.y}/>
        }))}
      </svg>
      {rows.flat().map(({x,y,slot,active},i)=>{
        const position={left:x/4+'%',top:y/2+'%'}
        if (slot===undefined) return <i key={i} className="sm-joint" data-root={i===0} data-active={active} style={position}/>
        const status=leafStatus(run,slot)
        const caption=status==='next'?'Next':status==='reserved'?'Held':
          slot===(run.next??0)-1&&run.outcome==='crashed'?'Skipped':
          slot===chosen?.slot&&run.outcome==='signed'?'Signed':''
        return <button key={i} type="button" className="sm-leaf" data-status={status}
          data-side={!balanced&&slot!==7} style={position} {...control(props,slot)}
          aria-label={'Leaf '+slot+', '+status} title={'Leaf '+slot+' · '+status}>
          <span>{unknown?'?':slot}</span>
          {caption&&<small>{caption}</small>}
        </button>
      })}
    </div>
  </section>
}

// A compact reminder of the two pieces of the fallback signature.
function Fallback(props:Props) {
  return <button type="button" className="sm-sl" {...control(props,'stateless')}
    data-live={props.sample.path==='stateless'} aria-label="Stateless path, FORS and the hypertree">
    <svg viewBox="0 0 106 40" aria-hidden="true">
      {Array.from({length:10},(_,i)=><path key={i} d={'M'+(2+i*4)+' 30v-9L20 10'}/>)}
      <path d="M20 10Q32 1 48 14L69 33" strokeDasharray="2 3"/>
      {Array.from({length:5},(_,i)=>{
        const x=78+(i%2)*7, y=3+i*7
        return <g key={i} transform={'translate('+x+' '+y+')'}>
          <path d="M-14 6 0 0 14 6M-7 6 0 0 7 6"/>
          <circle r="2"/>
        </g>
      })}
      <circle cx="20" cy="10" r="2"/>
    </svg>
    <strong>Stateless</strong><span>FORS + hypertree</span>
  </button>
}

function KeyFields({layout}:{layout:ReturnType<typeof keyLayout>['public'|'secret']}) {
  return <span className="sm-fields" aria-hidden="true">{layout.parts.map(f=>
    <i key={f.name} style={{flex:f.end-f.start}} data-field={f.name}/>)}</span>
}

function Signer(props:Props){
  const {next,outcome,missing}=props.run
  const key=keyLayout(props.tree).secret
  const changed=outcome==='saved'||outcome==='crashed'||outcome==='signed'
  return <section className="sm-signer" aria-label="Signer's key and separate state">
    <button type="button" className="sm-store" {...control(props,'counter')} aria-label={'Saved counter, state_ctr, '+(next??'unknown')}>
      <span className="sm-item-title"><strong>Saved counter</strong><Icon name="inspect" size={14}/></span>
      <span className="sm-number">
        <svg viewBox="0 0 24 26" width="23" height="26" aria-hidden="true">
          <ellipse cx="12" cy="5" rx="9" ry="3.3"/>
          <path d="M3 5v15c0 4.6 18 4.6 18 0V5M3 12c0 4.5 18 4.5 18 0"/>
        </svg>
        <span>{changed&&next!==null&&<><s>{next-1}</s><span className="sm-arrow">→</span></>}
          <b key={String(next)}>{next??'None'}</b>
        </span>
      </span>
      <small>{missing==='failed'?'Save unconfirmed':next===null?'No trusted state':next===LEAVES?'Tree exhausted':changed?'Saved before signing':<code>state_ctr</code>}</small>
    </button>
    <button type="button" className="sm-key" {...control(props,'secret')} title="shrincs_seckey">
      <span className="sm-item-title"><strong>Secret key</strong><code>{key.bytes} B</code></span>
      <KeyFields layout={key}/>
      <small>{missing==='restored'?'Key restored':'No counter inside'}</small>
    </button>
  </section>
}

function Result(props:Props) {
  const {outcome}=props.run
  const {fields,bytes,path}=props.sample
  const signed=outcome==='signed'||outcome==='stateless'
  const stopped=interrupted(props.run)
  const key=keyLayout(props.tree).public
  return <section className="sm-result" aria-label="Signature and public key">
    <button type="button" className="sm-packet" {...control(props,'signature')} data-signed={signed} data-stopped={stopped}
      aria-label={stopped?'No signature issued':(signed?'Issued ':'Expected ')+path+' signature, '+bytes.length+' bytes'}>
      <span className="sm-item-title"><strong>{signed?'Signature':stopped?'No signature':'Signature preview'}</strong>
        {signed?<span className="sm-check">✓</span>:<Icon name="inspect" size={14}/>}</span>
      <span className="sm-total">{stopped?'—':<>{bytes.length.toLocaleString('en-US')} <span>bytes</span></>}</span>
      <span className="sm-fields sm-byte-strip" aria-hidden="true">
        {!stopped&&fields.map(f=><i key={f.id} data-field={f.id} style={{flex:f.end-f.start}} />)}
      </span>
      <small>{stopped?'Interrupted before signing':path==='stateful'?'WOTS+C + path':'FORS + hypertree'}</small>
    </button>
    <button type="button" className="sm-key sm-public" {...control(props,'public')} title="shrincs_pubkey">
      <span className="sm-item-title"><strong>Public key</strong><code>{key.bytes} B</code></span>
      <KeyFields layout={key}/>
      <small>Same for both paths</small>
    </button>
  </section>
}

function Branch({left,sf,complete}:{left?:boolean,sf:boolean,complete:boolean}) {
  const center=38
  // One input and one result. Inactive branches stay visible as a reference.
  return <svg className="sm-branch" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    {[!sf,sf].map(upper=>{
      const a=left||upper?center:88, b=!left||upper?center:88
      const line='M6 '+a+' C50 '+a+' 50 '+b+' 93 '+b
      return <g key={String(upper)} data-active={sf===upper} data-complete={complete}>
        <path d={line} pathLength="1"/>
        <path d={'M86 '+(b-1.1)+'L93 '+b+' 86 '+(b+1.1)}/>
      </g>
    })}
  </svg>
}

export function StateDiagram(props:Props) {
  const sf=props.sample.path==='stateful'
  const done=props.run.outcome==='signed'||props.run.outcome==='stateless'
  return <div className="sm-diagram" data-outcome={props.run.outcome} data-path={props.sample.path} aria-label="From stored counter to signature" role="group">
    <Signer {...props}/>
    <Branch left sf={sf} complete={props.run.outcome==='saved'||done}/>
    <div className="sm-routes"><LeafTree {...props}/><Fallback {...props}/></div>
    <Branch sf={sf} complete={done}/>
    <Result {...props}/>
  </div>
}
