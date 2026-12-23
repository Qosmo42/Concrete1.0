import { useExample } from './ExampleContext.ts'
import { Fragment, useRef, useState, type ReactNode } from 'react'
import { ReferenceTools, useReference } from './ReferenceTools.tsx'
import { keySteps, step, type CodeStep } from './bipSteps.ts'
import { describeField, rowNames, rowSymbols } from './KeyBytes.tsx'
import { watchKey, type KeyActions } from './KeyTrees.tsx'
import type { KeyFocus, KeyLayout, KeyRow } from './generationPlan.ts'
import { TOP_LEAVES, XMSS_HEIGHT } from './xmss.ts'

type Props=KeyActions & {playing:boolean, pause:()=>void, other:KeyLayout}
const rows:KeyRow[]=['seed','secret','public']

function snippets(at:KeyFocus):CodeStep[] {
  switch(at){
    case 'seed': return [step('seeds','Split seed')]
    case 'secret': return [step('keys','Secret key',undefined,1727),step('seeds','Split seed')]
    case 'public': return [step('keys','Public key',undefined,1728),step('publicKey','Extract')]
    case 'sf_structure': return [step('shape','Shape and depth'),step('keys','Stateful root',undefined,1725)]
    case 'sl_root':
    case 'sf_root': {
      const sl=at==='sl_root'
      return [step('keys','Root',undefined,sl?1724:1725),step(sl?'xmssLeaf':'fxLeaf','Leaf'),
        step(sl?'xmssNode':'fxNode','Hash pair'),step('publicKey','Extract')]
    }
    default: return keySteps('secret',at)
  }
}

// Identical argument values have different meanings in the two calls.
// Explain the selected position of the call without replacing the tree.
function RootEquation({name,pick,preview,visit,pause}:Pick<Props,'pick'|'preview'|'visit'|'pause'> & {name:'sl_root'|'sf_root'}){
  const [arg,select]=useState<string>()
  const note=useRef<HTMLDivElement>(null)
  function inspectArgument(id:string){
    pause()
    select(arg===id?undefined:id)
    requestAnimationFrame(()=>note.current?.scrollIntoView({block:'nearest'}))
  }
  const sl=name==='sl_root'
  const values:Record<string,[number,string]>={
    node_index:[0,'The root is the only node at its height, so its index is 0.'],
    node_height:sl
      ?[XMSS_HEIGHT,'Each triangle groups 64 leaves. Eight groups give 512 leaves, so nine rounds of pair hashing reach the root.']
      :[255,'FXMSS labels the root 255 and subtracts one at each level. The chosen depth controls how many levels to build.'],
    layer:[4,'The hypertree has five layers, numbered 0 through 4. Key generation only needs the top one.'],
    tree_address:[0,'Layer 4 has a single XMSS tree. Its address within that layer is 0.'],
  }
  function number(id:string) {
    return <button aria-pressed={arg===id} aria-label={id+' = '+values[id][0]}
      onClick={()=>inspectArgument(id)}
      onKeyDown={e=>{if(arg&&e.key==='Escape'){e.preventDefault();select(undefined)}}}>{values[id][0]}</button>
  }
  function term(to:KeyFocus,text:string=to){
    return <button onClick={()=>pick(to)} {...watchKey(preview,to)}>{text}</button>
  }
  return <>
    <b>{name}</b><span className="kf-equal">=</span>
    <span><button className="kf-node-link" onClick={()=>visit(name)}
      title={sl?'Open the top XMSS tree':'Open the FXMSS tree'}>{sl?'xmss_node':'fxmss_node'}</button>(</span>
    <span>{term('sk_seed')}, </span>
    <span>{number('node_index')}, {number('node_height')}, </span>
    <span>{term('pk_seed')}, </span>
    {sl?<span>{number('layer')}, {number('tree_address')})</span>
      :<><span>{term('sf_structure','tree_shape')}, </span><span>{term('sf_structure','tree_depth')})</span></>}
    {arg&&<div className="kf-argument" ref={note}><code>{arg} = {values[arg][0]}</code> {values[arg][1]}</div>}
  </>
}

function equation({focus,layout,pick,preview,visit,pause}:Props) {
  function term(to:KeyFocus,value:string=to) {
    return <button onClick={()=>pick(to)} {...watchKey(preview,to)}>{value}</button>
  }
  const join=<i title="Join these bytes in order" aria-label="followed by">∥</i>
  const result=(symbol:string,children:ReactNode)=><>
    <b>{symbol}</b><span className="kf-equal">=</span>{children}
  </>
  if(focus==='secret'||focus==='public'||focus==='seed') {
    return result(rowSymbols[focus],layout[focus].parts.map(({name},i)=>
      <span key={name}>{i>0&&join}{term(name)}</span>))
  }
  if(focus==='sf_structure'){
    const encoded=layout.secret.parts.find(f=>f.name==='sf_structure')!.value
    return result(focus,<>
      <span>tree_shape</span><span>{join}tree_depth</span>
      <span className="kf-equal">=</span><b>{encoded.slice(0,2)} {encoded.slice(2)}</b>
    </>)
  }
  if(focus==='sl_root'||focus==='sf_root')return <RootEquation key={focus} name={focus} {...{pick,preview,visit,pause}}/>
  const input=layout.seed.parts.find(f=>f.name===focus)!
  return result(focus,term('seed',`seed[${input.start}:${input.end}]`))
}

