import { useBlockTracing } from './BlockFocus.tsx'
import { useVerification } from './VerificationNavigation.ts'
import { useSigningNavigation } from './SigningNavigation.ts'
import { useState, type CSSProperties } from 'react'
import { useScene } from './DiagramPlayer.tsx'
import { Icon } from './Icons.tsx'
import { hex } from './wots.ts'
import { FORS_HEIGHT, type Forest, type ForsTree } from './fors.ts'
import { connect, forestLayout, type Column, type ForestLayout, type Point } from './forestLayout.ts'

export const prefix = (v:Uint8Array)=>hex(v).slice(0,8)+'…'
export const loc = (p:Point)=>({left:p.x,top:p.y})
const stagger = (n:number)=>({'--lag':n*.058} as CSSProperties)

// A stroke and its travelling point share both geometry and time.
export function Draw({d,current,className=''}:{d:string,current:boolean,className?:string}) {
  return <g className={'fs-flow '+className+(current?' moving':'')}>
    <path d={d} pathLength="1"/>
    {current && <circle r={3.3} style={{offsetPath:`path("${d}")`}}/>}
  </g>
}

function Crown({tree,column,layout,stage,focus,changed,preview}:{
  tree:ForsTree,column:Column,layout:ForestLayout,stage:number,focus:boolean,changed:boolean,preview:boolean
}) {
  const {at,tip,head,start} = column
  const {sideways,pitch} = layout
  const edges:string[] = [], groups:string[] = []
  const nodes:Point[] = []
  const route:Point[] = [head]
  const compact = sideways || pitch<79
  for (let d=1;d<=2;d++) {
    const count=2**d
    const chosen=tree.position>>(FORS_HEIGHT-d)
    for(let i=0;i<count;i++) {
      const p = at((i+.5)/count,d*.335)
      const parent = at(((i>>1)+.5)*2/count,(d-1)*.335)
      if (i===chosen) route.push(p)
      edges.push(connect(p,parent,sideways,.17))
      if (d===2) {
        const l=at((i+.07)/count,1),r=at((i+.93)/count,1)
        groups.push(`M${l.x} ${l.y} L${p.x} ${p.y} ${r.x} ${r.y}Z`)
      } else nodes.push(p)
    }
  }
  const line = [tip,...route.reverse()]
  const path = line.slice(1).map((p,i)=>{
    const segment = connect(line[i],p,sideways,.17)
    return i ? segment.slice(segment.indexOf('C')) : segment
  }).join(' ')
  const lead = connect(start,tip,sideways,0)
  const r = sideways ? 9.8 : compact ? 11 : 13.5
  const leafSize = sideways?6:9
  return <g style={stagger(tree.number)} data-preview={preview} className={'fs-tree'+(focus?' focus':'')+(changed?' changed':'')}>
    <g className="fs-branches">
      <path d={edges.join(' ')} className="fs-limbs"/>
      <path d={groups.join(' ')} className="fs-groups"/>
      {!sideways && nodes.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={compact?1.9:2.4} className="fs-fork"/>)}
      <path d={path} className="fs-route"/>
      <path d={lead} className="fs-index-line"/>
      {(stage===1 || stage>=3) && <Draw d={lead} current={stage===1 || stage===3} className="fs-pick"/>}
      {stage>=2 && <rect x={start.x-4.5} y={start.y-4} rx={1.5} width="9" height="8" className="fs-secret"/>}
      {stage>=4 && <Draw d={path} current={stage===4} className="fs-ascend"/>}
      <rect x={tip.x-leafSize/2} y={tip.y-leafSize/2} width={leafSize} height={leafSize} rx={1.25}
        className={'fs-tip'+(stage>=3?' computed':'')}/>
    </g>
    {focus && <circle cx={head.x} cy={head.y} r={r+3.4} className="fs-ring"/>}
    <circle className={'fs-root'+(stage>=4?' found':'')} cx={head.x} cy={head.y} r={r}/>
    <text x={head.x} y={head.y+4} className="fs-no">{tree.number}</text>
  </g>
}

type Props = {
  forest:Forest, stage:number, selected:number, collecting?:boolean, changed?:number|null, joined?:boolean, frozen?:boolean,
  choose:(n:number)=>void,zoom:(n:number)=>void,aggregate:()=>void,digest:()=>void,compare?:()=>void,
}

