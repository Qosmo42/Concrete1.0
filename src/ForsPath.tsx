import { useScene } from './DiagramPlayer.tsx'
import { Draw, loc, prefix } from './ForestView.tsx'
import { Icon } from './Icons.tsx'
import { FORS_HEIGHT, forkHeights, type ForsTree } from './fors.ts'
import { connect, forsPath } from './forestLayout.ts'
import './diagramPreview.css'

// Use the same forks as the expanded tree, including the side of each sibling.
export function ForsPathPreview({tree,open}:{tree:ForsTree,open:()=>void}) {
  const width=104, height=34
  const {nodes}=forsPath(tree.position,{width,height},true)
  return <button type="button" className="diagram-preview fs-path-preview" onClick={open}
    title={`Follow ${FORS_HEIGHT} hashes from leaf ${tree.position} to root ${tree.number}.`}
    aria-label={`Open tree ${tree.number}, ${FORS_HEIGHT} hashes from leaf ${tree.position}`}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {forkHeights.map(i=>{
        const {y,sibling}=nodes[i-1]
        const parent=nodes[i]
        return <g key={i}>
          <path d={`M${sibling} ${y}L${parent.x} ${parent.y}`} stroke="var(--node-stroke)"/>
          <circle cx={sibling!} cy={y} r="1.2" fill="var(--node-strong)"/>
        </g>
      })}
      <polyline points={nodes.map(({x,y})=>x+','+y).join(' ')} fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinejoin="round"/>
      <rect x={nodes[0].x-2} y={nodes[0].y-2} width="4" height="4" rx=".6" fill="currentColor"/>
      <circle cx={nodes[FORS_HEIGHT].x} cy={nodes[FORS_HEIGHT].y} r="2.5" fill="currentColor"/>
    </svg>
    <span>Open tree {tree.number} <Icon name="right" size={14}/></span>
  </button>
}

type Props = {
  branch:ForsTree, step:number, edited:boolean, changedBit:number|null, jump:(frame:number)=>void,
  digest:()=>void, secret:()=>void, inspect:(height:number)=>void, sibling:(height:number)=>void
}

