import { type ReactNode } from 'react'
import { type ExampleProps, type Examples, type FlowStep, type Walk, bits } from './course.ts'
import { fingerprint } from '../merkle.ts'
import { keyLayout, keyTrace, type KeyFocus } from '../generationPlan.ts'
import { signingField } from './practice.ts'
import { readFields } from '../signatureFormat.ts'
import { Arrow, Check, KeyIcon, Print } from './Illustrations.tsx'
import { Icon } from '../Icons.tsx'
import { useDisclosure } from './useDemo.ts'
import './flows.css'

const bytes=(value:number)=>value.toLocaleString('en-US')+' bytes'

function Part({order,label,selected,choose,children}:{order:number,label:string,selected:boolean,choose:()=>void,children:ReactNode}){
  return <button className="lr-part" onClick={choose} aria-pressed={selected} aria-label={label}>
    <span className="lr-caption"><i>{order}</i>{label}</span>
    <span className="lr-miniature">{children}</span>
  </button>
}

function SmallTree(){
  return <svg className="lr-small-tree" aria-hidden="true" viewBox="0 0 52 33" fill="none" stroke="currentColor" strokeWidth="1.35">
    <path d="M4 29L11 17L19 29M33 29L41 17L48 29M11 17L26 4L41 17"/>
    {[4,19,33,48].map(x=><circle key={x} cx={x} cy="29" r="2.5" fill="var(--paper)"/>)}
    <circle cx="26" cy="4" r="3" fill="currentColor"/>
  </svg>
}

const keyCopy:Record<KeyFocus,[string,string]>={
  seed:['One seed, three pieces','Alice splits the seed into three equal parts. Select a piece to see where it goes.'],
  sk_seed:['Secret seed · sk_seed','Remember the chain starts? Alice makes them from this seed and a different address for each chain.'],
  sk_prf:['Signing secret · sk_prf','Alice saves this piece for signing. It helps her make a value called the randomizer for the message.'],
  pk_seed:['Public seed · pk_seed','Alice includes this seed in both trees’ hashes. She shares it so Bob can repeat the calculations.'],
  sl_root:['Stateless root · sl_root','Alice hashes pairs of keys in the top XMSS tree until one root remains. Bob uses it to check stateless signatures.'],
  sf_root:['Stateful root · sf_root','This is the FXMSS root from the eight one-time keys. Bob uses it to check stateful signatures.'],
  sf_structure:['Tree settings · sf_structure','Alice records the shape and depth of the stateful tree. She saves her counter separately.'],
  secret:['Alice keeps the secret key','It contains all three seed pieces, the two roots and the settings for the stateful tree.'],
  public:['Bob gets one public key','The public seed and both roots are enough for Bob to check signatures on either path.'],
}

export function KeyGeneration({data,selected,pick}:ExampleProps&{selected:KeyFocus,pick:(name:KeyFocus)=>void}){
  const keys=keyLayout(data.tree)
  const trace=keyTrace(keys,selected)
  const [title,meaning]=keyCopy[selected]
  const detail=selected==='secret'||selected==='public'?keys[selected]:null
  return <div className="lr-keys-flow">
    <div className="lr-key-stages">
      <div>
        <button className="lr-caption" onClick={()=>pick('seed')}><i>1</i>Split the seed</button>
        <div className="lr-key-parts">
          {keys.seed.parts.map(({name,label})=><button key={name} aria-pressed={selected===name} data-lit={trace.input(name)} onClick={()=>pick(name)}>
            <span>{label}</span>
          </button>)}
        </div>
      </div>
      <Arrow/>
      <div>
        <button className="lr-caption" onClick={()=>pick('sl_root')}><i>2</i>Build two roots</button>
        <div className="lr-key-parts">
          {keys.public.parts.slice(1).map(({name,label},i)=><button key={name} aria-pressed={selected===name} onClick={()=>pick(name)}
            data-lit={(i?trace.fx:trace.top)||!!detail}>
            <SmallTree/><span>{label}</span>
          </button>)}
        </div>
      </div>
      <Arrow/>
      <div>
        <button className="lr-caption" onClick={()=>pick('public')}><i>3</i>Assemble the keys</button>
        <div className="lr-key-parts">
          {(['secret','public'] as const).map(name=><button key={name} aria-pressed={selected===name} onClick={()=>pick(name)}
            data-lit={keys[name].parts.some(part=>trace.copy(part.name))}>
            <KeyIcon publicKey={name==='public'}/><span>{name==='secret'?'Secret key':'Public key'}</span>
          </button>)}
        </div>
      </div>
    </div>
    {detail&&<div className="lr-key-assembly">
      <span>{bytes(detail.bytes)}</span>
      {detail.parts.map(({name,label})=><button key={name} onClick={()=>pick(name)} title={name}>{label}</button>)}
    </div>}
    <div className="lr-response" role="status" aria-atomic="true"><strong>{title}</strong><p>{meaning}</p></div>
  </div>
}

