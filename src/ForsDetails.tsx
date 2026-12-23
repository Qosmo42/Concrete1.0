import { useMessageFamily } from './FunctionFamilies.tsx'
import { Calculation as Detail, HashSteps } from './Calculation.tsx'
import { DigestMap } from './DigestMap.tsx'
import { DetailName } from './BipNames.tsx'
import { useVerification } from './VerificationNavigation.ts'
import { useSigningNavigation } from './SigningNavigation.ts'
import { useEffect, useState, type ReactNode } from 'react'
import { HashFlow, addressTopic, pathLabels } from './HashFlow.tsx'
import { BipCode } from './BipCode.tsx'
import { forsHashSteps, forsPartSteps, step } from './bipSteps.ts'
import { Field } from './Equation.tsx'
import { hex } from './wots.ts'
import {
  FORS_HEIGHT, FORS_NODE_BYTES, FORS_START, FORS_TREE_BYTES,
  buildForsNode, forestIndex, forkHeights, forsInputs, forsPair, treeNumbers,
  type Forest, type ForsTree,
} from './fors.ts'
import type { HyperExample, HyperProof } from './hyperPath.ts'

const topics = {
  message:<DetailName label="Message digest" symbol="digest"/>,
  digest:<DetailName label="Leaf selection" symbol="digest"/>,
  bytes:<DetailName label="FORS signature" symbol="fors_signature"/>, secret:'Derive the secret value',
  hash:'Rebuild the path', sibling:'Inside a sibling', key:<DetailName label="FORS public key" symbol="fors_pubkey"/>, compare:'One bit changed',
}
export type ForsTopic = keyof typeof topics
export type Experiment = {bit:number,proof:HyperProof}
type Props = {
  topic:ForsTopic,n:number,height:number,bit?:number,sample:HyperExample,change:Experiment|null,close?:()=>void,pause?:()=>void,onFors:(tree:number)=>void,inspect:(topic:ForsTopic,height?:number,bit?:number)=>void
  selectTree:(tree:number)=>void,flip?:(bit:number)=>void,pairAction?:ReactNode
}

// The two SHA-256 calls that precede FORS use an unpadded public seed.
// Select an operand to read its role and its actual bytes.
function MessageHash({sample,change,split}:Pick<Props,'sample'|'change'> & {split:()=>void}) {
  const inputs={
    context:['00 00','The first byte marks a plain message. The second gives the length of the empty context.',sample.bound.slice(0,4)],
    sf_root:['sf_root','The FXMSS root binds this message to the stateful side of the same public key.',sample.bound.slice(4,36)],
    message:['“'+sample.message+'”','Encode the message as UTF-8. The signature travels separately.',sample.bound.slice(36)],
    M:['M','Join the two bytes, the FXMSS root and the message in that order.',sample.bound],
    R:['R','Read the 16-byte randomizer from bytes 1–16 of the signature.',sample.randomizer],
    pk_seed:['pk_seed','Use the 16-byte public seed as it is, without padding.',hex(sample.proof.forest.address.pk)],
    sl_root:['sl_root','The stateless root is the expected output of the five hypertree layers.',sample.expected],
    inner:['inner','The first SHA-256 call hashes R, the public seed, the stateless root and M.',sample.inner],
    zeros:['zeros(4)','Four zero bytes end the input to the second SHA-256 call.','00000000'],
  }
  type Term=keyof typeof inputs
  const [picked,pick]=useState<Term>('message')
  const family=useMessageFamily('H_msg_sl')
  const term=(key:Term)=><button aria-pressed={!family.open&&picked===key} data-key-term={family.highlight(key)}
    onClick={()=>{family.close();pick(key)}}>{inputs[key][0]}</button>
  const [label,note,bytes]=inputs[picked]
  return <>
    <p>Choose an input to see its bytes. The ∥ symbol joins them from left to right.</p>
    <div className="fs-message" role="group" aria-label="Stateless message digest calculation">
      <div>{term('M')} = {term('context')} ∥ {term('sf_root')} ∥ {term('message')}</div>
      <div>{term('inner')} = SHA-256({term('R')} ∥ {term('pk_seed')} ∥ {term('sl_root')} ∥ {term('M')})</div>
      <div>{family.trigger} = SHA-256({term('R')} ∥ {term('pk_seed')} ∥ {term('inner')} ∥ {term('zeros')})</div>
    </div>
    {family.panel}
    <div aria-live="polite" hidden={family.open}>
      <Field label={label+' · '+bytes.length/2+' bytes'} value={bytes}/>
      <p>{note}</p>
    </div>
    <div className="fs-hash-output">
      <span>Digest · 32 bytes</span>
      <code><mark>{sample.digest.slice(0,34)}</mark><samp>{sample.digest.slice(34)}</samp></code>
    </div>
    <p>{change?'The bit flip happens after hashing. The original message and digest above stay fixed.':'FORS reads the first 130 bits of the highlighted 17 bytes. Six bits are left over.'}</p>
    <div className="hash-source fs-source">
      <button className="lesson-link" onClick={split}>Show leaves and address →</button>
      <BipCode steps={[step('H_msg_sl','Hash'),step('forsPrefix','Digest')]}/>
    </div>
  </>
}