export function ForestView({forest,stage,selected,changed=null,choose,zoom,aggregate,digest,compare,joined=false,frozen=false,collecting=false}:Props) {
  const verification=useVerification()
  const signing=useSigningNavigation()??verification
  const scene = useScene()
  const layout = forestLayout(scene,joined)
  const {sideways,hub,span,root} = layout
  const {width:w,height:h} = scene
  const [hover,setHover] = useState<number|null>(null)
  const tracing = useBlockTracing()
  const active = tracing ? selected : hover ?? selected
  const columns = forest.trees.map(t=>layout.column(t.number,t.position))
  const x=sideways && !joined ? Math.min(w*.35,102) : w/2
  const y=joined ? 1 : 25
  const top = sideways
    ? `M${hub.x} ${hub.y-21} V${y+22} Q${hub.x} ${y+10} ${hub.x-12} ${y+10} H${x+11} q-11 0 -11 -10`
    : `M${x} ${hub.y-17} V${y}`
  const editing = changed!==null
  return <div ref={scene.ref} className={'fs-scene fs-forest'+(sideways?' sideways':'')+(editing?' edited':'')+
      (joined?' fs-attached':'')+(frozen?' fs-complete':'')}
    data-collect={stage===5||collecting||undefined} data-stage={stage} role="group" aria-label="Ten FORS trees, one selected leaf per tree">
    <p className="sr-only">The diagram groups 8,192 leaves into four triangles in each tree. The number in a circle identifies the tree. Select a leaf number to see its digest bits, or open the branches to follow a proof.</p>
    <svg width="100%" height="100%" className="fs-svg" aria-hidden="true">
      <defs><pattern id="fs-signed" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <rect width="4" height="4" fill="var(--paper)"/><path d="M2 0v4" stroke="var(--accent)" strokeWidth="1.6"/>
      </pattern></defs>
      <path d={top} className="fs-stem"/>
      {stage===5 && <Draw d={top} current className="fs-publish"/>}
      <path className="fs-head" d={`M${x-3.4} ${y+4} l3.4 -4 3.4 4`}/>
      {columns.map(({head,end},i)=>{
        // Leave the top rim vertically, keeping the outer lines clear
        // of adjacent roots when the forest sits under the hypertree.
        const start=joined && !sideways ? {x:head.x,y:head.y-(layout.pitch<79?10:12)} : head
        const d=connect(start,end,sideways,0)
        return <g key={i} data-preview={hover===i} className={'fs-stream'+(active===i?' focus':'')+(changed===i?' changed':'')}>
          <path className="fs-stem" d={d}/>
          {stage===5 && <Draw d={d} current className="fs-collect"/>}
        </g>
      })}
      {forest.trees.map((t,i)=><Crown key={i} tree={t} layout={layout} column={columns[i]}
        stage={stage} preview={hover===i} focus={active===i} changed={i===changed}/>)}
    </svg>
    {!joined && <>
    <button className="fs-pk" aria-label="Inspect the FORS public key" onClick={aggregate} aria-controls="calculation-panel">
      {sideways?'FORS key':'FORS public key'} <code>{prefix(forest.publicKey)}</code><Icon name="plus" size={13}/>
    </button>
    {editing ? <button className="fs-onward fs-compare" onClick={compare} aria-controls="calculation-panel">Compare keys <Icon name="plus" size={14}/></button>
      : <a className="fs-onward" href={signing?.hypertree??'#hypertree'}>Hypertree <span>→</span></a>}
    </>}
    <button className="fs-merge" style={loc(hub)} onClick={aggregate} aria-controls="calculation-panel"
      title="Hash all ten roots in order" aria-label="Combine ten roots with T_k">
      <i>T<sub>k</sub></i> {!sideways && <>10 roots <Icon name="inspect" size={13}/></>}
    </button>
    {sideways && <div className="fs-headings">
      <button onClick={digest} aria-controls="calculation-panel" title="Message digest">10 × 13 bits <Icon name="plus" size={10}/></button>
      <span aria-hidden="true" style={{left:root}}>Tree</span>
    </div>}
    {forest.trees.map((t,i)=>{
      const {center,bounds,tip}=columns[i]
      const edited = i===changed
      const bitLabel = 'Bits '+(i*FORS_HEIGHT)+'–'+((i+1)*FORS_HEIGHT-1)
      return <div style={stagger(i)} className={'fs-lane'+(i===active?' focus':'')+(edited?' changed':'')} key={i}
        onFocus={e=>{if(e.target.matches(':focus-visible')) setHover(i)}} onBlur={()=>setHover(null)}
        onPointerEnter={e=>{if(e.pointerType==='mouse') setHover(i)}} onPointerLeave={()=>setHover(null)}>
        <button className="fs-open" style={bounds} onClick={()=>{setHover(null);zoom(i)}}
          title={`Inspect tree ${i}, leaf ${t.position}`}
          aria-label={`Open tree ${i}, leaf ${t.position}`}/>
        <button className="fs-tip-hit" tabIndex={-1} style={loc(tip)} onClick={()=>choose(i)}
          aria-label={'Show digest bits for tree '+i+', leaf '+t.position} title={bitLabel+' · leaf '+t.position}/>
        <button className="fs-group" title={'Show '+bitLabel.toLowerCase()} style={sideways ? {top:center,left:0,width:root-span-16,height:layout.pitch-1}
          : {left:center,top:h-70,width:layout.pitch-3}}
          aria-label={`Select tree ${i}, leaf ${t.position}, ${bitLabel}`}
          aria-pressed={selected===i} onClick={()=>choose(i)}>
          <span className="fs-choice">Leaf {t.position}</span>
        </button>
      </div>
    })}
    {!sideways && <button className="fs-origin" onClick={digest} aria-controls="calculation-panel">
      Message digest <span>10 × 13 bits</span> <Icon name="plus" size={13}/>
    </button>}
  </div>
}
