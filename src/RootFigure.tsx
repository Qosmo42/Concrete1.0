import { Fragment, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from './Icons.tsx'
import { useBipNames } from './BipNames.tsx'
import { ShapeIcon } from './FxmssLesson.tsx'
import { TIP } from './proofSteps.ts'
import { rootDiagram, type RootPath, type RootNode } from './rootPath.ts'
import type { Shape } from './fxmss.ts'
import { leafRange, XMSS_HEIGHT } from './xmss.ts'

type Props={
  path:RootPath, frame:number, chain:number, topic?:number,
  expanded:boolean, expand:(expanded:boolean)=>void, choose:(shape:Shape)=>void,
  inspect:(frame:number,chain?:number,topic?:number)=>void,
  select:(leaf:number,depth?:number)=>void,
  assemble:()=>void, tracing:boolean, clear:()=>void
}
const positions=Array.from({length:TIP+1},(_,i)=>i)
const inputs=[
  ['sk_seed','Secret seed',2],
  ['pk_seed','Public seed',0],
  ['ADRS','Chain address',1],
] as const

function curve(x:number,y:number,u:number,v:number){
  const dx=(u-x)*.52
  return `M${x} ${y}C${x+dx} ${y} ${u-dx} ${v} ${u} ${v}`
}

type Pin={left:number,right:number,y:number}
type Wire={d:string,part:number,at?:number,head?:string}

// The starts and tips fan out to the real rows even when all 35 are
// visible. Measure the ports so font changes never detach the wires.
function Wires({chain,topic,part,rows,slot,shape}:{
  chain:number,topic?:number,part:number,rows:number[],slot:number,shape:Shape
}){
  const svg=useRef<SVGSVGElement>(null)
  const [paths,draw]=useState<Wire[]>([])
  useLayoutEffect(()=>{
    const host=svg.current!.parentElement!
    const pins=host.querySelectorAll<HTMLElement>('[data-pin]')
    function measure(){
      const base=host.getBoundingClientRect()
      const at:Record<string,Pin>={}
      for(const port of pins){
        const r=port.getBoundingClientRect()
        at[port.dataset.pin!]={left:r.left-base.left,right:r.right-base.left,y:r.top-base.top+r.height/2}
      }
      const wires:Wire[]=[]
      function link(from:Pin,to:Pin,part:number,at?:number,arrow=false){
        const end=to.left-(arrow?3:0)
        wires.push({part,at,d:curve(from.right,from.y,end,to.y),
          head:arrow?`M${end-5} ${to.y-3.5}l5 3.5-5 3.5`:undefined})
      }
      for(const [id,,n] of inputs)link(at[id],at.prf,1,n)
      const rowPins=rows.map(n=>at['row'+n])
      // When the steps stack, take the bundle around the outside of
      // the headings, turning only in the gap between the two stages.
      function join(part:number,from:Pin[],to:Pin[]){
        let left=from[0],right=to[0]
        const wrap=left.right>=right.left
        if(wrap){
          const prev=host.querySelector('.rt-part-'+(part-1))!.getBoundingClientRect()
          const next=host.querySelector('.rt-part-'+part)!.getBoundingClientRect()
          const mid=(prev.bottom+next.top)/2-base.top
          const edge=base.width-1
          const center=(a:Pin[])=>(a[0].y+a[a.length-1].y)/2
          left={left:edge,right:edge,y:center(from)}
          right={left:1,right:1,y:center(to)}
          wires.push({part,d:`M${edge} ${left.y}V${mid-7}q0 7-7 7H8q-7 0-7 7V${right.y}`})
        }
        if(from.length>1||wrap)from.forEach((pin,i)=>link(pin,wrap?left:right,part,from.length>1?rows[i]:undefined))
        if(to.length>1||wrap)to.forEach((pin,i)=>link(wrap?right:left,pin,part,to.length>1?rows[i]:undefined,part===4))
        if(!wrap&&from.length===1&&to.length===1)link(left,right,part,undefined,true)
      }
      join(2,[at.prf],rowPins)
      join(3,rowPins,[at.compress])
      join(4,[at.compress],[at.leaf])
      draw(wires)
    }
    const observer=new ResizeObserver(measure)
    observer.observe(host)
    for(const el of pins)observer.observe(el)
    measure()
    return ()=>observer.disconnect()
  },[rows,slot,shape])
  return <svg ref={svg} className="rt-wires" width="100%" height="100%" aria-hidden="true">
    {paths.map(({d,part:p,at,head},i)=>{
      const row=at===undefined||at===chain
      const lit=(p===1 && part===1 && (topic===undefined||at===topic))
        || (p===2 && part<=2 && row)
        || (p===3 && (part===3||part<=2&&row))
        || p===4
      return <g key={i} data-lit={lit} data-bundle={p===3}>
        <path d={d}/>
        {head&&<path d={head}/>}
        {lit&&<path className="rt-travel" key={part+'-'+chain+'-'+slot} d={d} pathLength="1"/>}
      </g>
    })}
  </svg>
}

function Starts({path,chain,frame,topic,inspect}:Props) {
  const {bip}=useBipNames()
  const start=frame<=path.steps.first
  return <div className="rt-start">
    <div className="rt-inputs" data-plain={!bip}>
      {inputs.map(([name,plain,index])=>
        <button key={name} data-pin={name} aria-pressed={start&&topic===index}
          data-related={start ? topic===undefined||topic===index : topic===0&&index===0}
          aria-label={plain+', '+name+', PRF input'} aria-controls="calculation-panel"
          onClick={()=>inspect(path.steps.first,chain,index)}>
          <span>{bip?name:plain}</span>
          <small>{bip?plain:name}</small>
        </button>)}
    </div>
    <button className="rt-gate" data-pin="prf" aria-pressed={start&&topic===undefined}
      aria-label={`PRF, derive the start of chain ${chain}`} aria-controls="calculation-panel"
      onClick={()=>inspect(path.steps.first)}>PRF<small>{path.chains} calls</small></button>
  </div>
}

function Chains({rows,path,chain,frame,inspect,expanded,expand}:Props & {rows:number[]}) {
  const {steps,chains:n}=path
  const pos=Math.max(0,Math.min(TIP,frame-steps.first))
  const ref=useRef<HTMLDivElement>(null)
  function move(e:KeyboardEvent<HTMLButtonElement>,i:number,j:number){
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    let c=i,p=j
    switch(e.key){
      case 'ArrowLeft':p--;break
      case 'ArrowRight':p++;break
      case 'ArrowUp':c--;break
      case 'ArrowDown':c++;break
      case 'Home':p=0;break
      case 'End':p=TIP;break
      case 'Enter':
        e.preventDefault()
        document.querySelector<HTMLElement>('.rt-calculation h2')?.focus()
        return
      case 'Escape':
        if(!expanded)return
        e.preventDefault()
        expand(false)
        return
      default:return
    }
    e.preventDefault()
    if(c<0||c>=n||p<0||p>TIP)return
    inspect(steps.first+p,c)
    requestAnimationFrame(()=>ref.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({preventScroll:true}))
  }
  return <div className="rt-matrix" ref={ref} role="group" aria-label={`${n} ${path.scheme} chains, positions 0 to 15`}>
    <span className="sr-only" id="rt-instructions">Use the arrow keys to change position or chain. Enter focuses the equation.</span>
    <div className="rt-index" aria-hidden="true">
      <span>#</span>{positions.map(p=><span key={p} data-on={p===pos&&frame<=steps.tips}>{p}</span>)}
    </div>
    {rows.map((c,index)=>{
      const gap=c-(rows[index-1]??-1)-1
      const tracing=chain===c&&frame<=steps.tips
      return <Fragment key={c}>
        {gap>0&&<div className="rt-skipped" aria-hidden="true">···</div>}
        <div className="rt-row" data-pin={'row'+c} data-trace={tracing}>
          <span aria-hidden="true">{c}</span>
          {positions.map(p=>{
            const on=c===chain&&p===pos
            const label=`Chain ${c}, position ${p}`+(p===0?', PRF':p===TIP?', F, tip':', F')
            return <button key={p} type="button" tabIndex={on?0:-1} aria-pressed={tracing&&p===pos}
              aria-label={label} title={label} aria-controls="calculation-panel" aria-describedby={on?'rt-instructions':undefined}
              data-input={tracing&&p===pos-1} data-tip={frame===steps.leaf&&p===TIP}
              onClick={()=>inspect(steps.first+p,c)} onKeyDown={e=>move(e,c,p)}><i/></button>
          })}
        </div>
      </Fragment>
    })}
  </div>
}

type GroupPreview={path:RootPath,node:RootNode}
function Tree({path,select,frame,preview,group}:Props & {
  preview:(group?:GroupPreview)=>void,group?:RootNode
}) {
  const {slot,depth,steps,top}=path
  const nodes=useMemo(()=>rootDiagram(path),[path])
  const at=frame>steps.leaf?steps.end-frame:-1
  const x=(node:RootNode)=>node.x*100
  const y=(node:RootNode)=>node.y*100
  const chosen=(node:RootNode)=>node.active&&(node.slot===undefined?node.depth===at:frame===steps.leaf)
  const pair=nodes.find(chosen)?.children
  return <div className="rt-tree" role="group" aria-label={path.name+' tree, '+path.leaves+' leaves'}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {nodes.map(node=>{
        const u=x(node),v=y(node)
        if(node.folded){
          const w=Math.min(8,u*.65)
          return <g key={node.index+'-'+node.depth} data-pair={node===group||pair?.includes(node)}>
            <path className="rt-fold" d={`M0 ${v-2.1}L${w} ${v}L0 ${v+2.1}Z`}/>
            <path className="rt-stem" d={`M${w} ${v}H${u}`}/>
          </g>
        }
        return node.children?.map(child=>{
          const d=curve(x(child),y(child),u,v)
          return <g key={child.depth+'-'+child.index} data-lit={child.active} data-focus={chosen(node)}>
            <path d={d}/>
            {chosen(node)&&<path key={slot+'-'+frame} className="rt-travel" pathLength="1" d={d}/>}
          </g>
        })
      })}
    </svg>
    {nodes.map(node=>{
      const root=node.depth===0
      const leaf=node.slot!==undefined
      const label=leaf?`Leaf ${node.slot}, hash ${path.chains} tips`
        :root?`H, ${path.root}, ${top?'stateless':'stateful'} root`
        :top?'H, leaves '+leafRange(XMSS_HEIGHT-node.depth,node.index)
        :`H, height ${255-node.depth}, index ${node.index}`
      // Make the full triangle and its line the target, including on touch.
      const zone=node.folded ? {left:0,width:'calc('+x(node)+'% + 8px)'} : {left:x(node)+'%'}
      return <button key={node.depth+'-'+node.index} className={'rt-node'+(leaf?' rt-leaf':root?' rt-root':'')}
        style={{...zone,top:y(node)+'%'}} data-active={node.active} data-pair={node===group||pair?.includes(node)}
        data-folded={node.folded}
        onPointerMove={node.folded?e=>{if(e.pointerType==='mouse'&&group!==node)preview({path,node})}:undefined}
        onPointerLeave={node.folded?()=>preview():undefined}
        onFocus={node.folded?e=>{if(e.currentTarget.matches(':focus-visible'))preview({path,node})}:undefined}
        onBlur={node.folded?()=>preview():undefined}
        data-pin={leaf&&node.active?'leaf':undefined} aria-controls="calculation-panel"
        aria-pressed={chosen(node)} aria-label={label} title={node.folded?undefined:label}
        onClick={()=>select(node.active?slot:node.first,node.depth)}>
        <span>{leaf?node.slot:node.active||!top?'H':''}</span>
      </button>
    })}
    <span className="sr-only">Leaf {slot} reaches the root through {depth} pair hashes.</span>
  </div>
}

function LeafPicker({path,select}:Props){
  const {slot,leaves}=path
  const [draft,edit]=useState<string>()
  return <div className="rt-picker" role="group" aria-label="Follow another leaf">
    <button aria-label="Previous leaf" disabled={!slot} onClick={()=>select(slot-1)}><Icon name="left" size={15}/></button>
    <label>Leaf <input type="number" aria-label="Leaf number" title={'Leaf 0 to '+(leaves-1)}
      inputMode="numeric" min="0" max={leaves-1} value={draft??slot}
      onFocus={e=>e.currentTarget.select()} onBlur={()=>edit(undefined)}
      onChange={e=>{
        const n=e.currentTarget.valueAsNumber
        if(!e.currentTarget.value)edit('')
        else if(Number.isInteger(n)&&n>=0&&n<leaves){
          edit(e.currentTarget.value)
          select(n)
        }
      }}
      onKeyDown={e=>{
        if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.currentTarget.blur()}
      }}/></label>
    <button aria-label="Next leaf" disabled={slot===leaves-1} onClick={()=>select(slot+1)}><Icon name="right" size={15}/></button>
  </div>
}