function Explanation({focus,layout,tree}:KeyActions){
  if(focus==='seed')return <>The seed splits into <strong>three 16-byte parts</strong>. Both trees use the first and last.</>
  if(focus==='secret')return <>The seed, both roots and two settings bytes total <strong>82 bytes</strong>. Each mark is one byte. The counter stays separate.</>
  if(focus==='public')return <>Copy the <strong>public seed and both roots</strong> in order. Anyone can use these three 16-byte values to verify either path.</>
  if(focus==='sf_structure'){
    const depth=tree.rows.length-1
    return <>{tree.shape==='balanced'?'Balanced':'Unbalanced'} at depth {depth} gives {tree.shape==='balanced'?<>2<sup>{depth}</sup></>:<>{depth} + 1</>} = <strong>{tree.proofs.length} leaves</strong>. Switching shape changes only the last 16 bytes of the public key.</>
  }
  if(focus==='sl_root')return <><strong>Stateless root.</strong> Each triangle groups 64 WOTS-TW keys. Hash all {TOP_LEAVES} leaves in pairs over {XMSS_HEIGHT} levels to get one root.</>
  if(focus==='sf_root')return <><strong>Stateful root.</strong> FXMSS hashes eight WOTS+C public keys in pairs. Its shape and depth affect every leaf address.</>
  if(focus==='sk_prf')return <><strong>Signing secret.</strong> The signer saves these bytes to randomize signatures. Neither tree needs them.</>
  const field=layout.seed.parts.find(f=>f.name===focus)!
  return <><strong>{field.label}.</strong> {describeField(field)}</>
}

function ByteTable({layout,other,focus,pick,preview}:Props) {
  const whole=focus==='seed'||focus==='secret'||focus==='public'
  const fields=whole?layout[focus].parts:layout.secret.parts.filter(f=>f.name===focus)
  return <div className="kf-byte-view" role="group" aria-label="Fixed educational bytes in hexadecimal">
    {fields.map(f=>{
      const name=f.name
      const places=rows.flatMap(row=>{
        const at=layout[row].parts.find(p=>p.name===name)
        return at?[{row,start:at.start,end:at.end}]:[]
      })
      return <div key={name}>
        {whole?<button className="kf-ident" {...watchKey(preview,name)} onClick={()=>pick(name)}>{name}</button>
          :<code className="kf-ident">{name}</code>}
        <code>{f.value.match(/.{1,8}/g)?.join(' ')}</code>
        <div className="kf-places">
          {places.map(({row,start,end},i)=><Fragment key={row}>
            {i>0&&<span aria-hidden="true">→</span>}
            <button onClick={()=>pick(row)} aria-pressed={focus===row}
              aria-label={rowNames[row]+', bytes '+start+' to '+(end-1)}>
              {rowNames[row]} <code>{start}–{end-1}</code>
            </button>
          </Fragment>)}
        </div>
      </div>
    })}
    {focus==='sf_structure'&&<div className="kf-compare">
      <span>Public key bytes 32–47</span>
      {[layout,other].map(({secret,public:pk})=>{
        const structure=secret.parts.find(p=>p.name==='sf_structure')!
        const root=pk.parts.find(p=>p.name==='sf_root')!
        return <div key={structure.value}><span>{structure.value.startsWith('01')?'Balanced':'Unbalanced'}</span>
          <code>{root.value.match(/.{8}/g)?.join(' ')}</code></div>
      })}
    </div>}
    <p>{focus==='seed'?'A signer starts with 48 random bytes. This demo uses a fixed seed.':'Fixed teaching values.'} Byte positions start at 0.</p>
  </div>
}

export function KeyReadout(props:Props) {
  const {slot}=useExample()
  const {focus,playing,pause}=props
  const reference=useReference(pause)
  return <section className="kf-readout" id="kf-calculation" aria-label="Key generation calculation"
    onKeyDown={reference.escape}>
    <div className="kf-meaning" tabIndex={-1} aria-live={playing?'off':'polite'} aria-atomic="true">
      <div className="kf-equation">{equation(props)}</div>
      <p><Explanation {...props}/></p>
    </div>
    <ReferenceTools reference={reference} steps={snippets(focus)} bytes={<ByteTable {...props}/>}
      navigation={<a className="lesson-link" href={slot?'#signing/'+slot:'#signing'}>Signing <span aria-hidden="true">→</span></a>}/>
  </section>
}
