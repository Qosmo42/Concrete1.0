import { useRef, type KeyboardEvent } from 'react'
import { Icon } from './Icons.tsx'
import type { Cue } from './addressGuide.ts'
import type { Destination } from './digest.ts'
import type { Location } from './hashLesson.ts'
import type { SigningExamples } from './signing.ts'
import { Branch } from './AddressBranch.tsx'
import { fxSketch } from './fxSketch.ts'
import { keyPosition } from './fxmss.ts'
import { LEAVES } from './merkle.ts'

type Control = { at:Location, go:(at:Location,operand?:number|null)=>void, cue?:Cue, code?:number, fieldValue?:string }
export type GraphProps = Control & { samples:SigningExamples, fixed?:Location, split:(to?:Destination)=>void }
const numbers=(n:number)=>Array.from({length:n},(_,i)=>i)
const point=(x:number,y:number)=>({left:x+'%',top:y+'%'})
const curve=(x:number,y:number,endX:number,endY:number)=>{
  const mid=(x+endX)/2
  return 'M'+x+' '+y+' C'+mid+' '+y+' '+mid+' '+endY+' '+endX+' '+endY
}
function Chains({at,go,count,fixed,cue,code}:{count:number,fixed?:Location}&Control){
  const matrix=useRef<HTMLDivElement>(null)
  const visible=count===32?4:5
  const last=Math.ceil(count/visible)-1
  const page=Math.floor(at.chain/visible)
  const first=page*visible
  const cursor=cue==='Source'&&fixed?fixed:at
  const showStep=cue==='Step'||cue==='Source'
  const input=cursor.position-1
  const focus=showStep?input:at.position
  const here=cursor.scene===at.scene&&cursor.slot===at.slot&&cursor.layer===at.layer&&cursor.chain>=first&&cursor.chain<first+visible
  const track=at.node==='chain'&&here&&focus>=0&&(showStep||cue==='Type'||cue==='Start'||cue==='Output')
  const x=5+(focus+.5)*95/16, y=12.5+(cursor.chain-first+.5)*75/visible
  const select=(chain:number,position=at.position)=>go({...at,node:'chain',chain,position})
  function move(e:KeyboardEvent,chain:number,position:number){
    switch(e.key){
      case 'ArrowUp': chain--;break
      case 'ArrowDown': chain++;break
      case 'ArrowLeft': position--;break
      case 'ArrowRight': position++;break
      case 'Home': position=0;break
      case 'End': position=15;break
      default: return
    }
    e.preventDefault()
    if(position<0||position>15||chain<0||chain>=count) return
    select(chain,position)
    requestAnimationFrame(()=>matrix.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus({preventScroll:true}))
  }
  return <div className="ah-chain">
    <div className="ah-toolbar">
      <div className="ah-changer">
        <button aria-label="Previous chains" disabled={page===0} onClick={()=>select((page-1)*visible)}><Icon name="left" size={15}/></button>
        <label className="ah-select">
          Chains {first}–{first+visible-1} <Icon name="down" size={14}/>
          <select aria-label="Choose a chain" value={at.chain} onChange={e=>select(Number(e.target.value))}>
            {numbers(count).map(i=><option key={i} value={i}>Chain {i}{i>=32?' · checksum':''}</option>)}
          </select>
        </label>
        <button aria-label="Next chains" disabled={page===last} onClick={()=>select((page+1)*visible)}><Icon name="right" size={15}/></button>
      </div>
      <span className="ah-steps">
        {at.node==='chain'&&cue==='Type'?<>Type {code}<span>→</span><code>{at.position?'F':'PRF'}</code></>:
         at.node==='chain'&&cue==='Chain'?<>Row <code>{at.chain}</code> · {count} chains</>:
         at.node==='chain'&&cue==='Source'&&here?<>Input <code>value[{input}]</code></>:
         <>{count} chains</>}
      </span>
    </div>
    <div className="ah-matrix" style={{gridTemplateRows:'repeat('+visible+','+75/visible+'%)'}}
      role="group" aria-label="Chain positions. Use arrow keys to move between nodes." ref={matrix}>
      {track&&<svg className="ah-track" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={'M'+x+' 11 V'+y}/>
      </svg>}
      <div className="ah-row ah-axis" aria-hidden="true"><span>#</span>
        {numbers(16).map(i=><span key={i} data-track={track&&i===focus} data-pair={cue==='Step'&&i===input}
          className={at.node==='chain'&&i===at.position?'ah-ink':''}>{i}</span>)}
      </div>
      {numbers(visible).map(r=>{
        const chain=r+first, on=at.node==='chain'&&chain===at.chain
        const source=fixed??at
        const rowInput=source.node==='chain'&&source.scene===at.scene&&source.chain===chain
          &&source.slot===at.slot&&source.layer===at.layer
        return <div key={chain} className="ah-row" data-on={on}>
          <span aria-hidden="true">{chain}</span>
          {numbers(16).map(position=>{
            const active=on&&position===at.position
            const label='Chain '+chain+', position '+position+' · '+(position?'F':'PRF')
            return <button key={position} aria-label={label} aria-pressed={active} title={label}
              tabIndex={chain===at.chain&&position===at.position?0:-1}
              onKeyDown={e=>move(e,chain,position)} onClick={()=>select(chain,position)}
              data-past={!fixed&&at.chain===chain&&(at.node!=='chain'||position<at.position)}
              data-input={rowInput&&position===source.position-1} data-mark={track&&chain===cursor.chain&&position===focus} data-fixed={!!fixed} data-tip={at.node==='tips'&&position===15}
              data-word={cue==='Bundle'&&chain===at.chain&&position===15}>
              <span>{position===0?'PRF':active?'F':''}</span>
            </button>
          })}
        </div>
      })}
      <div className="ah-chain-direction" aria-hidden="true">
        <span>PRF</span><i/><span>F × 15</span><i/><span>Tip</span>
      </div>
    </div>
  </div>
}

