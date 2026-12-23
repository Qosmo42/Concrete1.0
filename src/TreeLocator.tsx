import { useState, type CSSProperties } from 'react'
import { useScene } from './DiagramPlayer.tsx'
import { Calculation as Detail } from './Calculation.tsx'
import { DigestSource } from './DigestMap.tsx'
import { Icon } from './Icons.tsx'
import { FORS_HEIGHT, forestIndex } from './fors.ts'
import { levelsFor, subtree, treeLevels } from './hyperStructure.ts'
import { edge, point, SubtreeFocus, subtreeOutline, XmssShape } from './XmssShape.tsx'
import './hyperStructure.css'
import './treeLocator.css'

const forestLevels=levelsFor(FORS_HEIGHT)
type Props = ({tree:number,layer?:never}|{layer:number,tree?:never}) & {
  leaf:number, height:number, digest:string, trace:()=>void, pause?:()=>void, jump:(height:number)=>void, preview?:(height:number)=>void
}

// Draw dense ranks as bands once there is less than a pixel per node.
// The chosen branch retains its exact coordinates at every height.
function Locator({leaf,tree,layer,height,jump,close,digest,trace,preview}:Props & {close:()=>void}) {
  const [local,setLocal]=useState(height)
  const h=preview?height:local
  const choose=preview??setLocal
  const {ref,width,height:available}=useScene()
  const fors=tree!==undefined
  function source(){
    close()
    trace()
  }
  const levels=fors?forestLevels:treeLevels
  const n=levels[0].height
  const compact=width<422
  const layout={left:compact?35:52,span:width-(compact?89:148),top:15,rise:(available-30)/n}
  const path=levels.map(level=>{
    const block=subtree(leaf,level)
    return {...level,...block,...point(layout,level.depth,block.index)}
  })
  const selected=path[n-h]
  const outline=h>0?subtreeOutline(layout,selected):undefined
  const {index,count,start,end}=selected
  const lastFork=Math.min(n,Math.floor(Math.log2(layout.span)))
  const whole=path[0].span
  const right=layout.left+layout.span
  const title=fors?'FORS tree '+tree:'XMSS · Layer '+layer
  const move=(next:number)=>{
    const height=Math.max(0,Math.min(next,n))
    choose(height)
    ref.current?.querySelectorAll('button')[n-height]?.focus()
  }
  return <Detail title={title} close={close}>
    <div className="tl-summary">
      <strong>Leaf {leaf}</strong><i/>{n} hashes<i/><strong>{fors?'Root '+tree:'XMSS root'}</strong>
    </div>
    <div className="tl-labels"><span>Height</span><span>Nodes</span></div>
    <div data-diagram className="tl-map" ref={ref} style={{'--rows':n+1} as CSSProperties}
      role="group" aria-label={'Choose a height on the path from leaf '+leaf+' to the root. Use the up and down arrow keys.'}
      onKeyDown={e=>{
        if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey)return
        switch(e.key){
          case 'ArrowUp': move(h+1);break
          case 'ArrowDown': move(h-1);break
          case 'Home': move(n);break
          case 'End': move(0);break
          default:return
        }
        e.preventDefault()
      }}>
      <svg width="100%" height="100%" aria-hidden="true">
        {outline&&<path className="tl-area" d={outline}/>}
        <SubtreeFocus outline={outline} width={width} height={available}>
          {path.slice(lastFork+1).map(row=><line key={row.depth} x1={layout.left} x2={right}
            y1={row.y} y2={row.y} className="tl-rank" strokeWidth={row.height===0?5:3}/>)}
          <XmssShape {...layout} depthLimit={lastFork}/>
        </SubtreeFocus>
        {path.slice(1).map(({depth,index,height})=><path key={depth}
          className={height<h?'tl-done':'hx-route'} d={edge(layout,depth,index)}/>)}
        {path.map(({x,y,height})=><g key={height} className={'hx-point'+(height<h?' hx-built':'')+(height===h?' hx-now':'')}>
          {height===h&&<circle cx={x} cy={y} r={9} className="hx-focus"/>}
          {height===0?<rect x={x-5} y={y-5} width={10} height={10} rx="2"/>:<circle cx={x} cy={y} r={height===h?5.7:3.8}/>}
        </g>)}
      </svg>
      {path.map(row=><button className="hx-level" key={row.height} style={{top:row.y,height:layout.rise}}
        aria-label={'Height '+row.height+', '+row.count+(row.count===1?' root':row.height?' nodes':' leaves')}
        tabIndex={row.height===h?0:-1} aria-pressed={row.height===h} onClick={()=>choose(row.height)}>
        <span>{row.height}</span>
        <span>{!compact&&<span>2<sup>{row.depth}</sup> = </span>}<strong>{row.count}</strong></span>
      </button>)}
    </div>
    <div className="tl-axis" style={{marginLeft:layout.left,width:layout.span}}>
      {path[n].x-layout.left>46&&<span>0</span>}
      <button style={{left:path[n].x-layout.left}} title="Find this leaf in the digest" onClick={source}>Leaf {leaf}</button>
      {right-path[n].x>64&&<span>{whole-1}</span>}
    </div>
    <div className="tl-result" aria-live="polite">
      <strong>{h?(h===n?'The root':(fors?'Local node ':'Node ')+index)+' covers leaves '+start+'–'+end:'Height 0 · Leaf '+leaf}</strong>
      {h===0&&<DigestSource digest={digest} at={fors?{kind:'fors',index:tree}:{kind:'layer',index:layer}} open={source}/>}
      <code>{fors?<>tree_index = {tree} × {count} + {index} = <b>{forestIndex(tree,leaf,h)}</b></>:
        h?<>{'tree_index = ⌊'+leaf+' ÷ '+selected.span+'⌋ = '}<b>{index}</b></>:
        <>keypair_index = <b>{leaf}</b></>}</code>
    </div>
    <button className="tl-open" onClick={()=>{close();jump(h)}}>
      {h?'Show hash at height '+h:'Show leaf '+leaf}<Icon name="right" size={15}/>
    </button>
  </Detail>
}

export function TreeLocator(props:Props) {
  const [open,setOpen]=useState(false)
  const fors=props.tree!==undefined
  const count=fors?'2¹³ leaves':'512 leaves'
  return <>
    <button data-diagram className="tl-trigger" aria-controls="calculation-panel" aria-expanded={open}
      aria-label={count+' · Locate leaf '+props.leaf+' in '+(fors?'FORS tree '+props.tree:'XMSS layer '+props.layer)}
      onClick={()=>{props.pause?.();setOpen(!open)}}>
      {count}<Icon name="inspect" size={14}/>
    </button>
    {open&&<Locator key={props.leaf} {...props} close={()=>setOpen(false)}/>}
  </>
}
