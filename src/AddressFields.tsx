import { keyPosition } from './fxmss.ts'
import { useRef, useState, type RefObject } from 'react'
import { explain, fieldName, type AddressKind } from './AddressView.tsx'
import { addressKinds, type addressFields, type Segment as Field } from './addressGuide.ts'
import { typeFlags, type Calculation, type Call, type Location } from './hashLesson.ts'
import { Icon } from './Icons.tsx'

const byte=(b:number)=>b.toString(16).padStart(2,'0')
const kinds=Object.keys(addressKinds) as AddressKind[]
function TypeDirectory({kind,choose,dialog}:{kind:AddressKind,choose:(kind:AddressKind)=>void,dialog:RefObject<HTMLDialogElement|null>}){
  const code=addressKinds[kind].code
  return <>
    <button className="ah-type-name" aria-haspopup="dialog" title="Explore all 12 address types"
      aria-label={'Address types · '+code+' · '+typeFlags[kind]} onClick={()=>dialog.current?.showModal()}>
      <span>Type {code}</span><code>{typeFlags[kind]}</code><Icon name="down" size={14}/>
    </button>
    <dialog className="ah-types" ref={dialog} aria-labelledby="ah-types-title"
      onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}>
      <div>
        <div className="ah-guide-head">
          <h2 id="ah-types-title">Address types</h2>
          <button aria-label="Close" onClick={()=>dialog.current?.close()}><Icon name="close"/></button>
        </div>
        <p>Byte 9 identifies the operation and sets the layout of the last 12 bytes. Pick a type to see it in the diagram.</p>
        {[true,false].map(sf=><section key={String(sf)}>
          <h3><span>Dec</span><span>Hex</span><b>{sf?'Stateful':'Stateless'}</b></h3>
          {kinds.filter(k=>(addressKinds[k].code>=16)===sf).map(k=>{
            const {code,role}=addressKinds[k]
            return <button key={k} aria-current={kind===k?true:undefined}
              onClick={()=>{dialog.current?.close();choose(k)}}>
              <span>{code}</span><span>0x{byte(code)}</span>
              <code>{typeFlags[k]}</code><span>{role}</span><Icon name="right" size={14}/>
            </button>
          })}
        </section>)}
        <a href="https://github.com/SHRINCS/shrincs-bip/blob/main/SHRINCS.md#adrs-types"
          target="_blank" rel="noreferrer">ADRS types in the draft <Icon name="external" size={13}/></a>
      </div>
    </dialog>
  </>
}
function symbol(part:Field,kind:NonNullable<Call['kind']>){
  const names:Partial<Record<Field['field'],string>>={
    Layer:'layer', Tree:'tree_address', Type:'type', Height:'node_height', Index:'node_index',
  }
  return (part.start<10?names[part.field]:fieldName(part.field,kind))??'padding'
}
function locationLabel(at:Location){
  const {scene,node,position,chain,layer,tree,slot,height}=at
  if(node==='chain') return 'chain '+chain+' · position '+position
  if(node==='grind') return 'counter hash · leaf '+slot
  if(node==='tips') return scene==='wots-c'?'FXMSS leaf '+slot:'XMSS leaf · layer '+layer
  if(node==='roots') return 'FORS public key'
  if(scene==='fors') return 'tree '+tree+' · '+(node==='parent'?'height '+height:node)
  const key=keyPosition(at.shape,slot)
  return scene==='wots-c'?'FXMSS · height '+(255-key.depth+height)+' · index '+(key.index>>height):'XMSS · layer '+layer+' · height '+height
}

export type Comparison = { at:Location, call:Call, fixed:boolean }
type StripProps = {
  call:Calculation
  before?:Comparison
  model:ReturnType<typeof addressFields>
  select:(part:Field)=>void
  preview:(part?:Field)=>void
  chooseType:(kind:AddressKind)=>void
}

function fieldExplanation(active:Field,kind:AddressKind,height:number,fixed:boolean){
  const {field,value}=active
  if(field==='Index'&&kind!=='ForsTree'&&kind!=='ForsPrf'&&kind!=='XmssTree'){
    if(kind==='FxmssTree')return 'At height '+height+', this is node '+value+'. Indices start at 0 at each height.'
    return 'Leaf '+value+' is the WOTS+C key for this call. The leaves are numbered from 0 to 7.'
  }
  if(field==='Height'&&kind!=='ForsTree'&&kind!=='XmssTree'){
    if(height===255)return 'The FXMSS root has height 255. Each level toward the leaves subtracts one.'
    const levels=255-height
    return 'The '+(kind==='FxmssTree'?'parent':'FXMSS leaf')+' is '+levels+(levels===1?' level':' levels')+' below the root. Its height is 255 − '+levels+' = '+height+'.'
  }
  if(field==='Chain')return 'Row '+value+' selects one of '+(kind.startsWith('WotsTw')?'35 WOTS-TW':'32 WOTS+C')+' chains for this key.'
  if(field==='Step')return fixed?'This is the address for step '+value+' → '+(Number(value)+1)+'. The experiment uses the fixed input here.':
    'The step starts at position '+value+'. Hashing value['+value+'] gives value['+(Number(value)+1)+'].'
  if(field==='Padding'&&kind!=='WotsCGrind')return 'These '+(active.end-active.start)+' zeros fill unused address bytes. They are separate from the 48 zeros after pk_seed.'
  return explain(field,kind,value,height)
}

