import { siteLink } from './siteLink.ts'
import { useState, type FocusEvent, type PointerEvent } from 'react'
import { blocks, BlockMark } from './Blocks.tsx'
import { useExample } from './ExampleContext.ts'
import { fxSketch } from './fxSketch.ts'
import type { SigningPath } from './demoSignatures.ts'
import type { FxTree } from './fxmss.ts'
import { keyLayout } from './generationPlan.ts'
import type { HyperExample } from './hyperPath.ts'
import { Header } from './Lesson.tsx'
import { Icon } from './Icons.tsx'
import './introduction.css'

type Block = typeof blocks[number]['id']
const guidance:Record<Block,string> = {
  adrs:'An address (ADRS) identifies a step in a chain or a node in a tree.',
  wots:'WOTS+C signs once with the chains under a single leaf.',
  fxmss:'FXMSS ties eight one-time keys to the stateful root.',
  fors:'FORS signs the message digest at the base of the stateless path.',
  'wots-tw':'WOTS-TW signs the FORS key and each root below the top layer.',
  hypertree:'The hypertree connects five layers to the stateless root.',
}

const bytes = (n:number) => n.toLocaleString('en-US')+' bytes'
const curve = (x:number,y:number,toX:number,toY:number) => {
  const mid = (y+toY)/2
  return `M${x} ${y}C${x} ${mid} ${toX} ${mid} ${toX} ${toY}`
}

// Keep the root aligned with the public key and show the selected path.
function Stateful({tree}:{tree:FxTree}) {
  const {slot}=useExample()
  const {rows:layout,balanced,depth}=fxSketch(tree.shape,slot)
  const rows=layout.map(row=>row.map(node=>({
    ...node, x:balanced?node.x*240:120-14*node.depth+node.index*(125-node.depth*10),
    y:12+node.y*132,
  })))
  return <svg className="start-tree start-sf" viewBox="0 0 240 184" aria-hidden="true">
    {rows.slice(1).map((row,d)=>row.map(({x,y,on},i)=>{
      const parent=rows[d][i>>1]
      return <path key={d+'-'+i} className={on?'start-route':''} style={{animationDelay:Math.max(0,depth-d-1)*90+'ms'}} d={curve(x,y,parent.x,parent.y)} pathLength="1"/>
    }))}
    {rows.flat().filter(n=>n.slot!==undefined).map(({x,y,on},i)=><g key={i} transform={`translate(${x} ${y})`} className={on?'chain-bundle source':'chain-bundle'}>
      {[-8,-4,0,4,8].map(offset=><path key={offset} d={`M0 0Q0 10 ${offset} 18V34`}/>)}
      <path d="M-8 20v14m4-14v14m4-14v14m4-14v14m4-14v14" strokeWidth="2.6" strokeDasharray="2 3"/>
    </g>)}
    <circle cx="120" cy="12" r="10" className="halo"/>
    {rows.map((row,d)=>row.map(({x,y,on},i)=>
      <circle key={d+'-'+i} cx={x} cy={y} r={d===0?6.5:row[i].slot!==undefined?5.1:4.4} className={on?'start-selected':''}/>))}
  </svg>
}

// Fold each XMSS tree into four groups of 128 keys. The dashed links
// follow the actual group chosen in each of the five layers.
function Stateless({sample}:{sample:HyperExample}) {
  const layers=sample.proof.layers.toReversed()
  const offset=(i:number)=>(i-1.5)*16
  return <svg className="start-tree start-sl" viewBox="0 0 240 184" aria-hidden="true">
    {layers.map(({key},i)=>{
      const y=12+i*30
      const group=key>>7
      const leaves=[0,1,2,3]
      const parentGroup=i ? layers[i-1].key>>7 : undefined
      const left=parentGroup===0?1:0
      const right=parentGroup===3?2:3
      return <g key={i} transform={`translate(120 ${y})`} style={{animationDelay:(4-i)*82+'ms'}}>
        {i===0 && <circle r="10" className="halo"/>}
        {i>0 && [-1,1].map(side=><g key={side} className="distant">
          <path d={curve(78*side,0,offset(side<0?left:right),-14)}
            strokeDasharray="2 3"/>
          <g transform={`translate(${side*78} 0)`}>
            <path d="M-24 16l8-8 8 8M-16 8L0 0 16 8M8 16l8-8 8 8"/>
            <circle r="2.7"/>
            {leaves.map(n=><circle key={n} cx={offset(n)} cy="16" r="1.9"/>)}
          </g>
        </g>)}
        {[-16,16].map((x,j)=><path key={j} d={`M${x} 8L0 0`} className={j===(group>>1)?'start-route':''} pathLength="1"/>)}
        {leaves.map(j=><path key={j} d={`M${offset(j)} 16L${j<2?-16:16} 8`} className={j===group?'start-route':''} pathLength="1"/>)}
        <path className="bridge" d={curve(0,30,offset(group),16)} strokeDasharray="2.5 2.4"/>
        {leaves.map(j=><circle key={j} cx={offset(j)} cy="16" r="2.3" className={j===group?'start-selected':''}/>)}
        <circle r={i?3.1:6.5} className="start-selected"/>
      </g>
    })}
    <g className="source start-forest">
      {sample.proof.forest.trees.map((_,i)=>{
        const x=120+(i-4.5)*14
        return <g key={i}>
          <path d={curve(x,174,120,162)}/>
          <path d={`M${x-5} 182l5-8 5 8`}/>
          <circle cx={x} cy="174" r="1.85"/>
        </g>
      })}
      <rect x="113" y="160" width="14" height="4" rx="1"/>
    </g>
  </svg>
}

