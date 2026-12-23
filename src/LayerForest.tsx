import type { CSSProperties, ReactNode } from 'react'
import { useScene } from './DiagramPlayer.tsx'
import { LayerChains } from './ChainPreview.tsx'
import { Icon } from './Icons.tsx'
import { DESCENDING, HEIGHTS, TOP, pathLayout, type HyperLayer, type HyperProof } from './hyperPath.ts'
import { TOP_LEAVES, XMSS_HEIGHT } from './xmss.ts'
import { numberLabel, layerSizes, treeCount } from './hyperStructure.ts'
import { hex } from './wots.ts'
import { FORS_LEAVES, type Forest } from './fors.ts'

const short = (s:string) => s.slice(0,8)+'…'
// The exponent counts transitions from the one top tree. Tree IDs stay decimal.
export function LayerCount({layer}:{layer:number}) {
  const power=TOP-layer
  if(power<2) return <>{treeCount(layer)}</>
  return <>{TOP_LEAVES}<sup><span className="sr-only"> to the power of </span>{power}</sup></>
}

type Point = {x:number,y:number}
type Tree = Point & {width:number, height:number}
function wire(a:Point, b:Point) {
  const t = (a.y-b.y)*.58
  return `M${a.x} ${a.y} C${a.x} ${a.y-t} ${b.x} ${b.y+t} ${b.x} ${b.y}`
}

// The small symbols show the upper forks and a band for the lower levels.
// The selected leaf retains its exact position across all 512 slots.
function point(t:Tree, depth:number, index:number):Point {
  const y = depth === XMSS_HEIGHT ? 1 : depth * .215
  return {x:t.x+t.width*((index+.5)/2**depth-.5),y:t.y+y*t.height}
}
function leaf(t:Tree,key:number) {
  return point(t,XMSS_HEIGHT,key)
}
function branch(t:Tree,key:number) {
  const tip = leaf(t,key)
  const route = [4,3,2,1,0].map(d => point(t,d,key >> (XMSS_HEIGHT-d)))
  const line = [tip,...route]
  return line.slice(1).reduce((d,end,i) => {
    const segment = fork(line[i],end)
    return d + (i ? segment.slice(segment.indexOf('C')) : segment)
  },'')
}

// A shorter tangent keeps each fork distinct at the miniature scale.
function fork(a:Point,b:Point) {
  const x = (b.x-a.x)*.15, y = (b.y-a.y)*.55
  return `M${a.x} ${a.y} C${a.x+x} ${a.y+y} ${b.x-x} ${b.y-y} ${b.x} ${b.y}`
}

function Canopy({t, small=false}: {t:Tree,small?:boolean}) {
  const depth=small ? (t.width<48 ? 2 : 3) : 4
  const edges:string[] = []
  const nodes:ReactNode[] = []
  for (let d=1; d<=depth; d++) {
    for (let i=0; i<2**d; i++) {
      const a=point(t,d,i)
      edges.push(fork(a,point(t,d-1,i>>1)))
      if(d===depth){
        const half=t.width/2**(d+1)
        edges.push('M'+(a.x-half)+' '+(t.y+t.height)+' L'+a.x+' '+a.y+' L'+(a.x+half)+' '+(t.y+t.height))
      } else if(!small&&d<3)nodes.push(<circle key={d+'-'+i} cx={a.x} cy={a.y} r={2}/>)
    }
  }
  return <g className={small?'hp-ghost':'hp-canopy'}>
    <path d={edges.join(' ')}/>
    <path className="hp-base" d={'M'+(t.x-t.width/2)+' '+(t.y+t.height)+' h'+t.width}/>
    {nodes}
    {small && <circle cx={t.x} cy={t.y} r={2.2}/>}
  </g>
}

// Reuse the drawn SVG geometry for the moving point. The same clock
// drives the stroke, so pausing also freezes the point at its exact tip.
function Pen({d,part}:{d:string,part:'sign'|'climb'|'pair'}) {
  return <circle className={'hp-pen hp-pen-'+part} r={3.4} style={{offsetPath:`path("${d}")`}}/>
}

