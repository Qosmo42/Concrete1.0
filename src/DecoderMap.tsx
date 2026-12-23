import { Icon } from './Icons.tsx'
import { HashPrint } from './FlowParts.tsx'
import { forsWords, packetSlice, xmssWords } from './signingFlow.ts'
import { byteRange, type LocatedByte } from './decoder.ts'
import { byteSize, type SignatureField } from './signing.ts'
import { FORS_COUNT } from './fors.ts'
import { N_LAYERS } from './digest.ts'

type Props={
  fields:SignatureField[],bytes:Uint8Array,part:LocatedByte,offset:number,
  choose:(offset:number)=>void,changed:boolean
}

// Give the single-byte fields room for labels. The upper ribbon stays
// proportional, and the curved boundaries connect the two scales.
const fieldNames={
  height:['Indicator','Type'],tag:['Indicator','Type'],R:['Randomizer','R'],index:['Leaf index','Index'],
  wots:['WOTS+C','WOTS+C'],auth:['Authentication path','Path'],fors:['FORS','FORS'],hypertree:['Hypertree','Hypertree'],
}

function FieldPicture({field,part,offset}:Pick<Props,'part'|'offset'>&{field:SignatureField}){
  const {id,value}=field
  if(id==='height'||id==='tag'||id==='index')return <code data-wide={value.length>2}>0x{value}</code>
  const active=part.field===field
  if(id==='R')return <span className="dc-print"><HashPrint value={value}/>
    {active&&<i style={{left:((offset-field.start)*100/16)+'%'}}/>}</span>
  const selected=id==='wots'?part.word-1:id==='fors'?Math.floor(part.word/forsWords):
    id==='hypertree'?Math.floor(part.word/xmssWords):part.word
  const count=id==='wots'?32:id==='fors'?FORS_COUNT:id==='hypertree'?N_LAYERS:(field.end-field.start)/16
  if(id==='auth'&&count>12)return <span className="dc-count">{count} hashes</span>
  function marker(i:number){
    if(!active)return
    const n=id==='fors'?i*forsWords+part.word%forsWords:
      id==='hypertree'?i*xmssWords+part.word%xmssWords:id==='wots'?i+1:i
    const at=packetSlice(field,n)
    return {'data-offset':at.start,title:at.target?.label+' · '+byteRange(at.start,at.end)}
  }
  return <span className="dc-symbol" data-kind={id}>
    {id==='wots'&&<b data-selected={active&&selected===-1} {...marker(-1)}/>}
    {Array.from({length:count},(_,i)=><i key={i} data-selected={active&&selected===i} {...marker(i)}/>)}
  </span>
}

export function DecoderMap({fields,bytes,part,offset,choose,changed}:Props){
  const widths=fields.length===5?[14,19,13,30,24]:[15,20,29,36]
  const total=bytes.length
  const index=fields.indexOf(part.field)
  const spans=fields.map(({start,end},i)=>{
    const x=widths.slice(0,i).reduce((v,w)=>v+w,0)
    const a=1000*start/total,b=1000*end/total
    return {a,b,l:x*10,r:(x+widths[i])*10}
  })
  const center=(spans[index].l+spans[index].r)/2
  return <section className="dc-map" aria-label="Signature in byte order">
    <div className="dc-scale">
      <svg viewBox="0 0 1000 50" preserveAspectRatio="none" aria-hidden="true">
        {spans.map(({a,b,l,r},i)=><g key={fields[i].id} data-on={index===i}>
          <path d={'M'+a+' 10 C'+a+' 30 '+l+' 30 '+l+' 50 H'+r+' C'+r+' 30 '+b+' 30 '+b+' 10Z'}/>
          <rect x={a} y={0} width={Math.max(b-a,.5)} height="10"/>
        </g>)}
        <line x1={(offset+.5)/total*1000} x2={(offset+.5)/total*1000} y1="-4" y2="14"/>
      </svg>
      <input type="range" aria-label="Signature byte offset" min={0} max={total-1} value={offset}
        aria-valuetext={'Byte '+offset+' · '+fieldNames[part.field.id][0]} title="Move to any byte in the full signature"
        onChange={e=>choose(e.target.valueAsNumber)}/>
    </div>
    <div className="dc-fields" style={{gridTemplateColumns:widths.map(w=>w+'fr').join(' ')}}>
      {fields.map((f,i)=>{
        const [label,short]=fieldNames[f.id]
        return <button key={f.id} type="button" aria-pressed={index===i} aria-controls="dc-inspect"
          aria-label={label+', '+byteRange(f.start,f.end).toLowerCase()} title={label+' · '+byteRange(f.start,f.end)}
          data-changed={changed&&f.end===total} onClick={e=>{
            const el=(e.target as Element).closest<HTMLElement>('[data-offset]')
            choose(el?Number(el.dataset.offset):f.start)
          }}>
          <strong><span>{label}</span><span>{short}</span></strong>
          <span className="dc-picture" aria-hidden="true"><FieldPicture field={f} part={part} offset={offset}/></span>
          <small>{byteSize(f.end-f.start)}</small>
        </button>
      })}
    </div>
    <div className="dc-pointer" aria-hidden="true">
      <svg viewBox="0 0 1000 32" preserveAspectRatio="none" key={index}>
        <path d={'M'+center+' 0 V6 Q'+center+' 15 '+(center-10)+' 15 H28 Q18 15 18 24 V31'}/>
      </svg>
      <Icon name="down" size={16}/>
    </div>
  </section>
}