// The single-bit experiment changes only the FORS prefix, after hashing.
export function displayedDigest(sample:HyperExample,change:Experiment|null) {
  if(!change)return sample.digest
  const edited=hex(change.proof.forest.digest)
  return edited+sample.digest.slice(edited.length)
}

function Signature({forest,n:i,pick}: {forest:Forest,n:number,pick:(tree:number)=>void}) {
  const verification=useVerification()
  const [part,select]=useState(0)
  const t=forest.trees[i]
  const parts=[t.preimage,...t.siblings]
  const base=FORS_START+i*FORS_TREE_BYTES+part*FORS_NODE_BYTES
  const name=part ? 'Sibling '+part : 'Secret value'
  return <>
    <p>The signer sends 224 bytes per tree. Together the ten proofs take 2,240 of the 5,777 bytes in this stateless signature.</p>
    <div className="hp-numbers" role="group" aria-label="FORS signature blocks">
      {treeNumbers.map(j=><button key={j} aria-label={'Tree '+j} onClick={()=>pick(j)} aria-pressed={i===j}>{j}</button>)}
    </div>
    <div className="hp-fields">
      <button aria-pressed={!part} onClick={()=>select(0)}>1 secret <code>16 B</code></button>
      <button aria-pressed={!!part} onClick={()=>select(1)}>13 siblings <code>208 B</code></button>
    </div>
    <div className="fs-pieces" role="group" aria-label="Values in the order the signer sends them">
      {parts.map((_,j)=><button key={j} aria-pressed={j===part} onClick={()=>select(j)}
        aria-label={j?'Sibling '+j:'Secret value'}>{j || 'sk'}</button>)}
    </div>
    <div aria-live="polite">
      <Field label={`Tree ${i} · ${name} · bytes ${base}–${base+15}`} value={hex(parts[part])}/>
    </div>
    <p>{part ? `This sibling covers ${(2**(part-1)).toLocaleString('en-US')} ${part===1?'leaf':'leaves'}. Combine it with the ${part===1?'leaf hash':'result of hash '+(part-1)} to get ${part===13?'the root':'hash '+part}.`
      : `The signature reveals the secret for leaf ${t.position}. Hash it once with F to get the leaf.`}</p>
    <div className="hash-source"><BipCode steps={forsPartSteps(i,part,!!verification)}/></div>
  </>
}

function Secret({original,branch,edited}:{original:Forest,branch:ForsTree,edited:boolean}) {
  const index=forestIndex(branch.number,branch.position,0)
  const parts=forsInputs(original.address).preimage(index)
  return <>
    {edited && <p>The signature still contains the original value for leaf {branch.position}.</p>}
    <HashFlow parts={parts} result={hex(branch.preimage)} caption={'Secret for leaf '+branch.position}
      address={addressTopic(parts[1],'ForsPrf','Index '+index)}
      input={{label:'Secret seed',symbol:'sk_seed',preview:'16 B',meta:'Demo only',content:<>
        <p>The signer keeps the seed private and changes the address for each leaf. Only the derived value goes into the signature. This demo uses a fixed public seed.</p>
        <code>{hex(parts[2])}</code>
      </>}}
      operand="secret seed" explanation="The leaf address makes the PRF output specific to this tree and leaf."/>
    <div className="hash-source"><BipCode steps={[
      step('fors_sk_gen','Secret','node_index = '+index),step('PRF','PRF'),step('ForsPrf','ADRS'),
    ]}/></div>
  </>
}

function NodeHash({parts,caption,result,labels,index,explanation}:{
  parts:Uint8Array[],caption:string,result:string,labels?:[string,string],index:number,explanation?:ReactNode
}) {
  const pair=parts.length===4
  return <HashFlow parts={parts} result={result} caption={caption}
    address={addressTopic(parts[1],'ForsTree','Index '+index)}
    input={pair ? {label:'Children',symbol:'M_2',preview:'Left ∥ right',meta:'2 × 16 bytes',
      content:<>{explanation}<Field label={labels?'Left · '+labels[0]:'Left child'} value={hex(parts[2])}/>
        <Field label={labels?'Right · '+labels[1]:'Right child'} value={hex(parts[3])}/></>}
      : {label:'Secret value',symbol:'M_1',preview:'16 B',meta:'Leaf input',content:<>{explanation}<code>{hex(parts[2])}</code></>}}
    operand={pair ? labels?.join(' ∥ ')??'left ∥ right' : 'secret'}
    explanation={pair ? 'The left child comes first.' : 'This is the leaf at height zero.'}/>
}