// The midpoint of a symmetric cubic lies halfway between its ends.
// Place the arrow on its tangent, even when a link is almost horizontal.
function crossing(a:Point,b:Point) {
  const x = (a.x+b.x)/2, y = (a.y+b.y)/2
  const angle = Math.atan2(.42*(b.y-a.y),b.x-a.x)*180/Math.PI
  return {x,y,angle}
}

function Link({a,b,done,current,index,lit}: {lit:boolean,a:Point,b:Point,done:boolean,current:boolean,index:number}) {
  const d = wire(a,b)
  const {x,y,angle} = crossing(a,b)
  const mask = 'hp-bridge-'+index
  return <g className="hp-crossing" data-lit={lit} data-layer={index}>
    <path d={d} className="hp-link"/>
    {current && <mask id={mask} maskUnits="userSpaceOnUse" x={Math.min(a.x,b.x)-6} y={b.y-6}
      width={Math.abs(b.x-a.x)+12} height={a.y-b.y+12} maskContentUnits="userSpaceOnUse">
      <path d={d} pathLength="1" stroke="white" strokeWidth="8" className="hp-draw"/>
    </mask>}
    {(done || current) && <path d={d} mask={current ? `url(#${mask})` : undefined}
      className="hp-traced hp-sign"/>}
    {current && <Pen d={d} part="sign"/>}
    <path d="M-2.5 -3.5L1.5 0 -2.5 3.5" transform={`translate(${x} ${y}) rotate(${angle})`} className="hp-up"/>
  </g>
}

function Branch({t,step,active,done,top,relation}: {
  t:Tree,step:HyperLayer,active:boolean,done:boolean,top:boolean,relation?:'input'|'output'|'other'
}) {
  const key = leaf(t,step.key)
  const d = branch(t,step.key)
  return <g data-relation={relation} className={'hp-main' + (top ? ' hp-crown' : '') + (active ? ' is-active' : '') + (done ? ' is-done' : '')}>
    <Canopy t={t}/>
    <path d={d} className="hp-route"/>
    {(active || done) && <path pathLength="1" d={d} className={'hp-traced hp-climb' + (active ? ' hp-draw' : '')}/>}
    {active && <Pen d={d} part="climb"/>}
    <rect className="hp-leaf" x={key.x-4.2} y={key.y-4.2} width={8.4} height={8.4} rx={1.3}/>
    {(active || top) && <circle className="hp-halo" cx={t.x} cy={t.y} r={8.1}/>}
    <circle className="hp-root" cx={t.x} cy={t.y} r={5.2}/>
  </g>
}

// Same tree order and leaf coordinates as the full forest. Each small
// triangle stands for one tree, with a single digest-selected leaf.
function ForestPreview({forest}:{forest:Forest}) {
  const width = forest.trees.length * 20
  const key = {x:width/2, y:1}
  return <svg aria-hidden="true" className="hp-fors-preview" viewBox={`0 0 ${width} 30`} width={width} height="30">
    {forest.trees.map(({number,position}) => {
      const x = number*20 + 10
      const selected = x-8 + 16*(position+.5)/FORS_LEAVES
      return <g key={number}>
        <path d={wire({x,y:13},key)} stroke="var(--accent-stroke)"/>
        <path d={`M${x-8} 27 l8 -14 8 14Z`} fill="var(--paper)" stroke="var(--node-stroke)"/>
        <path d={`M${x} 13 L${selected} 27`} stroke="currentColor"/>
        <circle cx={x} cy="13" r="1.8" fill="currentColor"/>
        <rect x={selected-1.8} y="25.2" width="3.6" height="3.6" rx=".6" fill="currentColor"/>
      </g>
    })}
  </svg>
}

