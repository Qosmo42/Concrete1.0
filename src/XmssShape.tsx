import { memo, useId, type ReactNode } from 'react'
import { useBlockTracing } from './BlockFocus.tsx'
import { treeLevels } from './hyperStructure.ts'
import { XMSS_HEIGHT } from './xmss.ts'

type Layout = {left:number,span:number,top:number,rise:number}
export function point({left,span,top,rise}:Layout,depth:number,index:number) {
  return {x:left+span*(index+.5)/2**depth, y:top+rise*depth}
}

type Point=ReturnType<typeof point>
function bend(a:Point,b:Point) {
  const mid=(a.y+b.y)*.5
  return ' C'+a.x+' '+mid+' '+b.x+' '+mid+' '+b.x+' '+b.y
}

export function edge(layout:Layout,depth:number,index:number) {
  const a=point(layout,depth,index)
  return 'M'+a.x+' '+a.y+bend(a,point(layout,depth-1,Math.floor(index/2)))
}

// Follow the two outermost branches of the chosen subtree. A triangle
// would exclude some descendants near the top, where the forks are wide.
export function subtreeOutline(layout:Layout,{depth,index,height}:{depth:number,index:number,height:number}) {
  const side=(d:number,right=0)=>point(layout,depth+d,(index+right)*2**d-right)
  const top=side(0)
  let d='M'+top.x+' '+top.y
  for(let i=1;i<=height;i++)d+=bend(side(i-1),side(i))
  d+=' H'+side(height,1).x
  for(let i=height;i>0;i--)d+=bend(side(i,1),side(i-1,1))
  return d+'Z'
}

// One mask keeps both the visible forks and the dense lower ranks bright
// inside the selected subtree. The route and its labels sit above the mask.
export function SubtreeFocus({outline,width,height,children}:{
  outline?:string, width:number, height:number, children:ReactNode
}) {
  const mask=useId()
  const tracing=useBlockTracing()
  return <>
    <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
      <rect className="hx-background" width="100%" height="100%" fill="white"/>
      {outline&&<path d={outline} fill="white" stroke="white" strokeWidth="5"/>}
    </mask>
    <g mask={tracing?'url(#'+mask+')':undefined}>{children}</g>
  </>
}

// All 1,022 edges stay at their true positions. Draw a single path per
// level, then place nodes over them. Dense levels use ticks instead of rings.
export const XmssShape=memo(function XmssShape({depthLimit=XMSS_HEIGHT,...layout}:Layout & {depthLimit?:number}) {
  const rows=treeLevels.slice(1,depthLimit+1).map(({depth,count})=>{
    const spacing=layout.span/count
    const indices=Array.from({length:count},(_,i)=>i)
    const size=Math.min(3.7,spacing*.21,layout.rise*.2)
    const terminal=depth===depthLimit
    const tickHeight=terminal?5:3
    const branches=<path key={depth} d={indices.map(i=>edge(layout,depth,i)).join(' ')}
      strokeWidth={Math.max(.36,Math.min(1.15,spacing*.17))} opacity={Math.min(1,.44+spacing*.045)}/>
    const nodes=spacing>6&&!terminal
      ? <g key={depth}>{indices.map(i=>{
        const p=point(layout,depth,i)
        return <circle key={i} cx={p.x} cy={p.y} r={size}/>
      })}</g>
      : <path key={depth} className="hx-ticks" strokeWidth={Math.min(2.5,Math.max(.32,spacing*(terminal ? .63 : .49)))}
          opacity={terminal?1:.85} d={indices.map(i=>{
            const p=point(layout,depth,i)
            return 'M'+p.x+' '+(p.y-tickHeight*.5)+' v'+tickHeight
          }).join(' ')}/>
    return {branches,nodes}
  })
  return <g className="hx-skeleton">
    {rows.map(row=>row.branches)}
    {rows.map(row=>row.nodes)}
  </g>
})