function Compress({at,go,count,cue,code}:Control & { count:number }){
  const sf=at.scene==='wots-c'
  const name=sf?'T_sf':'T_sl'
  const rows=sf?4:5
  return <div className="ah-compress">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {numbers(rows).map(i=><path key={i} data-follow={i===at.chain%rows} className={i===at.chain%rows&&(cue==='Bundle'||at.node==='chain'&&at.position===15)?'ah-edge':at.node!=='chain'?'ah-path':''} d={curve(0,14.5+(i+.5)*75/rows,55,52)}/>)}
    </svg>
    <button aria-pressed={at.node==='tips'} className="ah-box" onClick={()=>go({...at,node:'tips'})}
      aria-label={name+' · Hash all '+count+' tips'}>{name}</button>
    <span>{cue==='Type'&&at.node==='tips'?'Type '+code:count+' tips'}</span>
  </div>
}

// The chain bundle expands one leaf at a time. The adjacent small tree
// includes every node, so the reader can change the FXMSS leaf directly.
function FxTree({at,go,cue,code}:Control){
  const sketch=fxSketch(at.shape,at.slot)
  const {balanced,height,depth}=sketch
  const step=at.node==='parent'?at.height:0
  const here=sketch.path[step]
  const axis=cue==='Height'||cue==='Depth'
  // PRF uses the depth of the entire tree, even for a shallow key.
  const level=cue==='Depth'?height:here.depth
  const rows=sketch.rows.map(row=>row.map(n=>({
    ...n,
    x:balanced?92-n.depth*23:n.slot!==undefined?18:91-9*n.depth,
    y:balanced?n.x*100:(n.slot!==undefined?n.slot+.5:n.depth+1)*100/LEAVES,
  })))
  const leaf=rows[depth][sketch.path[0].index]
  const parentInput=(d:number,i:number)=>step>0&&d===here.depth+1&&(i>>1)===here.index
  const operand=(i:number)=>cue==='Left'?i%2===0:cue==='Right'?i%2===1:false
  return <div className="ah-tree" data-shape={at.shape}>
    {axis&&balanced?<div className="ah-toolbar ah-levels" aria-label={'FXMSS '+cue}>
      <span>{cue}</span>
      {rows.map(([n],d)=><span key={d} data-now={d===level} style={{left:n.x+'%'}}>{cue==='Depth'?d:255-d}</span>)}
    </div>:<div className="ah-toolbar">
      {cue==='Index'?<><span>Index <b>{here.index}</b></span><span className="ah-root-title">Height {255-here.depth}</span></>:
        cue==='Shape'?<span>{balanced?'Balanced':'Unbalanced'} · 8 leaves</span>:
        cue==='Depth'?<><span>Tree depth <b>{height}</b></span><span>Leaf depth {depth}</span></>:
        cue==='Height'?<><span>Height <b>{255-here.depth}</b></span><span>Index {here.index}</span></>:
        cue==='Type'&&at.node==='parent'?<span>Type {code} → <b>H</b></span>:
        <><span>FXMSS · Leaf {at.slot}</span><span className="ah-root-title">{balanced?'8 leaves':'Unbalanced'}</span></>}
    </div>}
    <div className="ah-tree-body" role="group" aria-label="FXMSS leaves and parents">
      {axis&&balanced&&<div className="ah-level-band" style={{left:rows[level][0].x+'%'}} aria-hidden="true"/>}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="ah-join ah-wide-wire" d={curve(-19.3,52,leaf.x,leaf.y)}/>
        <path className="ah-join ah-phone-wire" d={curve(-11.25,52,leaf.x,leaf.y)}/>
        {rows.slice(1).map(row=>row.map(({depth:d,index,x,y,on})=>{
          const parent=rows[d-1][index>>1]
          const pair=parentInput(d,index)
          const input=pair&&(cue!=='Left'&&cue!=='Right'||operand(index))
          const longest=!balanced&&cue==='Depth'&&(index===0||d===height)
          return <path key={d+'-'+index} data-pair={pair} className={input||longest?'ah-edge':on?d>here.depth?'ah-path':'ah-later':''} d={curve(x,y,parent.x,parent.y)}/>
        }))}
      </svg>
      {rows.flat().map(({x,y,depth:d,index,on,slot})=>{
        const active=on&&d===here.depth&&(at.node==='parent'||at.node==='tips')
        const input=parentInput(d,index)
        const indexed=cue==='Index'&&d===level
        const mark=(axis||indexed)&&d===level&&(on||cue==='Depth'&&!balanced)||input&&operand(index)
        const label=slot===undefined?'H · FXMSS '+(d===0?'root':'parent at height '+(255-d)+', index '+index):'FXMSS leaf '+slot
        const select=()=>{
          const next=slot??(on?at.slot:balanced?index<<(height-d):d)
          const h=keyPosition(at.shape,next).depth-d
          go({...at,slot:next,node:h?'parent':'tips',height:h||1})
        }
        return <button key={d+'-'+index} className={'ah-round'+(d===0?' ah-root':'')} style={point(x,y)}
          data-input={input} data-path={on&&d>=here.depth} data-later={on&&d<here.depth} data-mark={mark} data-level={axis&&d===level} data-index={indexed}
          aria-pressed={active} title={label} aria-label={label} onClick={select}>
          {indexed?index:slot??'H'}
        </button>
      })}
      <span className="ah-caption" style={{left:rows[0][0].x+'%',top:'calc('+rows[0][0].y+'% '+(balanced?'+ 32px':'- 25px')+')'}}>Root</span>
    </div>
  </div>
}