export function AddressStrip({call,before,model,select,preview,chooseType}:StripProps){
  const [compare,show]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const strip=useRef<HTMLElement>(null)
  const address=call.address!, kind=call.kind!
  const prev=before?.call.address
  const {parts,active,delta}=model
  const one=delta.length===1
  const height=Number(parts.find(p=>p.field==='Height')?.value??0)
  const prefix=kind==='WotsCGrind'
  const group=(part:Field)=>{
    const {start,end,value,field}=part
    const muted=prefix&&start>=10
    const name=symbol(part,kind)
    const label=muted?'Excluded':field
    const bytes=Array.from(address.slice(start,end))
    return <button key={start} style={{flexGrow:bytes.length}} data-unused={muted} data-field={field}
      aria-pressed={part===active} aria-label={label+', '+name+', '+value+', '+(end===start+1?'byte '+start:'bytes '+start+' to '+(end-1))}
      aria-controls="ah-explain ah-graph" onClick={()=>{
        select(part)
        // Expanding a folded tree adds height above the tapped field.
        if(matchMedia('(max-width:760px)').matches)requestAnimationFrame(()=>strip.current?.scrollIntoView({block:'nearest'}))
      }}
      onPointerEnter={e=>{if(e.pointerType==='mouse')preview(part)}} onPointerLeave={()=>preview()}
      onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))preview(part)}} onBlur={()=>preview()}>
      <span className="ah-field-name">{label}<b>{field==='Padding'?(end-start)+' B':value}</b></span>
      <span className="ah-byte-row">{bytes.map((value,i)=>{
        const j=i+start, diff=delta.includes(j)
        return <span key={j} className="ah-byte" data-changed={diff} title={'Byte '+j+' · '+(prev&&diff?byte(prev[j])+' → ':'')+byte(value)}>
          {compare&&prev&&<s>{byte(prev[j])}</s>}
          <code key={value}>{byte(value)}</code><small>{j}</small>
        </span>
      })}</span>
    </button>
  }
  return <section className="ah-address" ref={strip} aria-label="22-byte address">
    <div className="ah-address-head">
      <h2><code>ADRS</code> <span>{prefix?'First 10 of 22 bytes':'22-byte address'}</span></h2>
      <TypeDirectory kind={kind} choose={chooseType} dialog={dialog}/>
      {prev&&before&&<button aria-expanded={compare} aria-controls="ah-fields" className="ah-delta" onClick={()=>show(!compare)}>
        <span>{before.fixed?'Fixed at ':'vs '}{locationLabel(before.at)}</span>
        <strong aria-live="polite">
          {one?<>Byte {delta[0]} <code>{byte(prev[delta[0]])} → {byte(address[delta[0]])}</code></>:
            delta.length?delta.length+' bytes changed':'Same address'}
        </strong>
        <Icon name={compare?'minus':'plus'} size={15}/>
      </button>}
    </div>
    <div className="ah-fields" id="ah-fields" data-many={delta.length>4} role="group" aria-label="Address fields in hexadecimal">
      <div>{parts.filter(p=>p.start<10).map(group)}</div>
      <div>{parts.filter(p=>p.start>=10).map(group)}</div>
    </div>
    <div id="ah-explain" className="ah-explain" aria-live="polite">
      <strong><code>{symbol(active,kind)}</code>{active.field==='Padding'?' · '+(active.end-active.start)+' B':' = '+active.value}
        {active.field==='Type'||active.end===active.start+1&&Number(active.value)>9?' (0x'+active.hex+')':''}</strong>
      <span>{active.field==='Type'&&<b>{addressKinds[kind].role}. </b>}{fieldExplanation(active,kind,height,!!before?.fixed)}</span>
      {active.field==='Type'&&<button className="ah-follow" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
        All {kinds.length} types<Icon name="right" size={14}/>
      </button>}
    </div>
  </section>
}