export function RootFigure(props:Props) {
  const {path,frame,chain,topic,inspect,expanded,expand,choose,assemble}=props
  const {tree,steps,chains:n,top,slot,depth}=path
  const {bip}=useBipNames()
  const part=frame<=steps.first?1:frame<=steps.tips?2:frame===steps.leaf?3:4
  const middle=chain<3||chain>=n-2?2:chain
  const rows=useMemo(()=>expanded?Array.from({length:n},(_,i)=>i):[0,1,middle,n-2,n-1],[expanded,n,middle])
  const [hover,preview]=useState<GroupPreview>()
  const group=hover?.path===path?hover.node:undefined
  const height=group?XMSS_HEIGHT-group.depth:0
  const treeNote=group
    ? <span className="rt-range">Leaves {leafRange(height,group.index)} · {2**height} keys</span>
    : top?<>{depth} levels of H <span className="rt-legend">
        <svg viewBox="0 0 18 12" role="img" aria-label="Triangle"><path d="M1 1L17 6L1 11Z"/></svg> Group of leaves
      </span></>
    : tree.shape==='balanced'?'H pairs 8 leaves over 3 levels.':`Leaf ${slot} takes ${depth} ${depth===1?'hash':'hashes'} to reach the root.`
  function stage(i:number,label:string,line:ReactNode,target:number,body:ReactNode,foot:ReactNode){
    return <section className={'rt-part rt-part-'+i} aria-label={label}>
      <button className="kf-heading" aria-current={part===i?'step':undefined} aria-controls="calculation-panel"
        onClick={()=>inspect(target)}><span>{i}</span>{label}</button>
      <p>{line}</p>
      <div className="rt-content">{body}</div>
      <div className="rt-foot">{foot}</div>
    </section>
  }
  return <div className="rt-figure" data-expanded={expanded} data-top={top} role="group" aria-label={'From seeds to '+path.root}
    data-tracing={props.tracing} data-stage={part}
    onClick={e=>{if(!(e.target as Element).closest('button,input,label'))props.clear()}}>
    <Wires {...{chain,topic,part,rows,slot,shape:tree.shape}}/>
    {stage(1,'Derive starts','One address per chain.',steps.first,<Starts {...props}/>,
      top?<span>Layer 4 · Tree 0</span>:<div className="rt-shapes" role="group" aria-label="FXMSS tree shape">
        {(['balanced','unbalanced'] as const).map(s=><button key={s} aria-pressed={tree.shape===s} onClick={()=>choose(s)}>
          <ShapeIcon shape={s}/>{s==='balanced'?'Balanced':'Unbalanced'}
        </button>)}
      </div>)}
    {stage(2,'Hash '+n+' chains','Apply F 15 times per chain.',steps.first+1,<Chains {...props} rows={rows}/>,
      <div className="rt-ends">
        <span>Start</span>
        <button className="rt-expand" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
          <Icon name={expanded?'minus':'plus'} size={14}/>{expanded?'Fewer chains':'All '+n+' chains'}
        </button>
        <span>Tip</span>
      </div>)}
    {stage(3,'Make a leaf','Hash all '+n+' tips.',steps.leaf,
      <div className="rt-compress">
        <small>{n} × 16 B</small>
        <button className="rt-gate" data-pin="compress" aria-label={path.compression+', hash '+n+' tips into leaf '+slot}
          aria-pressed={part===3} aria-controls="calculation-panel" onClick={()=>inspect(steps.leaf)}>{path.compression}</button>
        <small>16 bytes</small>
      </div>,<LeafPicker {...props}/>)}
    {stage(4,'Build the root',treeNote,steps.leaf+1,<Tree {...props} preview={preview} group={group}/>,
      <button className="rt-assembly" onClick={assemble} aria-label={'Find '+path.root+' in both keys'}>
        <strong>{bip?path.root:top?'Stateless root':'Stateful root'}</strong>
        <span>Find in both keys</span><Icon name="right" size={15}/>
      </button>)}
  </div>
}