type Path=keyof Examples['original']
type Trace=Examples['original'][Path]

function HashStamp({value}:{value:string}){
  return <Print value={fingerprint(value)} columns={value.length===32?16:32}/>
}

function StepProof({trace}:{trace:Trace}){
  const p=trace.proof
  if(p.kind==='stateless')return <><SmallTree/><b>FORS</b><span>Hypertree</span></>
  return <><span className="lr-ticks" aria-hidden="true">
    {p.positions.map((n,i)=><i key={i} style={{height:9+n*1.6+'px'}}/>)}
  </span><b>WOTS+C</b><span>{p.root?'FXMSS':'Sum failed'}</span></>
}

type Substep={label:string,body:string}
// The four cards tell the story. An optional closer look uses the exact
// operations, labels and selections that carry over into guided practice.
function overview(trace:Trace,verify:boolean,stage:number,exhausted=false):Substep{
  const {proof,valid,sig}=trace
  const sf=proof.kind==='stateful'
  if(stage===0){
    if(verify)return {label:'Which root should Bob use?',body:'The first byte of the signature tells Bob to follow the '+proof.kind+' path. He looks up that root in Alice’s public key.'}
    return sf?{label:'Alice reserves key 0',body:'She saves 1 before sending the signature. That way, she’ll use a different key next time.'}:
      {label:'Alice can still sign',body:(exhausted?'She has spent every leaf.':'She has lost her counter.')+' The stateless path works with the same secret key.'}
  }
  if(stage===1)return verify?
    {label:'Bob repeats the message hash',body:'He uses the text he received and values from the signature and public key. A change to the amount changes the digest.'}:
    {label:'Alice makes a fingerprint',body:'She hashes the message with information from her key. The digest helps choose '+(sf?'which positions to reveal on the 32 chains.':'one leaf in each FORS tree.')}
  if(stage===2){
    if(sf&&!proof.root)return {label:'The proof stops here',body:'The changed amount gives positions that add up to '+proof.sum+'. WOTS+C requires 240, so Bob cannot continue.'}
    return sf?{label:'One leaf and its path',body:verify?
      'Bob checks that the 32 positions total 240, then finishes the chains to rebuild a leaf. Three siblings lead to the root.':
      'Alice finds a trial number that gives a sum of 240. She includes it with the 32 chain values and three sibling hashes.'}:
      {label:'From the forest to the top',body:verify?
        'Bob rebuilds the FORS key and follows the proof up the five layers of the hypertree.':
        'Alice makes a proof for each of the ten FORS trees. She connects the FORS key to the top root through five layers.'}
  }
  return verify?
    {label:valid?'The signature matches':'Bob rejects the signature',body:!proof.root?'The new positions fail the WOTS+C sum check. Bob stops before rebuilding a leaf.':
      valid?'The root Bob rebuilt matches the '+proof.kind+' root in Alice’s public key. Try changing the amount.':
      'The proof for the changed message leads to a different root. Restore the amount to see the two match.'}:
    {label:'Alice sends the message and signature',body:'The '+proof.kind+' signature takes '+bytes(sig.length)+'. Bob can now check it with Alice’s public key.'}
}

