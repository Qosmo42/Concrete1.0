import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useScene } from './DiagramPlayer.tsx'
import { useBipNames, Name } from './BipNames.tsx'
import { ShapeIcon } from './FxmssLesson.tsx'
import { Icon } from './Icons.tsx'
import { rowNames, rowSymbols, type RootName } from './KeyBytes.tsx'
import { keyTrace, type KeyFocus, type KeyLayout, type KeyRow, type KeyField } from './generationPlan.ts'
import type { FxTree, Shape } from './fxmss.ts'
import { TOP_LEAVES } from './xmss.ts'

export type KeyActions = {
  focus:KeyFocus, layout:KeyLayout, tree:FxTree, pick:(to:KeyFocus)=>void,
  visit:(to:RootName)=>void, preview:(to?:KeyFocus)=>void
}

export function watchKey(preview:KeyActions['preview']|undefined,key:KeyFocus) {
  if(!preview)return
  return {
    // Scrolling the equation into view can move a different node under
    // a stationary pointer. Only intentional mouse movement previews it.
    onPointerMove:(e:{pointerType:string})=>{if(e.pointerType==='mouse')preview(key)},
    onPointerLeave:()=>preview(),
    onFocus:(e:{target:HTMLElement})=>{if(e.target.matches(':focus-visible'))preview(key)},
    onBlur:()=>preview(),
  }
}

type Point = {x:number,y:number}
function curve(a:Point,b:Point) {
  const d = (b.x-a.x)*.52
  return `M${a.x} ${a.y} C${a.x+d} ${a.y} ${b.x-d} ${b.y} ${b.x} ${b.y}`
}

// Use the actual edges of the fields, including after a font, language or
// layout change. The copy arrows still join the same bytes on a small screen.
type Ports = Record<string,{left:Point,right:Point,top:number,bottom:number}>

// Copies bypass both hash trees. Draw just one of these four longer
// connections at a time so it never obscures the other fields.
function DirectCopy({ports,focus}:{ports:Ports,focus:KeyFocus}){
  const settings=focus==='sf_structure'
  if(!settings && focus!=='sk_seed' && focus!=='sk_prf' && focus!=='pk_seed')return null
  const source=ports[settings?'shape':'seed_'+focus]
  const end=ports['secret_'+focus].left
  const x=end.x-3
  const trees=ports.trees
  const stacked=trees.left.x<=ports.seed_sk_seed.right.x
  const lane=focus==='sk_seed'?trees.top-7:settings?trees.bottom+10:trees.left.y
  const left=trees.left.x, right=trees.right.x
  let d:string
  if(stacked){
    // Pass outside the three stages on small screens.
    const start=(source.left.x+source.right.x)/2
    d=`M${start} ${source.bottom}q0 6 -6 6H-4q-6 0 -6 6V${end.y-6}q0 6 6 6H${x}`
  }else{
    const a=source.right
    const l=(left+a.x)/2,r=(right+x)/2
    d=`M${a.x} ${a.y}C${l} ${a.y} ${l} ${lane} ${left} ${lane}H${right}C${r} ${lane} ${r} ${end.y} ${x} ${end.y}`
  }
  return <g className="kf-direct">
    <path d={d} className="kf-gap"/>
    <path d={d} strokeDasharray="4 4"/>
    <path d={d} pathLength="1" className="kf-carry"/>
    <path d={`M${x-5} ${end.y-3.5}l5 3.5-5 3.5`}/>
    {!stacked&&<text x={(left+right)/2} y={lane+4}>Copy {settings?2:16} bytes</text>}
  </g>
}
function Connections({mark,layout,shape,focus}:{mark:KeyFocus,layout:KeyLayout,shape:Shape,focus:KeyFocus}) {
  const ref=useRef<SVGSVGElement>(null)
  const [ports,set]=useState<Ports>()
  useLayoutEffect(()=>{
    const diagram=ref.current!.parentElement!
    const targets=diagram.querySelectorAll<HTMLElement>('[data-port]')
    const measure=()=>{
      const origin=diagram.getBoundingClientRect()
      const next:Ports={}
      targets.forEach(el=>{
        const {left,right,top,height}=el.getBoundingClientRect()
        const y=top-origin.top+height/2
        next[el.dataset.port!]={top:top-origin.top,bottom:top+height-origin.top,left:{x:left-origin.left,y},right:{x:right-origin.left,y}}
      })
      set(next)
    }
    const observer=new ResizeObserver(measure)
    observer.observe(diagram)
    targets.forEach(el=>observer.observe(el))
    measure()
    return ()=>observer.disconnect()
  },[])
  const path=keyTrace(layout,mark)
  function wire(a:Point,b:Point,lit:boolean,arrow=true) {
    const end=arrow?{...b,x:b.x-3}:b
    return <g data-lit={lit}>
      <path d={curve(a,end)}/>
      {arrow&&<path d={`M${end.x-5} ${end.y-3.5}l5 3.5-5 3.5`}/>}
      {lit&&<path className="kf-draw" key={mark} d={curve(a,end)} pathLength="1"/>}
    </g>
  }
  function roots(p:Ports){
    const a=p.seed_sk_seed.right, b=p.seed_pk_seed.right
    const sl=p.sl_root.left, sf=p.sf_root.left
    if(sl.x<=a.x)return null
    const width=sl.x-a.x
    const joint={x:a.x+width*.42,y:(a.y+b.y)/2}
    const fork={...joint,x:a.x+width*.56}
    const both=path.top||path.fx && mark!=='sf_structure'
    return <>
      {wire(a,joint,both && mark!=='pk_seed',false)}
      {wire(b,joint,both && mark!=='sk_seed',false)}
      {wire(joint,fork,both,false)}
      {[joint,fork].map(({x,y})=><circle key={x} cx={x} cy={y} r="2.2" data-lit={both}/>)}
      {wire(fork,sl,path.top)}
      {wire(fork,{...sf,y:sf.y-9},path.fx && mark!=='sf_structure')}
      {wire(p.shape.right,{...sf,y:sf.y+9},mark==='sf_structure'||mark==='sf_root')}
      {wire(p.sl_root.right,p.secret_sl_root.left,mark==='sl_root'||mark==='secret')}
      {wire(p.sf_root.right,p.secret_sf_root.left,mark==='sf_root'||mark==='sf_structure'||mark==='secret')}
    </>
  }
  return <svg ref={ref} className="kf-wires" width="100%" height="100%" aria-hidden="true">
    {ports && <>
      {roots(ports)}
      {focus===mark&&<DirectCopy key={focus+shape} ports={ports} focus={focus}/>}
      {layout.public.parts.map(({name})=><g key={name} className="kf-copy">
        {wire(ports['secret_'+name].right,ports['public_'+name].left,mark==='public'||mark===name||name==='sf_root'&&mark==='sf_structure')}
      </g>)}
    </>}
  </svg>
}