function PathHash({forest,branch,height:h}:{forest:Forest,branch:ForsTree,height:number}) {
  const index=forestIndex(branch.number,branch.position,h)
  const pair=h?forsPair(branch,h,forest.address):null
  const parts=pair?.parts ?? forsInputs(forest.address).leaf(index,branch.preimage)
  const current=h>1?'H'+(h-1):'Leaf '+branch.position
  const explanation=<p>{pair
      ? <>Bit <strong>{Number(pair.siblingFirst)}</strong> puts {current} on the {pair.siblingFirst?'right':'left'}. Hash the left child first, then the right.</>
      : <>F hashes the revealed value at leaf {branch.position}. Its index across all ten trees is {branch.number} × 8,192 + {branch.position} = {index}.</>}</p>
  return <>
    <NodeHash explanation={explanation} parts={parts} index={index} result={hex(branch.path[h])}
      labels={pair ? pathLabels(h,branch.position,pair.siblingFirst) : undefined}
      caption={h===FORS_HEIGHT?'Root '+branch.number:h?'H'+h:'Leaf '+branch.position}/>
    <div className="hash-source"><BipCode steps={forsHashSteps(branch.number,branch.position,h)}/></div>
  </>
}

function Sibling({original,branch,height,edited}:{
  original:Forest,branch:ForsTree,height:number,edited:boolean
}) {
  const h=height-1, count=1<<h
  const index=forestIndex(branch.number,branch.position,h)^1
  const first=(branch.position>>h ^ 1)<<h
  const expected=hex(branch.siblings[h])
  const [node,setNode]=useState<Awaited<ReturnType<typeof buildForsNode>>|null>()
  useEffect(()=>{
    const controller=new AbortController()
    buildForsNode(original.address,h,index,controller.signal).then(
      value=>{if(!controller.signal.aborted) setNode(value.digest===expected?value:null)},
      ()=>{if(!controller.signal.aborted) setNode(null)})
    return ()=>controller.abort()
  },[original,h,index,expected])
  return <>
    <p>In tree {branch.number}, S{height} is {h?<>the root over leaves {first}–{first+count-1}</>:<>the hash at leaf {first}</>}. The verifier reads these 16 bytes directly from the signature.</p>
    {edited && <p>The signer used the original path for leaf {branch.position}.</p>}
    <Field label={'Sibling '+height+' · supplied'} value={expected}/>
    {!node ? <p role="status">{node===null?'Couldn’t reproduce this sibling.':'Rebuilding from '+count.toLocaleString('en-US')+(count===1?' leaf…':' leaves…')}</p>
      : <>
        <p>{h?<>The signer combines {count.toLocaleString('en-US')} leaves. This is the final pair.</>:<>The signer hashes the neighboring secret with F.</>}</p>
        <NodeHash parts={node.inputs} index={index} result={node.digest} caption={'S'+height+' · matches the signature'}/>
      </>}
    <div className="hash-source"><BipCode steps={[
      step(h?'forsNode':'forsNodeLeaf',h?'Parent':'Leaf','node_height = '+h+'   ·   node_index = '+index),
      h?step('H','H'):step('F','F'),step('ForsTree','ADRS'),
    ]}/></div>
  </>
}

export function ForsKeyFlow({forest,n=0,fromHypertree=false,edited=false,selectTree}:{
  forest:Forest,n?:number,fromHypertree?:boolean,edited?:boolean,selectTree?:(tree:number)=>void
}) {
  const [local,setLocal]=useState(n)
  const i=selectTree?n:local, pick=selectTree??setLocal
  const verification=useVerification()
  const signing=useSigningNavigation()??verification
  const {parts,trees,address}=forest
  return <>
    <p>T<sub>k</sub> hashes the ten roots in order. {edited
      ? 'The signature covers the original FORS key. This new value changes the result at layer 0.'
      : <>The bottom WOTS-TW key at leaf {address.key} signs the resulting 16 bytes.</>}</p>
    <HashFlow parts={parts} caption="FORS public key" result={hex(forest.publicKey)}
      address={addressTopic(parts[1],'ForsRoots','Key '+address.key)}
      input={{label:'10 roots',symbol:'M_k',preview:'160 B',meta:'10 × 16 bytes',
        content:<>
          <div className="hp-numbers" role="group" aria-label="FORS roots">
            {treeNumbers.map(r=><button key={r} aria-label={'FORS root '+r} aria-pressed={r===i} onClick={()=>pick(r)}>{r}</button>)}
          </div>
          <Field label={'Root '+i+' · leaf '+trees[i].position} value={hex(trees[i].root)}/>
        </>}}
      operand="10 roots" />
    <div className="hash-source fs-source">
      {!edited && <a className="lesson-link" href={fromHypertree?signing?.fors??'#fors':signing?.hypertree??'#hypertree'}>
        {fromHypertree?'Explore the ten trees →':'Follow the hypertree →'}</a>}
      <BipCode steps={[
        step('forsKey','Roots','i = '+i+'   ·   roots['+i+'] = '+hex(trees[i].root).slice(0,8)+'…'),
        step('T_k','T_k'),step('ForsRoots','ADRS'),
      ]}/>
    </div>
  </>
}