function describe(trace:Trace,verify:boolean,exhausted=false):Substep[][]{
  const {proof,sig}=trace
  const sf=proof.kind==='stateful'
  const path=sf?'stateful':'stateless'
  const root=sf?'sf_root':'sl_root'
  const other=sf?'stateless':'stateful'
  const stopped=sf&&!proof.root
  const {fields}=readFields(sig)
  const stageOne:Substep[]=verify?[
    {label:'Read signature',body:'Bob reads the first byte, 0x'+sig[0].toString(16)+'. It selects the '+path+' path. Bob checks the size and layout before using the proof.'},
    {label:'Public key',body:'Bob needs both roots. He will include the '+other+' root in the message and compare his result with the '+path+' root, '+root+'.'},
  ]:[
    {label:'Choose a path',body:sf?'This example starts at leaf 0. Alice reserves it by saving 1 before releasing the signature. The counter stays with Alice.':
      (exhausted?'Alice spent all eight leaves.':'The counter is missing in this example.')+' Alice takes the stateless path with the same secret key. She skips the stateful tree.'},
    {label:'Secret key',body:'Alice uses sk_seed to derive secret values and sk_prf to make the randomizer. She also has a copy of everything in the public key.'},
  ]
  const hashing:Substep[]=[
    {label:'Bind message',body:'The '+other+' root goes before the text to bind the signature to both paths. Bob checks the rebuilt root against the '+path+' root. The context is empty here.'},
    {label:verify?'Read R':'Randomizer',body:verify?'Bob takes the 16-byte randomizer R from the signature. He can repeat the message hashes without knowing Alice’s signing secret.':'Alice uses her signing secret and a keyed hash called HMAC to produce a 16-byte value, R. She includes R in the signature so Bob can repeat the next two hashes.'},
    {label:'First hash',body:'SHA-256 combines R, the public seed, the '+path+' root, '+(sf?'the leaf address, ':'')+'and the bound message. This gives a 32-byte intermediate result called inner.'},
    {label:'Digest',body:'A second SHA-256 combines R, the public seed, inner and '+(sf?'the leaf address.':'four zero bytes.')+' The resulting digest '+(sf?'determines the WOTS+C positions together with a trial number.':'chooses the ten FORS leaves and the location in the hypertree.')},
  ]
  const proofSteps:Substep[]=sf?[
    {label:verify?'Check sum':'Grinding',body:verify?
      'Bob uses the trial number '+proof.counter+' from the signature once. The 32 positions add to '+proof.sum+'. '+(stopped?'WOTS+C requires 240, so he stops before rebuilding a leaf.':'That matches 240, so he can finish the chains.'):
      'Alice tries numbers starting at 0. Trial '+proof.counter+' makes the 32 positions sum to 240. This search starts over for each digest and is separate from the saved leaf counter.'},
    ...stopped?[]:[
      {label:'WOTS+C',body:verify?'The signature gives Bob one value per chain. He hashes each one to position 15, then hashes all 32 tips together to reconstruct leaf 0.':'Alice sends the trial number and the value at the chosen position on each of 32 chains. These 514 bytes let Bob reconstruct her one-time public key.'},
      {label:'FXMSS',body:verify?'Starting at leaf 0, Bob hashes three pairs in order using the three neighboring hashes in the signature. The last result is his candidate stateful root.':'Alice adds three sibling hashes, one for each level above leaf 0. This gives Bob the missing halves of the pairs on the way to the stateful root.'},
    ],
  ]:[
    {label:'Split digest',body:'The first 130 bits give ten groups of 13. Each group selects one FORS leaf. Separate bits choose the bottom tree and leaf in the hypertree.'},
    {label:'FORS',body:verify?'Bob hashes each of ten revealed secrets into a leaf, then uses 13 neighbors to reach its root. Hashing all ten roots gives the FORS public key.':'For each selected leaf, Alice includes its secret and 13 sibling hashes. The ten proofs take 2,240 bytes and let Bob recover the FORS public key.'},
    {label:'Hypertree',body:verify?'Bob starts with the FORS key. In each layer he finishes 35 chains and uses nine neighbors to reach a root. The fifth root is the one he checks.':'Layer 0 signs the FORS key. Each higher layer signs the previous root. Each layer supplies 35 chain values and nine neighbors, for 704 bytes per layer.'},
  ]
  const last:Substep[]=verify?[]:[{label:'Signature',body:'Alice sends '+bytes(sig.length)+' with the message. The first byte selects the path. Select a field to learn why Bob needs it.'},
    ...fields.map(f=>({label:f.label,body:({
      tag:'The first byte is ff in hexadecimal. Bob reads this as a stateless signature.',
      height:'The first byte is fc in hexadecimal, or 252. This puts the selected leaf three levels below the root at height 255.',
      R:'Bob needs these 16 bytes to reproduce the message digest. They are public once Alice sends the signature.',
      index:'This example uses leaf 0. Its index fits in one byte and tells Bob how to order each pair of hashes.',
      wots:'Two bytes hold the trial number. The next 512 bytes are the 32 chain values, each 16 bytes long.',
      auth:'Three 16-byte sibling hashes connect the WOTS+C leaf to the stateful root.',
      fors:'Ten proofs each carry one secret and thirteen neighbors. Together they take 2,240 bytes.',
      hypertree:'Five layers each carry 35 WOTS-TW values and nine neighbors. Together they take 3,520 bytes.',
    })[f.id]}))]
  return [stageOne,hashing,proofSteps,last]
}