export function ForsPath({branch,step,edited,changedBit,jump,secret,inspect,sibling,digest}:Props) {
  const scene = useScene()
  const {nodes,pitch,radius:r} = forsPath(branch.position,scene)
  const first = nodes[0], top = nodes[FORS_HEIGHT]
  const h = step-1
  const clamp = (x:number,pad:number)=>Math.max(pad,Math.min(x,scene.width-pad))
  const hit = Math.max(24,Math.min(32,pitch))
  const compact = scene.width<460
  const pair = h>0 ? nodes[h-1] : null
  const guideEnd = pair ? Math.min(pair.x,pair.sibling!)-(pair.bit ? 44 : 21) : 0
  const side = (i:number)=>nodes[i-1].bit ? 'left' : 'right'
  return <div className={'fs-proof fs-scene'+(edited?' changed':'')} role="group"
    aria-label={`Tree ${branch.number}, authentication path for leaf ${branch.position}`}>
    <div className="fs-ruler" role="group" aria-label="Leaf index in binary. Start with the bottom bit">
      <button className="fs-ruler-title" onClick={digest} aria-controls="calculation-panel">13 bits <Icon name="inspect" size={12}/></button>
      {forkHeights.slice().reverse().map(i=>{
        const {bit,y}=nodes[i-1]
        const direction = bit?'right':'left'
        return <button key={i} style={{top:y,height:hit}}
          aria-label={`Step ${i}, bit ${bit}, current node on the ${direction}`}
          aria-current={i===h?'step':undefined} onClick={()=>jump(i+1)}
          className={FORS_HEIGHT-i===changedBit?'flipped':''}>
          <b>{bit}</b>
          <span aria-hidden="true">{bit?'↘':'↙'}</span>
          <small>{bit?'Right':'Left'}</small>
        </button>
      })}
      <span className="fs-ruler-start">Start <span>↑</span></span>
    </div>
    <div className="fs-path" ref={scene.ref}>
      <svg width="100%" height="100%" className="fs-svg" aria-hidden="true">
        <defs><pattern id="fors-stripes" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="5" height="5" fill="var(--paper)"/><path d="M2.5 0v5" stroke="var(--hatch)" strokeWidth="1.5"/>
        </pattern></defs>
        {pair && guideEnd>6 && <path className="fs-trace-bit" d={`M-8 ${pair.y}H${guideEnd}`}/>}
        {step===0 && <path className="fs-start-edge"
          d={connect({x:clamp(first.x,91),y:scene.height-21},{x:first.x,y:first.y+r+2})}/>}
        {forkHeights.map(i=>{
          const child = nodes[i-1]
          const other = {x:child.sibling!,y:child.y}
          return [child,other].map((start,j)=>{
            const d=connect(start,nodes[i],false,.14)
            return <g key={i+'-'+j} data-pair={i===h}>
              <path d={d} className={j?'fs-supplied':'fs-pending'}/>
              {i<=h && <Draw d={d} current={i===h} className={j?'fs-side-flow':'fs-parent-flow'}/>}
            </g>
          })
        })}
        {nodes.map(({x,y,height:i,sibling:s})=><g key={i}>
          {s!==null && <circle className={i===h-1?'fs-stripe active':'fs-stripe'} cx={s} cy={y} r={r-.7}/>}
          <g data-pair={i===h||i===h-1||h<0&&i===0} className={'fs-hash'+(i<=h?' reached':'')+(i===h?' current':'')}>
            {(i===h || i===FORS_HEIGHT) && (i
              ? <circle className="fs-ring" cx={x} cy={y} r={r+3.2}/>
              : <rect className="fs-ring" x={x-r-3} y={y-r-3} width={2*r+6} height={2*r+6} rx={5}/>)}
            {i ? <circle cx={x} cy={y} r={r}/> : <rect x={x-r} y={y-r} width={2*r} height={2*r} rx={3}/>}
            <text x={x} y={y+r*.38} style={{fontSize:Math.min(14,r*1.34)}}>
              {i ? <>H<tspan dy="1" fontSize={Math.min(9,r*.79)}>{i}</tspan></> : 'F'}
            </text>
          </g>
        </g>)}
      </svg>
      <button className="fs-endpoint" style={{left:clamp(top.x,91),top:0}}
        onClick={()=>inspect(FORS_HEIGHT)} aria-controls="calculation-panel">
        Root {branch.number} <code>{prefix(branch.root)}</code> <Icon name="plus" size={13}/>
      </button>
      {forkHeights.map(i=>{
        const p=nodes[i-1]
        return <button key={i} style={{left:p.sibling!,top:p.y,width:hit,height:hit}}
          className={'fs-other '+side(i)} onClick={()=>sibling(i)} aria-controls="calculation-panel"
          aria-label={`Inspect sibling ${i} on the ${side(i)}`}
          data-active={i===h} title={`Inspect sibling ${i}`}>
          <span>S{i}</span>
        </button>
      })}
      {nodes.map((p,i)=><button className="fs-parent" key={i} aria-current={i===h?'step':undefined}
        style={{...loc(p),width:hit,height:hit}}
        onClick={()=>inspect(i)} aria-controls="calculation-panel"
        title={i?'Inspect hash '+i:'Hash the secret value to recover the leaf'}
        aria-label={i?'Inspect hash '+i:'Inspect the leaf hash'}>
        {i>0 && i<FORS_HEIGHT && h===i && !compact &&
          <span className={p.bit?'right':'left'}>{prefix(branch.path[i])} <Icon name="plus" size={12}/></span>}
      </button>)}
      {step===0 ? <button className="fs-endpoint fs-secret-start" style={{left:clamp(first.x,91),bottom:0}} onClick={secret}
        aria-controls="calculation-panel"><strong>Secret</strong> <code>{prefix(branch.preimage)}</code> <Icon name="plus" size={13}/></button>
        : <button className="fs-endpoint" style={{left:clamp(first.x,91),bottom:0}} onClick={()=>inspect(0)}
          aria-controls="calculation-panel">Leaf {branch.position} <code>{prefix(branch.path[0])}</code> <Icon name="plus" size={13}/></button>}
    </div>
  </div>
}