export function AddressGraph(props:GraphProps & {open:boolean,expand:(open:boolean)=>void}){
  const {at,go,cue,fieldValue,open,expand}=props
  const sf=at.scene==='wots-c'
  const count=sf?32:35
  const expanded=open||at.node==='parent'
  const tree=sf?'FXMSS':'XMSS'
  const leaf=sf?at.slot:props.samples.stateless.data.original.proof.layers[at.layer].key
  return <section id="ah-graph" className="ah-graph" data-cue={cue} data-node={at.node} aria-label="Select a hash operation">
    {at.scene==='fors'?<Branch {...props}/>:
      <div className={'ah-overview'+(sf?'':' ah-tw')} data-open={expanded}>
        <Chains {...props} count={count}/>
        <Compress {...props} count={count}/>
        <button className="ah-tree-toggle" aria-expanded={expanded}
          aria-label={(expanded?'Hide ':'Show ')+tree+' tree'} onClick={()=>{
            if(at.node==='parent')go({...at,node:'tips'})
            expand(!expanded)
          }}>
          <span>{cue==='Height'?'Height '+fieldValue:cue==='Depth'?'Depth '+fieldValue:cue==='Shape'?(at.shape==='balanced'?'Balanced':'Unbalanced'):
            cue==='Layer'?'Layer '+fieldValue:cue==='Tree'?'Tree '+fieldValue:tree} · Leaf {leaf}</span><Icon name={expanded?'minus':'plus'} size={16}/>
        </button>
        {sf?<FxTree {...props}/>:<Branch {...props}/>}
      </div>}
  </section>
}
