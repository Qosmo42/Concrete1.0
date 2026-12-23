import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

export const layers = [4,3,2,1,0]
const counts = ['512⁴ trees', '512³ trees', '512² trees', '512 trees', '1 tree']

// In the schematic the central tree stands for the sample's XMSS tree.
// The trees to either side stand for other possible branches. Their leaf
// positions are illustrative. The inspector gives the exact address.
type Tree = {x:number, y:number, width:number, height:number, depth:number}
function point(t:Tree, d:number, i:number) {
  return {x:t.x + ((i+.5)/2**d-.5)*t.width, y:t.y + d*t.height/t.depth}
}
function curve(from:{x:number,y:number}, to:{x:number,y:number}) {
  const dy = (to.y-from.y) * .38
  return `M${from.x} ${from.y} C${from.x} ${from.y+dy} ${to.x} ${to.y-dy} ${to.x} ${to.y}`
}

function Branches({tree,pick,active,top,whole,tiny=false}: {
  tree:Tree, pick?:number, active?:boolean, top?:boolean, whole?:boolean, tiny?:boolean
}) {
  const rows = Array.from({length:tree.depth+1}, (_,d) =>
    Array.from({length:2**d}, (_,i) => ({...point(tree,d,i),on:whole || (pick !== undefined && (pick >> (tree.depth-d)) === i)})))
  const side = pick === undefined && !whole
  const radius = tiny ? 1.6 : side ? Math.min(2.2, tree.width/13) : Math.min(3.3,tree.width/26)
  return <g className={(side ? 'ht-side' : 'ht-center')+(active ? ' ht-current' : '')}>
    {rows.slice(1).map((row,d) => <g key={d}>
      {row.map((node,i) => <path key={i} d={curve(node,rows[d][i>>1])} pathLength="1"
        className={node.on ? 'ht-ink' : undefined}
        style={node.on && active ? {'--delay':(tree.depth-d-1)*.16+.24+'s'} as CSSProperties : undefined}/>)}
    </g>)}
    {rows.map((row,d) => <g key={d}>
      {row.map((node,i) => {
        const r = d === 0 ? radius*(top ? 2.1 : 1.5) : d === tree.depth ? radius * 1.05 : radius*.84
        return <g key={i} className={node.on ? 'ht-ink' : undefined}>
          {top && d === 0 && !tiny && <circle className="ht-halo" cx={node.x} cy={node.y} r={r+3}/>}
          {d === tree.depth
            ? <rect x={node.x-r} y={node.y-r} width={r*2} height={r*2} rx={tiny ? .5 : 1.3}/>
            : <circle cx={node.x} cy={node.y} r={r}/>}
        </g>
      })}
    </g>)}
  </g>
}

function layout(w:number,h:number) {
  const gap = (h-60)/5
  const row = (layer:number) => 32+(4-layer)*gap
  function tree(layer:number,offset=0): Tree {
    const n = 4-layer
    const centerWidth = Math.min(w*.38, w*(.27+layer*.026))
    const spread = (w-centerWidth)/2/Math.max(1,n)
    const dx = centerWidth/2 + (Math.abs(offset)-.5)*spread
    return {x:w/2 + Math.sign(offset)*dx, y:row(layer),
      width:offset ? Math.min(spread*1.01,w*.219) : centerWidth,
      height:gap*(offset ? .46 : .54), depth:offset ? 2 : 3}
  }
  return {tree,row,gap}
}

function Forest({width,height,layer,keys}:{
  width:number,height:number,layer:number|null,keys:number[]
}) {
  const {tree} = layout(width,height)
  const selected = (n:number) => keys.length ? 1+Math.floor(keys[n]*6/512) : 4
  const off = (n:number) => Array.from({length:1+2*(4-n)},(_,i) => i-(4-n))
  const top = tree(4)
  const last = point(tree(0),3,selected(0))
  const path = layer !== null
  return <svg viewBox={`0 0 ${width} ${height}`} className="ht-drawing" aria-hidden="true">
    {layers.slice(1).map(n => <g key={n}>
      {off(n).map(i => {
        // A dashed line crosses a tree boundary. The upper WOTS-TW key
        // signs the lower root. No Merkle parent hash spans two layers.
        const parent = tree(n+1,i-Math.sign(i))
        const slot = i === 0 ? selected(n+1) : i < 0 ? 0 : 2**parent.depth-1
        const on = i === 0 && path && n < layer
        return <path key={i} d={curve(tree(n,i),point(parent,parent.depth,slot))}
          className={'ht-link'+(on ? ' lit' : '')+(on && n === layer-1 ? ' pulse' : '')} />
      })}
    </g>)}
    <path className={'ht-link'+(path ? ' lit' : '')+(layer === 0 ? ' pulse' : '')}
      d={curve({x:width/2,y:height-16},last)}/>
    {layers.map(n => <g key={n}>
      {off(n).map(i => <Branches key={i} tree={tree(n,i)} top={n===4}
        pick={i === 0 && path && n <= layer ? selected(n) : undefined}
        active={i === 0 && n === (layer ?? 4)}
        whole={i === 0 && !path && n === 4}/>)}
    </g>)}
    <text x={top.x} y="13">Stateless root</text>
    <text x={width/2} y={height-3}>FORS public key</text>
  </svg>
}

export function HypertreeMap({layer,keys,select}:{layer:number|null,keys:number[],select:(n:number) => void}) {
  const host = useRef<HTMLDivElement>(null)
  const [{width,height},measure] = useState({width:523,height:475})
  useLayoutEffect(() => {
    const el = host.current!
    const resize = () => measure({width:el.clientWidth,height:el.clientHeight})
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  },[])
  const {row,gap} = layout(width,height)
  return <div className="ht-map" aria-label="Five layers of XMSS trees" role="group">
    <div ref={host} className="ht-canvas"><Forest width={width} height={height} layer={layer} keys={keys}/></div>
    {layers.map(n => <button key={n} className="ht-select" style={{top:row(n)-.18*gap,height:gap*.94}}
      aria-label={'Layer '+n} aria-pressed={n === (layer ?? 4)} onClick={() => select(n)}>
      <span>Layer {n}<small>{counts[n]}</small></span>
    </button>)}
    <button className="ht-fors" aria-label="Follow the FORS public key" onClick={() => select(0)}/>
  </div>
}

// A small version of the same five-tier silhouette for the other lessons.
export function HypertreeGlyph({proof=false,overview=false,active=true}:{
  proof?:boolean, overview?:boolean, active?:boolean
}) {
  const rows = layers.map((n,i) => {
    const count = i*2+1
    const span = i ? Math.min(43,268/count) : 64
    return Array.from({length:count},(_,j) => ({
      x:150+(j-i)*span, y:6+i*21, width:span, height:13, depth:2,
    }))
  })
  return <svg className={overview ? 'ht-symbol' : 'flow-figure ht-symbol'} viewBox="0 0 300 108" aria-hidden="true">
    {rows.slice(1).map((row,i) => <g key={i}>
      {row.map((t,j) => {
        const mid = i+1, parent = rows[i][Math.max(0,Math.min(j-1,rows[i].length-1))]
        const slot = j===mid ? 1+i%2 : j<mid ? 0 : 3
        return <path key={j} d={curve(t,point(parent,2,slot))} className={proof && active && j===mid ? 'ht-ink' : 'ht-link'}/>
      })}
    </g>)}
    {rows.map((row,i) => <g key={i}>
      {row.map((t,j) => <Branches tiny key={j} tree={t} top={i===0} whole={!proof && !i}
        pick={proof && active && j===i ? 1+i%2 : undefined}/>)}
    </g>)}
  </svg>
}