// The six levels nearest the XMSS leaves are folded into eight
// triangles. Each represents 64 actual leaves. FXMSS shows every node.
function TreeSketch({tree,top,active}:{tree:FxTree,top:boolean,active:boolean}){
  const {ref,width,height}=useScene()
  const even=top||tree.shape==='balanced'
  const levels=even?3:tree.rows.length-1
  const span=width-(top?34:23)
  const count=top?8:tree.proofs.length
  const rows=Array.from({length:levels+1},(_,d)=>{
    const length=top?2**d:tree.rows[d].length
    return Array.from({length},(_,i)=>{
      const leaf=top?d===levels:tree.rows[d][i].slot!==undefined
      const row=even?(i+.5)*2**(levels-d):(i===0?(count-d)/2:count-d+.5)
      const x=width-12-d/levels*span
      const y=height*row/count
      return {x,y,d,i,leaf}
    })
  })
  const r=Math.min(5.8,height/count*.35)
  return <span className="kf-sketch" ref={ref} data-port={top?'sl_root':'sf_root'}>
    <svg key={top?'xmss':tree.shape} width="100%" height="100%" aria-hidden="true">
      {rows.slice(1).map((row,level)=><g key={level} className="kf-branches"
        style={{'--delay':(levels-level-1)/levels} as CSSProperties}>
        {row.map(p=>{
          const d=curve(p,rows[level][p.i>>1])
          return <g key={p.i}><path d={d}/>{active&&<path className="kf-grow" pathLength="1" d={d}/>}</g>
        })}
      </g>)}
      {rows.flat().map(({x,y,d,i,leaf})=>
        <g key={d+'-'+i} transform={`translate(${x} ${y})`}>
          {top&&leaf?<path className="kf-fold" d={`M-19 ${-r*.94}L0 0L-19 ${r*.94}Z`}/>
            :d?<circle className={leaf?'kf-leaf':'kf-node'} r={leaf?r:r*.73}/>
            :<><circle className="kf-ring" r="10"/><circle className="kf-root" r="6.7"/></>}
        </g>)}
    </svg>
  </span>
}

const roles:Partial<Record<KeyFocus,string>>={
  sk_seed:'Chain starts',sk_prf:'For signing',pk_seed:'For hashing',
}

