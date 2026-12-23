import { useDemo, useDisclosure } from './useDemo.ts'
import { type ExampleProps, type Cell, type ChecksumMove, operationAt, checksumView, bits } from './course.ts'
import { Arrow, KeyIcon, LeafChoice, PositionChoice, Print, SigningRoots } from './Illustrations.tsx'
import { Icon } from '../Icons.tsx'
import { moveAlong } from './Chains.tsx'
import { fingerprint } from '../merkle.ts'
import { FORS_HEIGHT, FORS_LEAVES } from '../fors.ts'

export function Addresses({data,cell,choose}:ExampleProps&{cell:Cell,choose:(c:Cell)=>void}){
  const {row,position}=cell
  const [details,expand]=useDisclosure('showAddress','lr-address-detail')
  const {rows}=data.tree.proofs[0].chains
  const positions=[0,1,2,3,4]
  const end=position===positions.length-1
  return <div className="lr-address">
    <div className="lr-address-map">
      <div className="lr-seed"><KeyIcon/>Secret seed</div>
      <svg className="lr-seed-fork" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[0,1].map(i=><path key={i} data-on={row===i} d={`M0 50C55 50 45 ${i*100} 100 ${i*100}`}/>)}
      </svg>
      <div className="lr-array" role="group" aria-label="First five positions of two chains" onKeyDown={moveAlong}>
        {positions.map(p=><span key={p} style={{gridColumn:p+2}} data-on={position===p}>{p||'Start'}</span>)}
        {[0,1].map(i=><b key={i} style={{gridRow:i+2}} data-on={row===i}>Chain {i}</b>)}
        {[0,1].flatMap(i=>positions.map(p=>{
          const active=row===i&&position===p
          const reached=p<=position
          return <button key={i+'-'+p} aria-pressed={active} tabIndex={active?0:-1}
            data-reached={reached} data-row={row===i} data-first={p===0}
            aria-label={'Chain '+i+', position '+p} onClick={()=>choose({row:i,position:p})}>
            <span>{reached&&<Print value={fingerprint(rows[i].hashes[p].slice(0,32))} columns={16}/>}</span>
          </button>
        }))}
      </div>
    </div>
    <div className="lr-actions">
      <button className="lr-button" onClick={()=>choose({row,position:end?0:position+1})}>
        {end?<><Icon name="replay" size={15}/>Back to the starts</>:<>{position?'Hash again':'Hash once'} <Arrow/></>}
      </button>
      <button className="lr-text" aria-expanded={details} aria-controls="lr-address-detail" onClick={expand}>
        {details?'Hide calculation':'See calculation'} <Icon name={details?'minus':'plus'} size={15}/>
      </button>
    </div>
    <div className="lr-response" role="status" aria-atomic="true">
      <strong>{position===0?'Same seed, different starts':'Each step has its own address'}</strong>
      <p>{position===0?'The hash includes a public label called an address (ADRS). Changing just the chain number in that label gives each chain its own start.':
        '“Chain '+row+', step '+(position-1)+'” tells Alice to hash the value at position '+(position-1)+' on chain '+row+'. The result goes in position '+position+'.'}</p>
    </div>
    <div id="lr-address-detail" hidden={!details}>
      {details&&<AddressCalculation data={data} cell={cell}/>}
    </div>
  </div>
}