type Inputs=ExampleProps&{verify:boolean,walk:Walk,update:(walk:Walk)=>void,where:FlowStep,set:(next:FlowStep)=>void}
export function Flow({data,verify,walk,update,where,set}:Inputs){
  const {path}=walk
  const changed=verify&&walk.changed
  const trace=(changed?data.edited:data.original)[path]
  const {message,digest,randomizer,proof,sig,valid,expected}=trace
  const stages=describe(trace,verify,walk.exhausted)
  const {stage}=where
  const choices=stages[stage]
  const [expanded,expand]=useDisclosure(verify?'verifyDetails':'signDetails','lr-stage-explanation')
  const detailed=expanded&&choices.length>1
  const detail=detailed?Math.min(where.detail,choices.length-1):0
  const current=detailed?choices[detail]:overview(trace,verify,stage,walk.exhausted)
  const titles=['Inputs','Hash the message',verify?'Rebuild the root':'Sign the digest',verify?(proof.root?'Compare':'Result'):'Assemble']
  const field=verify||!detailed?undefined:signingField(data,walk,where)
  const nextLabel=stage===3?'Back to inputs':titles[stage+1]
  const sample=detailed&&stage===1?[trace.bound,randomizer,trace.inner,digest][detail]:null
  const go=(stage:number,detail=0)=>set({stage,detail})
  return <div className="lr-walk" data-rejected={verify&&!valid}>
    <div className="lr-walk-switch">
      <div className="lr-situations" role="group" aria-label="Compare signing examples">
        {(['stateful','stateless'] as const).map(p=><button key={p} aria-pressed={path===p}
          onClick={()=>{update({...walk,path:p});go(stage,stage===1?detail:0)}}>{p==='stateful'?'Stateful':'Stateless'}</button>)}
      </div>
      {verify&&<button className="lr-text" onClick={()=>{update({...walk,changed:!changed});go(3)}}>
        {changed?'Restore the amount':'Change the amount'}
      </button>}
    </div>
    <p className="lr-scenario" role="status">{path==='stateful'?'Stateful example · First signature on a fresh tree':
      walk.exhausted?'Stateless example · All eight keys spent':'Stateless example · Counter lost'}</p>
    <div className="lr-flow" role="group" aria-label={verify?'Verification steps':'Signing steps'}>
      {titles.map((label,i)=><Part key={i} order={i+1} label={label} selected={stage===i} choose={()=>go(i)}>
        {i===0?<><KeyIcon publicKey={verify}/><b>{message}</b><span>{verify?'Public key':'Secret key'}</span></>:
         i===1?<><HashStamp value={digest}/><b>Digest</b><span>32 bytes</span></>:
         i===2?<StepProof trace={trace}/>:
         verify?<><Check ok={valid}/><b>{valid?'Match':'Rejected'}</b><span>{!proof.root?'No root':valid?'Roots agree':'Roots differ'}</span></>:
         <><Print value={bits(sig.slice(0,24))} columns={32}/><b>Signature</b><span>{bytes(sig.length)}</span></>}
      </Part>)}
    </div>
    <div className="lr-follow">
      <button className="lr-button" aria-label={'Continue to '+nextLabel} onClick={()=>go((stage+1)%4)}>
        {nextLabel}<Arrow back={stage===3}/>
      </button>
      {choices.length>1&&<button className="lr-text" aria-expanded={detailed} aria-controls="lr-operations"
        onClick={()=>{expand();go(stage)}}>
        {detailed?'Hide details':'See details'} <Icon name={detailed?'minus':'plus'} size={15}/>
      </button>}
    </div>
    <div id="lr-operations" className="lr-operations" role="group" aria-label={titles[stage]+' details'} hidden={!detailed&&!(stage===3&&verify)}>
      {detailed&&choices.map(({label},i)=><button key={label} className="lr-step-choice" aria-pressed={detail===i}
        onClick={()=>go(stage,i)}>{label}</button>)}
      {stage===3&&verify&&proof.root&&<div className="lr-root-match">
        <span>{path==='stateful'?'Stateful':'Stateless'} root</span><HashStamp value={expected}/><b>{valid?'=':'≠'}</b>
        <HashStamp value={proof.root}/><span>Rebuilt root</span>
      </div>}
      {stage===3&&verify&&!proof.root&&proof.kind==='stateful'&&<div className="lr-stopped">Sum {proof.sum} ≠ 240</div>}
    </div>
    <div className="lr-response" id="lr-stage-explanation" role="status" aria-atomic="true">
      {!detailed&&<strong>{current.label}</strong>}
      {(sample||field)&&<strong>
        {sample&&<code>{sample.slice(0,8)}… · {bytes(sample.length/2)}</code>}
        {field&&<code>{field.variable} · {bytes(field.end-field.start)}</code>}
      </strong>}
      <p>{current.body}</p>
    </div>
  </div>
}
