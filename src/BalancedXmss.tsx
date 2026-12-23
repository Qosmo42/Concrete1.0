import type { ReactNode } from 'react'
import { edge, point, SubtreeFocus, subtreeOutline, XmssShape } from './XmssShape.tsx'
import { useScene } from './DiagramPlayer.tsx'
import { LayerChains, previewWidth } from './ChainPreview.tsx'
import { Icon } from './Icons.tsx'
import { TOP, type HyperLayer } from './hyperPath.ts'
import { childTree, leafWindow, numberLabel, subtree, treeLevels } from './hyperStructure.ts'
import { TOP_LEAVES, XMSS_HEIGHT } from './xmss.ts'

type Props={
  layer:number, step:HyperLayer, height:number, leaf:number,
  choose:(index:number)=>void, jump:(height:number)=>void, explainCount:()=>void,
  inspect:(height:number)=>void, chains:()=>void, children:ReactNode,
}

export function BalancedXmss({layer,step,height,leaf,choose,jump,inspect,chains,children,explainCount}:Props){
  const {ref,width,height:available}=useScene()
  const narrow=width<560
  const margin=narrow?34:68, right=narrow?51:92
  const top=43
  const base=available-(narrow?105:112)
  const layout={left:margin,span:Math.max(48,width-margin-right),top,rise:(base-top)/XMSS_HEIGHT}
  const path=treeLevels.map(level=>{
    const node=subtree(leaf,level)
    return {...level,...node,...point(layout,level.depth,node.index)}
  })
  const selected=path[XMSS_HEIGHT-height]
  const outline=height>0?subtreeOutline(layout,selected):undefined
  const first=path[XMSS_HEIGHT]
  const isSample=leaf===step.key
  const size=width<620?8:16
  const group=leafWindow(leaf,size)
  const lo=group[0], hi=group[group.length-1]
  const left=(index:number)=>layout.left+layout.span*index/TOP_LEAVES
  const lens=available-67
  const anchor=34+(leaf-lo+.5)*(width-68)/group.length
  const stacked=width<540
  const caption=isSample && !stacked ? {
    width:Math.max(anchor,width-anchor)-previewWidth/2-14,
    left:anchor>width/2?0:'auto',right:0,
  } : undefined
  const track={top:base,left:left(.5)-7,width:layout.span*(TOP_LEAVES-1)/TOP_LEAVES+14}
  const root=layer===TOP?'Rebuilt root':'Layer '+layer+' root'
  const label=(h:number)=>'Hash at height '+h
  const description=<><b>Leaf {leaf}</b> · {layer===0?'Signs a FORS public key':
    'Signs the root of tree '+numberLabel(childTree(layer,step.tree,leaf))+' in layer '+(layer-1)}</>
  function move(index:number) { choose(Math.max(0,Math.min(TOP_LEAVES-1,index))) }
  return <div className="hp-closeup hp-unfolded" data-layer={layer} data-stacked={stacked}>
    {children}
    <div className="hx-tree" ref={ref} role="group" aria-label={'Balanced XMSS tree with '+TOP_LEAVES+' leaves, layer '+layer}>
      <div className="hx-heading">
        <span>Height</span>
        {isSample?<button onClick={()=>inspect(XMSS_HEIGHT)} aria-controls="calculation-panel">
          {root} <code>{step.root.slice(0,8)}…</code><Icon name="plus" size={13}/>
        </button>:<span>Layer {layer} root</span>}
        <span>Nodes</span>
      </div>
      <svg className="hx-graphic hp-landscape" width="100%" height="100%" aria-hidden="true">
        {outline&&<path className="hx-shade" d={outline}/>}
        <SubtreeFocus outline={outline} width={width} height={available}>
          <XmssShape {...layout}/>
        </SubtreeFocus>
        <path className="hx-lens" d={`M${left(lo)} ${base+5} L34 ${lens} H${width-34} L${left(hi+1)} ${base+5}Z`}/>
        <path className="hx-lens-lines" d={`M${left(lo)} ${base+5} L34 ${lens} M${left(hi+1)} ${base+5} L${width-34} ${lens}`}/>
        <path className="hx-lens-line" d={`M${first.x} ${base+5} L${anchor} ${lens}`}/>
        {path.slice(1).map(({depth,height:h,index})=>{
          const d=edge(layout,depth,index)
          return <g key={h}>
            <path className="hx-route" d={d}/>
            {h<height&&<path className={'hp-traced hp-pair'+(h+1===height?' hp-draw':'')} d={d} pathLength={1}/>}
            {h+1===height&&<path className="hx-merge hp-pair hp-draw" d={edge(layout,depth,index^1)} pathLength={1}/>}
          </g>
        })}
        {path.map(({x,y,height:h})=><g key={h} data-height={h} className={'hx-point'+(h<=height?' hx-built':'')+(h===height?' hx-now':'')}>
          {h===height&&<circle cx={x} cy={y} r={narrow?9:11} className="hx-focus"/>}
          {h===0?<rect x={x-5} y={y-5} width={10} height={10} rx={2}/>:<circle cx={x} cy={y} r={h===height?6:4.5}/>}
        </g>)}
      </svg>
      {path.map(row=><button className="hx-level" key={row.height}
        style={{top:row.y,height:Math.max(22,Math.min(36,layout.rise))}} aria-pressed={height===row.height}
        aria-label={'Height '+row.height+', '+numberLabel(row.count)+(row.height===0?' leaves':row.count===1?' root':' nodes')}
        onClick={()=>jump(row.height)}>
        <span>{row.height}</span>
        <span>{!narrow&&<span>2<sup>{row.depth}</sup> = </span>}<strong>{row.count}</strong></span>
      </button>)}
      <input className="hx-scrub" type="range" min={0} max={TOP_LEAVES-1} value={leaf}
        style={track} aria-label="Explore all 512 leaves" aria-valuetext={'Leaf '+leaf+(isSample?' in this signature':'')}
        title="Drag to explore leaves 0–511" onChange={e=>choose(e.currentTarget.valueAsNumber)}/>
      <div className="hx-limits" style={{left:layout.left,width:layout.span,top:base+10}} aria-hidden="true">
        <span>0</span><span>{TOP_LEAVES-1}</span>
      </div>
      {isSample&&path.slice(0,-1).map(({height:h,x,y})=><button key={h} className="hx-hit" aria-current={height===h?'step':undefined}
        style={{left:x,top:y,height:Math.min(30,layout.rise)}} onClick={()=>inspect(h)}
        aria-label={'Inspect '+label(h).toLowerCase()} title={label(h)} aria-controls="calculation-panel"/>)}
      <div className="hx-ribbon" style={{top:lens}} role="group" aria-label={'Leaves '+lo+' to '+hi+' of '+TOP_LEAVES}>
        <button disabled={lo===0} onClick={()=>move(leaf-group.length)} aria-label="Previous leaves"><Icon name="left" size={16}/></button>
        {group.map(i=>{
          const inspectKey=isSample&&i===leaf&&height===0
          return <button key={i} onClick={()=>inspectKey?chains():choose(i)}
            data-covered={height>0&&selected.start<=i&&i<=selected.end}
            aria-pressed={i===leaf} data-signed={i===step.key}
            title={inspectKey?'Open the 35 WOTS-TW chains':undefined}
            aria-label={'Leaf '+i+(i===step.key?' in this signature':'')+(inspectKey?', open WOTS-TW chains':'')}>{i}</button>
        })}
        <button disabled={hi===TOP_LEAVES-1} onClick={()=>move(leaf+group.length)} aria-label="Next leaves"><Icon name="right" size={16}/></button>
      </div>
      {isSample && <LayerChains anchor={anchor} width={width} chains={step.chains} open={chains}/>}
      <div className="hx-scope" style={caption} aria-live="polite">
        {height>0?<span><b>Height {height}</b> · Node {selected.index} covers leaves {selected.start}–{selected.end}</span>:
          layer>0&&isSample?<button onClick={explainCount} aria-controls="calculation-panel">
            <span>{description}</span> <Icon name="plus" size={13}/>
          </button>:<span>{description}</span>}
      </div>
    </div>
  </div>
}