type Props = KeyActions & {
  mark:KeyFocus,examples:Record<Shape,FxTree>,choose:(s:Shape)=>void,tracing:boolean,clear:()=>void
}
export function KeyFlow({focus,layout,tree,pick,visit,preview:show,mark,examples,choose,tracing,clear}:Props) {
  const {bip}=useBipNames()
  const preview=tracing?undefined:show
  const trace=keyTrace(layout,mark)
  const overview=!tracing && mark==='seed'
  const part = focus==='secret'||focus==='public'?3:focus==='sl_root'||focus==='sf_root'?2:1
  function stage(n:number,title:string,go:KeyFocus,children:ReactNode) {
    return <section className={'kf-step kf-step-'+n} aria-label={title}>
      <button className="kf-heading" aria-current={part===n?'step':undefined} aria-controls="kf-calculation" onClick={()=>pick(go)}>
        <span>{n}</span>{title}
      </button>
      <div className="kf-content" data-port={n===2?'trees':undefined}>{children}</div>
    </section>
  }
  function label(row:KeyRow) {
    return <button className="kf-label" aria-controls="kf-calculation" onClick={()=>pick(row)} aria-pressed={focus===row} {...watchKey(preview,row)}
      aria-label={`Inspect ${rowNames[row].toLowerCase()}, ${rowSymbols[row]}, ${layout[row].bytes} bytes`}>
      <b>{rowNames[row]}</b><small>{layout[row].bytes} B</small>
    </button>
  }
  function field(row:KeyRow,f:KeyField) {
    const {name,label,start,end}=f
    const input=row==='seed'
    const hit=input ? trace.input(name) : !overview && trace.copy(name)
    const showRange=focus===name || (tracing && focus==='seed')
    const comparing=focus==='sf_structure' && (name==='sf_structure'||name==='sf_root')
    return <button key={name} data-port={row+'_'+name} className="kf-field"
      aria-pressed={focus===name} data-hit={hit} aria-controls="kf-calculation" onClick={()=>pick(name)} {...watchKey(preview,name)}
      aria-label={`${rowNames[row]}, ${label}, ${name}, bytes ${start} to ${end-1}`}>
      <Name label={label} symbol={name} bip={bip}/>
      {input?<>{showRange&&<small>{start}–{end-1}</small>}<span>{roles[name]}</span></>
        :comparing?<code className="kf-changed" key={f.value}>{name==='sf_structure'?f.value.slice(0,2)+' '+f.value.slice(2):f.value.slice(0,8)+'…'}</code>
        :focus===name?<small className="kf-offset">Bytes {start}–{end-1}</small>
        :focus===row&&<span className="kf-ticks" aria-hidden="true">
          {Array.from({length:end-start},(_,i)=><i key={i}/>)}
        </span>}
    </button>
  }
  function build(top:boolean) {
    const name=top?'sl_root':'sf_root'
    const active=top?trace.top:trace.fx
    const title=top?'Top XMSS':'FXMSS'
    const leaves=top?TOP_LEAVES:tree.proofs.length
    const path=top?'Stateless':'Stateful'
    return <div className="kf-tree" data-lit={active}>
      <button className="kf-open" data-root={name} onClick={()=>visit(name)} {...watchKey(preview,name)}
        aria-label={top?`Stateless, explore the top XMSS tree, ${leaves} WOTS-TW leaves`:
          `Stateful, explore the ${tree.shape} FXMSS tree, ${leaves} WOTS+C leaves`}>
        <span className="kf-tree-name"><b>{path}</b><span>{title} <Icon name="inspect" size={14}/></span></span>
        <TreeSketch tree={tree} top={top} active={active}/>
      </button>
      <button className="kf-out" data-plain={!bip} aria-controls="kf-calculation" aria-pressed={focus===name} {...watchKey(preview,name)} onClick={()=>pick(name)}
        aria-label={`Inspect the ${path.toLowerCase()} root, ${name}, ${leaves} leaves`}>
        <span>{leaves} leaves</span>
        <Name bip={bip} symbol={name} label={path+' root'}/>
      </button>
    </div>
  }
  return <div className="kf-flow" role="group" aria-label="How SHRINCS makes a key pair"
    data-overview={overview} data-tracing={tracing} onClick={e=>{if(!(e.target as Element).closest('button'))clear()}}>
    <Connections mark={mark} layout={layout} shape={tree.shape} focus={focus}/>
    {stage(1,'Split one seed','seed',<>
      {label('seed')}
      <div className="kf-stack kf-seed" data-lit={mark==='seed'}>
        {layout.seed.parts.map(f=>field('seed',f))}
      </div>
      <button className="kf-label kf-settings" aria-controls="kf-calculation" aria-pressed={focus==='sf_structure'} onClick={()=>pick('sf_structure')}
        {...watchKey(preview,'sf_structure')} aria-label="FXMSS shape and depth, sf_structure, 2 bytes">
        <b>FXMSS shape</b>
        {(mark==='sf_structure'||mark==='sf_root')&&<small>Depth {tree.rows.length-1}</small>}
      </button>
      <div className="kf-options" data-port="shape" data-hit={trace.input('sf_structure')} role="group" aria-label="FXMSS tree shape">
        {(['balanced','unbalanced'] as const).map(s=><button key={s} onClick={()=>choose(s)} aria-pressed={s===tree.shape}
          aria-label={s==='balanced'?'Balanced':'Unbalanced'} aria-description={'Depth '+(examples[s].rows.length-1)} {...watchKey(preview,'sf_structure')}>
          <ShapeIcon shape={s}/>{s==='balanced'?'Balanced':'Unbalanced'}
        </button>)}
      </div>
    </>)}
    {stage(2,'Build two roots','sl_root',<>{build(true)}{build(false)}</>)}
    {stage(3,'Form a key pair','public',<>
      {(['secret','public'] as const).map(row=><div key={row} className={'kf-key kf-'+row}>
        {label(row)}
        <div className="kf-stack" data-lit={mark===row}>{layout[row].parts.map(f=>field(row,f))}</div>
      </div>)}
    </>)}
  </div>
}