function AddressCalculation({data,cell}:ExampleProps&{cell:Cell}){
  const {position}=cell
  const {prf,parts,digest}=operationAt(data,cell)
  const address=parts[1]
  const [field,inspect]=useDemo<number|null>('addressField',null)
  const fields=[
    {label:'Leaf',value:address[8],title:'Which key owns these chains?',
      note:'A leaf is a place for one key in a tree. Both chains belong to the first key, at leaf 0.'},
    {label:'Type',value:address[9],title:'Which operation is this?',
      note:'Type 21 marks a secret start (PRF). Type 16 marks a hash step (F).'},
    {label:'Chain',value:address[17],title:'Which row is this?',
      note:'Each chain has a number. Select the same position in the other row to see this field change.'},
    {label:'Step',value:prf?'—':address[21],title:prf?'No step yet':'Step '+address[21]+' produces position '+position,
      note:prf?'The start is position 0. Select position 1 to see the first hash step.':
        'The step number tells you where the hash starts. Here the input is at '+address[21]+' and the result goes at '+position+'.'},
  ]
  const focus=field===null?null:fields[field]
  return <>
    <div className="lr-operation-line">
      <span><b>{prf?'PRF':'F'}</b>(public seed, <b>ADRS</b>, {prf?'secret seed':'value '+(position-1)})</span>
      <Arrow/><span><Print value={fingerprint(digest.slice(0,32))} columns={16}/>Value {position}</span>
    </div>
    <div className="lr-adrs-parts" role="group" aria-label="Inspect a field in this address">
      <b>ADRS</b>
      {fields.map(({label,value},i)=><button key={label} aria-pressed={field===i} aria-controls="lr-field-note"
        onClick={()=>inspect(field===i?null:i)}>{label} <strong>{value}</strong></button>)}
    </div>
    <div className="lr-response" id="lr-field-note" role="status" aria-atomic="true">
      {focus&&<strong>{focus.title}</strong>}
      <p>{focus?focus.note:prf?'A pseudorandom function (PRF) makes the start. It hashes the padded public seed, address and secret seed with SHA-256 and keeps the first 16 bytes.':
        'F uses SHA-256 and keeps the first 16 bytes. Bob knows the public seed and address, so he can repeat the step once he has the previous value.'}</p>
    </div>
  </>
}

export function Forest({data,tree,pick}:ExampleProps&{tree:number,pick:(i:number)=>void}){
  const {forest,leaf}=data.stateless
  const [combined,combine]=useDemo('combined',false)
  const branch=forest.trees[tree]
  return <div className="lr-forest">
    <SigningRoots data={data} stateful={false}/>
    <div className="lr-traces" role="group" aria-label="Choose a tree and its digest bits" onKeyDown={moveAlong}>
      {forest.trees.map(({number,bits},i)=>
        <button key={i} aria-label={'FORS tree '+i} aria-pressed={i===tree} tabIndex={i===tree?0:-1}
          onClick={()=>{pick(i);combine(false)}}>
          <span>Tree {number}</span>
          <Print value={bits} columns={FORS_HEIGHT}/>
          <svg viewBox="0 0 62 43" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M5 33L14 20L22 33M40 33L48 20L57 33M14 20L31 5L48 20"/>
            <circle cx="31" cy="5" r="3" fill="currentColor"/>
            <path strokeWidth="2.8" stroke="var(--accent)" d={'M31 5L'+(bits[0]==='0'?'14':'48')+' 20L'+[5,22,40,57][parseInt(bits.slice(0,2),2)]+' 33'}/>
            <path strokeDasharray="1 2.5" d="M5 35v8m17-8v8m18-8v8m17-8v8"/>
          </svg>
        </button>)}
    </div>
    <p className="lr-scale">First 2 of {FORS_HEIGHT} levels shown · {FORS_LEAVES.toLocaleString('en-US')} leaves per tree</p>
    {!combined?<div className="lr-branch-detail" key={tree}>
      <LeafChoice range={data.locations.leaves[tree]}/>
      <div className="lr-slice">
        <span>Leaf secret<Print value={bits(branch.preimage)} columns={16}/></span>
        <div>Hash<Arrow/></div>
        <span>Leaf<Print value={bits(branch.path[0])} columns={16}/></span>
        <div>+ {branch.siblings.length} siblings<Arrow/></div>
        <span>Root {tree}<Print value={bits(branch.root)} columns={16}/></span>
      </div>
    </div>:<div className="lr-slice lr-fusion">
      <span>Ten roots<span className="lr-root-list">
        {forest.trees.map((t,i)=><i key={i} data-on={i===tree}><Print value={bits(t.root)} columns={16}/></i>)}
      </span></span><Arrow/>
      <span>FORS public key<Print value={fingerprint(leaf)} columns={16}/></span>
    </div>}
    <div className="lr-actions">
      <button className="lr-button" onClick={()=>combine(!combined)}>{combined?'See one proof':'Hash the ten roots'}<Arrow back={combined}/></button>
    </div>
    <div className="lr-response" role="status" aria-atomic="true">
      <strong>{combined?'Ten roots become one FORS public key':'Alice keeps her seed private'}</strong>
      <p>{combined?'Alice signs this FORS key with WOTS-TW. That’s the first step on the way to the stateless root.':
        'Each leaf has its own secret. Alice sends one per tree with 13 sibling hashes. Here Bob uses the secret for leaf '+branch.position.toLocaleString('en-US')+' to rebuild root '+tree+'.'}</p>
    </div>
  </div>
}