type ForestProps = {
  proof:HyperProof, expected:string, frame:number, isolated:boolean, focusLayer?:number, counting?:boolean,
  jump:(frame:number)=>void, zoom:(layer:number)=>void, input:()=>void, output:()=>void,
  bridge:(layer:number)=>void, root:(layer:number)=>void
  bits:(layer:number)=>void, countTrees:(layer:number)=>void, expanded:boolean, toggleForest:()=>void, bytes:()=>void
}
export function LayerForest({proof,expected,frame,isolated,jump,zoom,input,output,bridge,root,bits,countTrees,expanded,toggleForest,bytes,focusLayer,counting}:ForestProps) {
  const {ref,width:w,height:h} = useScene()
  const compact = w < 380
  const rowHeight = (h-54)/5
  const mainWidth = isolated ? Math.min(.83*w,344) : Math.min(w*(compact ? .52 : .36),218)
  const gap = (w-mainWidth)*.5
  // Show the selected group of child trees. Omitted entries on either side
  // are represented by an ellipsis, never by an invented number of layers.
  const neighbors = isolated || w<116 ? 0 : w<520 ? 1 : 2
  function tree(n:number,i=0):Tree {
    const span = gap/Math.max(1,neighbors)
    const offset = Math.sign(i)*(mainWidth/2+span*(Math.abs(i)-.5))
    return {x:w/2+offset, y:38+(TOP-n)*rowHeight + (i ? rowHeight*.09 : 0),
      width:i ? Math.min(span*(w<210 ? .77 : .88),mainWidth*.61) : mainWidth,
      height:i ? Math.min(rowHeight*.36,span*.48) : rowHeight*.535}
  }
  const end = {x:w/2,y:h-26}
  const extra = (n:number) => {
    if(n===TOP||!neighbors)return []
    const selected=proof.layers[n+1].key
    return Array.from({length:neighbors*2+1},(_,j)=>j-neighbors)
      .filter(i=>i!==0 && selected+i>=0 && selected+i<TOP_LEAVES)
  }
  const current = frame-1
  // A root below is the input to the selected layer. Its own root goes
  // to a leaf above. Counting compares two whole layers instead.
  const focus = focusLayer ?? Math.min(TOP,current)
  function relation(n:number) {
    if(n===focus || counting && n===focus-1) return
    return n===focus-1?'input':n===focus+1?'output':'other'
  }
  return <div className={'hp-forest' + (isolated ? ' hp-isolated' : '')} role="group" aria-label="Five layers of XMSS trees">
    <p className="sr-only">Each central tree has 512 leaves. Every leaf above layer 0 signs the root of one tree below. Pale trees are examples. Select a multiplier to explore the child indices. Select a leaf to trace its digest bits. Trace a layer by its number, open its tree to inspect nine hashes, or select a dashed link for the WOTS-TW chains.</p>
    <div className="hp-column-labels" aria-hidden="true"><span>Trees per layer</span><span>This signature</span></div>
    <div ref={ref} className="hp-canvas">
      <svg width="100%" height="100%" aria-hidden="true" className="hp-landscape">
        <g className="hp-neighbors" data-counting={counting}>
          {DESCENDING.map(n => extra(n).map(i => {
            const selected=proof.layers[n+1].key
            const key=Math.round(selected+((i<0?0:TOP_LEAVES-1)-selected)*Math.abs(i)/neighbors)
            return <path key={n+'-'+i} d={wire(tree(n,i),leaf(tree(n+1),key))}/>
          }))}
          {DESCENDING.map(n=>extra(n).map(i=><Canopy key={n+'-'+i} t={tree(n,i)} small/>))}
          {neighbors>0&&w>260&&DESCENDING.slice(1).map(n=>[-1,1].map(side=>{
            const key=proof.layers[n+1].key
            if((side<0?key:TOP_LEAVES-1-key)<=neighbors)return null
            const t=tree(n,side)
            return <text key={n+'-'+side} className="hp-more" x={t.x} y={t.y+t.height+13}>•••</text>
          }))}
        </g>
        <path className="hp-stem" d={`M${w/2} 24 V38`}/>
        {DESCENDING.map(n => <Link key={n} index={n} lit={n===focus||n===focus+1} a={n ? tree(n-1) : end} b={leaf(tree(n),proof.layers[n].key)}
          done={current>n} current={current===n}/>)}
        {DESCENDING.map(n=><Branch key={n} relation={relation(n)} t={tree(n)} step={proof.layers[n]}
          top={n===TOP} active={current===n} done={current>n}/>)}
      </svg>
      <button className={'hp-terminal hp-top' + (frame>TOP+1 ? ' reached' : '')}
        onClick={output} aria-label="Inspect the stateless root in the public key" aria-controls="calculation-panel">
        Stateless root <code>{short(expected)}</code><Icon name="plus" size={13}/>
      </button>
      {layerSizes.map(({layer:n,count}) => {
        const t = tree(n)
        const center = t.y + t.height*.5
        const active = current === n
        const positions = {top:center, height:rowHeight*.78}
        const target = leaf(t,proof.layers[n].key)
        const cross = crossing(n ? tree(n-1) : end,target)
        const from = n ? 'layer '+(n-1)+' root' : 'FORS public key'
        const right = n===TOP || proof.layers[n+1].key < TOP_LEAVES/2
        return <div key={n} className={'hp-row' + (active ? ' active' : '')}>
          <button className="hp-label" style={{top:center,height:Math.min(52,rowHeight*.65)}}
            aria-label={'Trace layer '+n} aria-describedby={'hp-size-'+n} aria-pressed={active} onClick={()=>jump(n+1)}>
            <span>Layer {n}</span>
            <small id={'hp-size-'+n}><LayerCount layer={n}/> {count===1?'tree':'trees'}</small>
          </button>
          {n>0&&<button className="hp-factor" style={{top:center+rowHeight/2}}
            aria-label={'Why multiply by 512 between layer '+n+' and layer '+(n-1)+'?'}
            onClick={()=>countTrees(n)} aria-controls="calculation-panel">
             <svg viewBox="0 0 12 21" aria-hidden="true"><path d="M6 1v18m-4-4 4 4 4-4"/></svg>
             × {TOP_LEAVES}<Icon name="plus" size={12}/>
          </button>}
          <button style={{...positions, left:w/2-mainWidth/2-8, width:mainWidth+16}} className="hp-zoom" data-layer={n}
            aria-label={`Open layer ${n}, XMSS tree ${proof.layers[n].tree}, leaf ${proof.layers[n].key}`}
            title={`Open the 512 leaves of the selected XMSS tree in layer ${n}`} onClick={()=>zoom(n)}/>
          <button className="hp-leaf-hit" tabIndex={-1} style={{left:target.x,top:target.y}} onClick={()=>bits(n)}
            aria-controls="calculation-panel" title={'Trace the bits of leaf '+proof.layers[n].key}
            aria-label={'Trace layer '+n+' leaf to the digest'}/>
          <div className="hp-inspect" style={{...positions,left:w}}>
            <button onClick={()=>zoom(n)} aria-label={'Inspect tree '+proof.layers[n].tree+' in layer '+n}>
              <span><b>Tree</b><i aria-hidden="true">#</i>{numberLabel(proof.layers[n].tree)} <Icon name="inspect" size={14}/></span>
            </button>
            <button className="hp-digest-leaf" onClick={()=>bits(n)} aria-controls="calculation-panel"
              aria-label={'Show digest bits for layer '+n+', leaf '+proof.layers[n].key}>
              <small>Leaf {proof.layers[n].key}</small>
            </button>
          </div>
          <button className="hp-bridge" data-layer={n} onClick={()=>bridge(n)}
            style={{left:cross.x,top:cross.y}}
            title={`WOTS-TW signs the ${from}`}
            aria-label={`Explore the WOTS-TW signature from the ${from} to layer ${n}`}/>
          {active && n!==TOP && w>330 && <button className={'hp-carried '+(right?'to-right':'to-left')}
            style={{left:t.x,top:t.y}} onClick={()=>root(n)} aria-controls="calculation-panel"
            aria-label={'Inspect the root passed to layer '+(n+1)}>{short(proof.layers[n].root)} <Icon name="plus" size={12}/></button>}
        </div>
      })}
      <button className={'hp-terminal hp-bottom' + (!frame ? ' reached' : '')}
        onClick={input} aria-label="Inspect the FORS public key" aria-controls="calculation-panel">
        <span>FORS <span className="hp-public-word">public </span>key</span><code>{short(proof.leaf)}</code><Icon name="plus" size={13}/>
      </button>
    </div>
    {expanded && <button className="hp-forest-bytes" onClick={bytes} aria-controls="calculation-panel"
      aria-label="Inspect 2,240 FORS signature bytes">2,240 B <Icon name="plus" size={13}/></button>}
    <button className="hp-fors-toggle" aria-controls="hp-fors" aria-expanded={expanded} onClick={toggleForest}
      title={expanded ? undefined : 'Each square marks a leaf chosen by the digest. Hash the ten roots together to get the FORS public key.'}>
      {!expanded && <ForestPreview forest={proof.forest}/>}
      <span>{expanded ? 'Hide FORS' : `Show ${proof.forest.trees.length} FORS trees`} <Icon name="down" size={14}/></span>
    </button>
  </div>
}