function Comparison({sample,change}:{sample:HyperExample,change:Experiment}) {
  const {bit,proof}=change, n=Math.floor(bit/FORS_HEIGHT)
  const [step,select]=useState(1)
  const labels=['Tree '+n,'FORS key',...proof.layers.map((_,i)=>'L'+i)]
  const value=(p:HyperProof)=>[p.roots[n],p.leaf,...p.layers.map(l=>l.root)][step]
  const what=step===0?'Tree '+n+' root':step===1?'FORS key':'Layer '+(step-2)+' root'
  return <>
    <p>Bit {bit} changed tree {n} from leaf {sample.proof.positions[n]} to {proof.positions[n]}. The other nine roots, the signature and the hypertree address stay fixed.</p>
    <div className="hp-numbers fs-changes" role="group" aria-label="Compare through the five layers">
      {labels.map((label,i)=><button key={i} aria-pressed={step===i} onClick={()=>select(i)}
        aria-label={i<2?label:'Layer '+(i-2)}>{label}</button>)}
    </div>
    <div aria-live="polite">
      <Field label={what+' · original'} value={value(sample.proof)}/>
      <Field label={what+' · changed'} value={value(proof)}/>
    </div>
    <p>{proof.root===sample.expected?'The rebuilt stateless root matches.':
      'The changed FORS key goes through the same five XMSS signatures. Layer 4 now gives a different stateless root, so verification fails.'}</p>
    {step!==6 && <button className="lesson-link" onClick={()=>select(6)}>Compare final roots →</button>}
  </>
}

export function ForsDetails({topic,n,height,bit,sample,change,close,pause,onFors,inspect,selectTree,flip,pairAction}:Props) {
  const verification=useVerification()
  const signing=useSigningNavigation()
  function split() {
    inspect('digest')
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('#calculation-panel h2')?.focus())
  }
  const original=sample.proof.forest
  const forest=change?.proof.forest ?? original
  const branch=original.trees[n], edited=branch.position!==forest.trees[n].position
  if (verification && (topic==='secret'||topic==='sibling')) {
    const secret=topic==='secret'
    const start=FORS_START+n*FORS_TREE_BYTES+(secret?0:height*FORS_NODE_BYTES)
    const value=secret?branch.preimage:branch.siblings[height-1]
    return <Detail title={'Tree '+n+' · '+(secret?'Revealed secret':'Sibling '+height)} close={close} pause={pause}>
      <p>{secret?'Read this value directly from the signature. Hash it at the address selected by the digest to recover leaf '+branch.position+'.':
        'Read this hash directly from the signature. It goes on the '+(branch.bits[FORS_HEIGHT-height]==='1'?'left':'right')+' of the current node.'}</p>
      <Field label={'Signature bytes '+start+'–'+(start+15)} value={hex(value)}/>
      <div className="hash-source fs-source">
        <button className="lesson-link" onClick={()=>inspect('hash',height)}>Inspect the hash →</button>
        <BipCode steps={forsPartSteps(n,secret?0:height,true)}/>
      </div>
    </Detail>
  }
  return <Detail title={topic==='hash'?'Tree '+n+' · '+(height?'Hash '+height:'Leaf '+forest.trees[n].position):topics[topic]} close={close} pause={pause}
    steps={<>{topic==='hash'&&<HashSteps height={height} levels={[0,...forkHeights]} choose={h=>inspect('hash',h)}/>}{pairAction}</>}>
    {topic==='message' ? <MessageHash {...{sample,change,split}}/> :
      topic==='digest' ? <DigestMap selectTree={selectTree} flip={flip} digest={displayedDigest(sample,change)} initial={{kind:'fors',index:n}}
        initialBit={bit} signing={!!signing} changedBit={change?.bit} onFors={onFors}/> :
      topic==='bytes' ? <Signature forest={original} n={n} pick={selectTree}/> :
      topic==='secret' ? <Secret {...{original,branch,edited}}/> :
      topic==='hash' ? <PathHash forest={forest} branch={forest.trees[n]} height={height}/> :
      topic==='sibling' ? <Sibling key={n+'-'+height} {...{original,branch,height,edited}}/> :
      topic==='key' ? <ForsKeyFlow forest={forest} n={n} selectTree={selectTree} edited={!!change}/> :
      change && <Comparison sample={sample} change={change}/>}
  </Detail>
}