function PathFigure({tree,sample,preview,path,choose}:{
  tree:FxTree, sample:HyperExample, preview?:Block, path:SigningPath, choose:(path:SigningPath)=>void
}) {
  const [expanded,show]=useState(false)
  const {slot}=useExample()
  const length=tree.proofs[slot].bytes+18
  const key=keyLayout(tree).public
  const [seed,sl,sf]=key.parts
  return <section data-preview={preview} className="start-figure" aria-label="Compare two signatures for the same message"
    onKeyDown={e=>{if(e.key==='Escape')show(false)}}>
    <div className="start-key">
      <button onClick={()=>show(!expanded)} aria-expanded={expanded} aria-controls="start-seed start-stateful start-stateless">
        Public key <span>{bytes(key.bytes)}</span> <Icon name={expanded?'minus':'plus'} size={14}/>
      </button>
      <div hidden={!expanded} id="start-seed">{seed.label} <span>{bytes(seed.end-seed.start)}</span></div>
    </div>
    <div className="start-options" role="radiogroup" aria-label="Signing path">
      {(['stateful','stateless'] as const).map(id=>{
        const left=id==='stateful'
        const root=left?sf:sl
        return <label key={id} data-path={id} data-active={id===path}>
          <svg className="start-fork" viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true">
            <path d="M120 41V34C120 10 240 33 240 0"/>
          </svg>
          <span className="start-root" id={'start-'+id} hidden={!expanded}>
            {root.label} <small>{bytes(root.end-root.start)}</small>
          </span>
          {left?<Stateful tree={tree}/>:<Stateless sample={sample}/>}
          <span className="start-choice">
            <input type="radio" name="signing-path" value={id} checked={id===path} onChange={()=>choose(id)}
              aria-labelledby={'choice-'+id} aria-describedby={'size-'+id}/>
            <span id={'choice-'+id}>{left?'Stateful':'Stateless'}</span>
          </span>
          <span id={'size-'+id} className="start-bytes">{(left?length:sample.sig.length).toLocaleString('en-US')}-byte signature</span>
        </label>
      })}
    </div>
  </section>
}

export function Introduction({tree,sample}:{tree:FxTree,sample:HyperExample}) {
  const [path,pick]=useState<SigningPath>(()=>history.state?.overviewPath==='stateless'?'stateless':'stateful')
  function choose(id:SigningPath){
    history.replaceState({...history.state,overviewPath:id},'')
    pick(id)
  }
  const [preview,point]=useState<Block>()
  function previewBlock(id:Block) {
    return {
      onPointerEnter:(e:PointerEvent)=>{if(e.pointerType==='mouse')point(id)},
      onPointerLeave:()=>point(undefined),
      onFocus:(e:FocusEvent)=>{if(e.currentTarget.matches(':focus-visible'))point(id)},
      onBlur:()=>point(undefined),
    }
  }
  return <>
    <Header page="overview" path={path}/>
    <main className="start-page">
      <div className="start-hero">
        <div className="start-copy">
          <h1>One public key.<br/><em>Two ways to sign.</em></h1>
          <p>SHRINCS is a proposal for Bitcoin signatures that use hash functions to resist quantum attacks.</p>
          <div className="start-actions">
            <a className="start-go" {...siteLink('#key-generation')} aria-description="Start with key generation.">
              Open playground <span aria-hidden="true">→</span>
            </a>
            <a className="start-learn" {...siteLink('#learn')}>Start lessons <span aria-hidden="true">→</span></a>
          </div>
        </div>
        <PathFigure tree={tree} sample={sample} preview={preview} path={path} choose={choose}/>
      </div>
      <nav className="start-index" aria-labelledby="start-blocks">
        <h2 id="start-blocks">Building blocks</h2>
        <div>
          {blocks.map(({id,href,title,description,path})=>
            <a key={id} {...siteLink(href)} data-path={path} aria-description={guidance[id]} {...previewBlock(id)}>
              <BlockMark id={id}/>
              <strong>{title} <span aria-hidden="true">→</span></strong>
              <small>{description}</small>
            </a>
          )}
        </div>
      </nav>
    </main>
  </>
}