export function MiniLayers({layer,proof,zoom}:{layer:number,proof:HyperProof,zoom:(n:number)=>void}) {
  const tree = (n:number):Tree => ({x:62,y:22+(TOP-n)*62,width:96,height:31})
  return <div className="hp-mini" role="group" aria-label="Move between the five XMSS trees">
    <svg className="hp-landscape" viewBox="0 0 124 312" preserveAspectRatio="none" aria-hidden="true">
      {DESCENDING.map(n=><g key={n} opacity={layer===n ? 1 : .6}>
        {n>0 && <path className="hp-link" d={wire(tree(n-1),leaf(tree(n),proof.layers[n].key))}/>}
        <Branch t={tree(n)} top={n===TOP} active={false} done={layer===n} step={proof.layers[n]}/>
      </g>)}
    </svg>
    {DESCENDING.map(n=><button key={n} aria-label={'Explore layer '+n}
      aria-pressed={n===layer} onClick={()=>zoom(n)}>Layer {n}</button>)}
  </div>
}

// One real authentication path, from the recovered leaf at height zero
// to its nine parents. Horizontal placement follows the leaf's bits.
export function LayerProof({proof,layer,frame,jump,zoom,inspect,chains}: {
  proof:HyperProof,layer:number,frame:number,jump:(n:number)=>void,zoom:(n:number)=>void,
  inspect:(height:number)=>void,chains:()=>void
}) {
  const {ref,width,height} = useScene()
  const step = proof.layers[layer]
  const points = pathLayout(step.key,width,height)
  const root = points[XMSS_HEIGHT], first = points[0]
  const rootName = layer === TOP ? 'Rebuilt root' : 'Layer '+layer+' root'
  const clamp = (x:number, min:number) => Math.max(min,Math.min(width-min,x))
  const narrow = width < 430
  const r = narrow ? 10 : 12
  return <div className="hp-closeup" data-layer={layer}>
    <MiniLayers layer={layer} proof={proof} zoom={zoom}/>
    <div ref={ref} className="hp-path" style={{'--entry':(TOP-layer)*20+10+'%'} as CSSProperties}
      role="group" aria-label={`Nine hashes in layer ${layer}, starting at leaf ${step.key}`}>
      <svg width="100%" height="100%" className="hp-landscape" aria-hidden="true">
        <defs><pattern id="hp-stripes" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(36)">
          <rect width="5" height="5" fill="var(--paper)"/><path d="M2.5 0v5" stroke="var(--hatch)" strokeWidth="1.5"/>
        </pattern></defs>
        {HEIGHTS.map(n=>{
          const a = points[n-1], b = points[n]
          const side = {x:a.siblingX!,y:a.y}
          const done = n <= frame
          const current = n === frame
          return <g key={n} data-pair={current}>
            {[a,side].map((start,j)=>{
              const d = fork(start,b)
              return <g key={j}>
                <path d={d} className={j ? 'hp-supplied' : 'hp-pending'}/>
                {done && <path pathLength="1" d={d}
                  className={'hp-traced hp-pair' + (current ? ' hp-draw' : '')}/>}
                {current && <Pen d={d} part="pair"/>}
              </g>
            })}
          </g>
        })}
        {HEIGHTS.map(n=>{
          const p = points[n-1]
          return <circle key={n} cx={p.siblingX!} cy={p.y} r={r-1} data-pair={n===frame} className="hp-sibling" data-height={n}/>
        })}
        {points.map(({x,y,height:n}) =>
          <g key={n} data-pair={n===frame||n===frame-1} data-height={n} className={'hp-node' + (n<=frame ? ' arrived' : '') + (n===frame ? ' current' : '')}>
            {n===frame && !n && <rect className="hp-halo" x={x-r-3} y={y-r-3} width={r*2+6} height={r*2+6} rx={6}/>}
            {n>0 && (n===frame || n===XMSS_HEIGHT) && <circle className="hp-halo" cx={x} cy={y} r={r+4}/>}
            {n===0 ? <rect x={x-r} y={y-r} width={r*2} height={r*2} rx={3.5}/>
            : <circle cx={x} cy={y} r={r}/>}
            <text x={x} y={y+4.8}>{n ? <>H<tspan dy="1" fontSize={narrow?8:9}>{n}</tspan></> : 'L'}</text>
          </g>)}
      </svg>
      <button className="hp-endpoint" style={{left:clamp(root.x,93),top:0}} onClick={()=>inspect(XMSS_HEIGHT)}
        aria-label={'Inspect '+rootName.toLowerCase()} aria-controls="calculation-panel">
        {rootName} <code>{short(step.root)}</code><Icon name="plus" size={13}/>
      </button>
      {HEIGHTS.map(n=>{
        const p = points[n-1]
        const side = p.siblingX! < p.x ? 'left' : 'right'
        return <button key={n} style={{left:p.siblingX!,top:p.y}} className={'hp-other ' + side}
          onClick={()=>jump(n)} aria-label={`Use sibling ${n} on the ${side}`}
          aria-current={frame===n ? 'step' : undefined} title={`Sibling ${n} · ${hex(step.siblings[n-1])}`}>
          <span>S{n}</span>
        </button>
      })}
      {points.map(p=><button className="hp-parent" key={p.height} style={{left:p.x,top:p.y}}
        aria-current={frame===p.height?'step':undefined}
        aria-label={p.height ? 'Inspect hash at height '+p.height : 'Inspect WOTS-TW leaf '+step.key}
        title={p.height ? 'Hash with sibling '+p.height : 'Open the 35 WOTS-TW chains'}
        aria-controls={p.height ? "calculation-panel" : undefined}
        onClick={()=>p.height ? inspect(p.height) : chains()}>
          {frame===p.height && frame>0 && frame<XMSS_HEIGHT && !narrow &&
            <span className={'hp-value-at-node '+(p.siblingX! < p.x ? 'to-right' : 'to-left')}>
              {short(hex(step.path[p.height]))} <Icon name="plus" size={12}/>
            </span>}
        </button>)}
      <span className="hp-endpoint" style={{left:clamp(first.x,74),bottom:2}}>
        Leaf {step.key} <code>{short(hex(step.path[0]))}</code>
      </span>
      <LayerChains anchor={clamp(first.x,74)} width={width} chains={step.chains} open={chains}/>
    </div>
  </div>
}
