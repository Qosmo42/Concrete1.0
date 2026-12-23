import { useEffect, useState, type RefObject } from 'react'
import type { SignFocus } from './signingFlow.ts'

type Point={x:number,y:number}
type Port={left:Point,right:Point,top:Point,bottom:Point}
type Ports=Record<string,Port>
type Props={
  root:RefObject<HTMLDivElement|null>, sf:boolean, focus:SignFocus,
  lit:(id:SignFocus)=>boolean, tracing:boolean
}

export function horizontal(a:Point,b:Point){
  const mid=(b.x-a.x)*.53
  return 'M'+a.x+' '+a.y+' C'+(a.x+mid)+' '+a.y+' '+(b.x-mid)+' '+b.y+' '+b.x+' '+b.y
}

// The field rows reflow for plain labels, different signature sizes and
// different fonts. Measure their edges instead of estimating their heights.
export function usePorts(root:Props['root'],sf:boolean){
  const [ports,layout]=useState<Ports>()
  // The parent attaches its ref after child layout effects. Read it once
  // the whole diagram is mounted, then track geometry with ResizeObserver.
  useEffect(()=>{
    const diagram=root.current
    if(!diagram)return
    const nodes=diagram.querySelectorAll<HTMLElement>('[data-sign-port]')
    const measure=()=>{
      const rect=diagram.getBoundingClientRect()
      if(!rect.width || rect.width<755){layout(undefined);return}
      const positions:Ports={}
      for(const node of nodes) {
        const b=node.getBoundingClientRect()
        const x=b.left-rect.left,y=b.top-rect.top
        const mid=x+b.width/2,cy=y+b.height/2
        positions[node.dataset.signPort!]={
          left:{x,y:cy},right:{x:x+b.width,y:cy},top:{x:mid,y},bottom:{x:mid,y:y+b.height}
        }
      }
      layout(positions)
    }
    const observer=new ResizeObserver(measure)
    observer.observe(diagram)
    for(const node of nodes)observer.observe(node)
    measure()
    return ()=>observer.disconnect()
  },[root,sf])
  return ports
}

export function paths<T extends string>(ports:Ports,focus:T,lit:(id:T)=>boolean,tracing:boolean){
  function wire(id:string,d:string,end:Point,active:boolean,down=false,copy=false) {
    const arrow=down?'m-3.4 -4.5 3.4 4.5 3.4 -4.5':'m-4.5 -3.4 4.5 3.4 -4.5 3.4'
    return <g key={id} data-on={active} data-copy={copy}>
      {copy&&<path className="sn-clear" d={d}/>}
      <path className="sn-link" d={d}/>
      {active&&!copy&&<path className="sn-run" key={focus} d={d} pathLength="1"/>}
      <path d={'M'+end.x+' '+end.y+arrow}/>
    </g>
  }
  function across(from:T,to:T,offset=0){
    const a=ports![from].right,b=ports![to].left
    const end={x:b.x-4,y:b.y+offset}
    return wire(from+'-'+to,horizontal({...a,x:a.x+2},end),end,tracing&&lit(from)&&lit(to))
  }
  function down(from:T,to:T){
    const a=ports![from].bottom,b=ports![to].top
    const end={x:b.x,y:b.y-4}
    return wire(from+'-'+to,'M'+a.x+' '+(a.y+2)+' L'+end.x+' '+end.y,end,tracing&&lit(from)&&lit(to),true)
  }
  return {wire,across,down}
}

export function SigningWires({root,sf,focus,lit,tracing}:Props){
  const ports=usePorts(root,sf)
  if(!ports||!ports[sf?'send-wots':'send-fors'])return null
  const {wire,across,down}=paths(ports,focus,lit,tracing)
  // Bring M and R into a second input port. Separate it from the key
  // arrow, and leave the right side clear for the outgoing digest.
  function bypass(from:'R'|'bound',to:'inner'|'digest'){
    const a=ports![from].left,b=ports![to].left
    const end={x:b.x-4,y:b.y-11}
    const d='M'+(a.x-1)+' '+(a.y+9)+' q-13 0 -13 13 V'+(end.y-11)+' q0 11 10 11'
    return wire(from+to,d,end,true)
  }
  // Only show the long bypass while tracing the copied value.
  function copy(from:'R'|'counter',to:SignFocus,above:boolean){
    const a=ports![from].right,b=ports![to].left
    const lane=above?ports!.positions.top.y-9:ports!.second.bottom.y+9
    const startX=above?a.x+18:(a.x+ports!.digest.left.x)/2
    const end={x:b.x-4,y:b.y}
    const right=(ports!.first.right.x+end.x)/2
    const d='M'+a.x+' '+a.y+' C'+startX+' '+a.y+' '+startX+' '+lane+' '+(startX+13)+' '+lane+
      ' H'+(right-10)+' C'+right+' '+lane+' '+right+' '+end.y+' '+end.x+' '+end.y
    return wire(from+to,d,end,true,false,from==='R'||to==='send-index')
  }
  const first=sf?'send-wots':'send-fors'
  const last=sf?'send-auth':'send-hypertree'
  const address=!sf?'send-tag':focus==='send-height'?'send-height':'send-index'
  const keyTo=focus==='bound'||focus===(sf?'sl_root':'sf_root')?'bound':
    focus==='inner'||focus===(sf?'sf_root':'sl_root')?'inner':focus==='digest'?'digest':'R'
  const both=tracing&&(focus==='inner'||focus==='digest')
  return <svg className="sn-wires" width="100%" height="100%" aria-hidden="true">
    {across(focus==='ctx'?'ctx':'message','bound',keyTo==='bound'?-10:0)}
    {across('secret',keyTo,keyTo==='bound'||both?11:0)}
    {down('bound','R')}{down('R','inner')}{down('inner','digest')}
    {across('digest','positions')}
    {down('positions','first')}
    {!sf&&down('first','second')}
    {across('first',first)}{across('second',last)}
    {tracing&&focus==='inner'&&bypass('bound','inner')}
    {tracing&&focus==='digest'&&bypass('R','digest')}
    {tracing&&(focus==='R'||focus==='send-R')&&copy('R','send-R',true)}
    {tracing&&(focus===address||focus==='counter')&&copy('counter',address,false)}
  </svg>
}