export function Checksum({data}:ExampleProps){
  const top=data.stateless.layers.at(-1)!
  const [forest,source]=useDemo('checksumForest',true)
  const [selected,pick]=useDemo('digit',0)
  const [move,adjust]=useDemo<ChecksumMove>('checksumMove','original')
  const [all,expand]=useDisclosure('showChecksum','lr-checksum')
  const {start,picked,sample,step,positions,sum,checksum,checks}=checksumView(forest?data.stateless.leaf:top.signed,selected,move)
  const adjusted=move!=='original'
  const carry=move==='carry'
  return <div className="lr-tw">
    <div className="lr-situations" role="group" aria-label="Value signed with WOTS-TW">
      {[data.stateless.leaf,top.signed].map((value,i)=>
        <button key={value} aria-pressed={forest===(i===0)} onClick={()=>{source(i===0);pick(0);adjust('original')}}>
          <Print value={fingerprint(value)} columns={16}/>{i===0?'FORS key':'Tree root'}
        </button>)}
    </div>
    <div className="lr-step-count" aria-label="Steps across the first 32 chains" role="group">
      <div className="lr-count-labels">
        <span><b>{sum}</b> steps taken</span>
        <span><b>{checksum}</b> steps left</span>
      </div>
      <div className="lr-step-bar" aria-hidden="true"><i style={{width:sum*100/(sum+checksum)+'%'}}/></div>
      <div className="lr-count-labels">
        <span>{carry?'32 chains × 7 steps':adjusted?(step>0?'+1 step':'−1 step'):'32 chains × 15 steps'}</span>
        <span>{move==='step'?(step>0?'−1 step':'+1 step'):'Checksum'}</span>
      </div>
    </div>
    <div className="lr-places">
      <span>3 extra chain positions</span>
      <div className="lr-sum-line">
        {checks.map((n,i)=><span key={i}>
          <b data-changed={n!==start.checks[i]}>{n}</b> × {16**(2-i)} {i<2?'+':'='}
        </span>)}
        <strong>{checksum}</strong>
      </div>
    </div>
    <div className="lr-actions">
      <button className="lr-button" onClick={()=>adjust(carry?'original':adjusted?'carry':'step')}>
        {carry?<><Icon name="replay" size={15}/>Start over</>:adjusted?'Try 256 steps left':'Move one step '+(step>0?'forward':'back')}
      </button>
      <button className="lr-text" aria-expanded={all} aria-controls="lr-checksum" onClick={expand}>
        All 35 positions <Icon name={all?'minus':'plus'} size={15}/>
      </button>
    </div>
    <div className="lr-response" role="status" aria-atomic="true">
      <strong>{carry?'Why the third digit matters':adjusted?'The checksum moves the other way':'Three digits, one checksum'}</strong>
      <p>{carry?'Stopping at 7 leaves 8 steps on each chain. That’s 32 × 8 = 256. Two base-16 digits can only reach 255, so a third digit turns on.':
        adjusted?'On chain '+picked+', the position moved from '+start.positions[picked]+' to '+positions[picked]+'. The checksum went from '+start.checksum+' to '+checksum+'.':
        'Alice sends 35 chain values. Bob counts the steps left and uses the three base‑16 digits of that total to finish the last three chains.'}</p>
    </div>
    <div id="lr-checksum" hidden={!all}>
      <div className="lr-check-row">
        <div>
          <span>32 positions from {adjusted?'an edited example':forest?'the FORS key':'a tree root'}</span>
          <div className="lr-numbers" role="group" aria-label="Choose a message digit" onKeyDown={moveAlong}>
            {positions.slice(0,32).map((n,i)=><button key={i} tabIndex={i===picked?0:-1} aria-pressed={picked===i}
              aria-label={'Digit '+i+', position '+n} onClick={()=>{pick(i);adjust('original')}}>{n}</button>)}
          </div>
        </div>
        <div><span>3 checksum digits</span>
          <div className="lr-checks">{checks.map((n,i)=><b key={i} data-changed={n!==start.checks[i]}>{n}</b>)}</div>
        </div>
      </div>
      <PositionChoice source={adjusted?'Edited':forest?'FORS key':'Tree root'} binary={bits(sample)} index={picked}/>
      <p className="lr-reveal">Choose a chain above. Four bits give its position directly. The checksum counts the steps left across all 32 chains. <span>480 − {sum} = {checksum}</span></p>
    </div>
  </div>
}
