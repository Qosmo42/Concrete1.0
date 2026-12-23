import { useDemo } from './useDemo.ts'
import { HEIGHT, LEAVES, fingerprint } from '../merkle.ts'
import type { FxNode, FxTree } from '../fxmss.ts'
import { advanceDemo, leafStatus, signingChoice, startDemo, type CounterDemo } from '../signingState.ts'
import { Actions, Arrow, Check, KeyIcon, Print, Reset } from './Illustrations.tsx'
import type { ExampleProps } from './course.ts'

const x=(node:FxNode)=>(node.index+.5)*800/(2**node.depth)
const y=(node:FxNode)=>node.depth*90
const level=(node:FxNode)=>HEIGHT-node.depth

function branch(node:FxNode,parent:FxNode) {
  const mid=(y(node)+y(parent))/2
  return 'M'+x(node)+' '+y(node)+'C'+x(node)+' '+mid+' '+x(parent)+' '+mid+' '+x(parent)+' '+y(parent)
}

type TreeProps={tree:FxTree,height:number,select?:(slot:number)=>void,slot?:number,compact?:boolean}
function Tree({tree,height,select,slot=0,compact=false}:TreeProps) {
  const route=tree.proofs[slot]
  const proof=!!select
  const neighbor=(node:FxNode)=>route.siblings.includes(node)
  const path=(node:FxNode)=>route.path.includes(node)
  const relevant=(node:FxNode)=>!proof||path(node)||neighbor(node)
  const nodes=tree.rows.flat().filter(node=>!compact||relevant(node))
  return <div className="lr-branches" data-proof={proof} role={proof?'group':'img'}
    aria-label={proof?'Select a leaf to trace a proof':'A tree of eight keys. '+height+' of three levels built.'}>
    <svg viewBox="0 0 800 270" preserveAspectRatio="none" aria-hidden="true">
      {nodes.filter(node=>node.depth>0).map(node=>{
        const parent=tree.rows[node.depth-1][Math.floor(node.index/2)]
        const ready=level(parent)<=height
        const state=!relevant(node)?'muted':ready?(proof||height===level(parent)?'active':'past'):'waiting'
        return <path key={node.depth+'-'+node.index} d={branch(node,parent)} data-state={state} pathLength="1"/>
      })}
    </svg>
    {nodes.map(node=>{
      const label=node.slot
      const sibling=proof&&neighbor(node)
      const state=!relevant(node)?'muted':sibling?'sibling':level(node)>height?'waiting':
        proof||level(node)===height?'active':'past'
      const name=label!==undefined?'Leaf '+label:!node.depth?'Root':'Parent'
      const content=<>
        {sibling?<span>S{level(node)+1}</span>:state==='waiting'?null:<Print value={fingerprint(node.digest)} columns={16}/>}
        {label!==undefined&&<b>{label}</b>}
        {node.depth===0&&<b>Root</b>}
      </>
      const props={className:'lr-node',style:{left:x(node)/8+'%',top:y(node)/2.7+'%'},'data-state':state,
        'data-root':!node.depth,title:state==='waiting'?name:name+' · '+node.digest}
      return select&&label!==undefined&&!compact?
        <button key={label} {...props} aria-label={'Leaf '+label} aria-pressed={label===slot} onClick={()=>select(label)}>{content}</button>:
        <div key={node.depth+'-'+node.index} {...props}>{content}</div>
    })}
  </div>
}

export function Trees({data}:ExampleProps) {
  const [height,set]=useDemo('level',0)
  const count=LEAVES>>height
  const complete=height===HEIGHT
  return <div className="lr-trees">
    <Tree tree={data.tree} height={height}/>
    <div className="lr-actions">
      <div className="lr-levels" role="group" aria-label="Levels built">
        {['8 leaves','4 hashes','2 hashes','1 root'].map((name,i)=>
          <button key={i} aria-pressed={height===i} onClick={()=>set(i)}>{name}</button>)}
      </div>
      <button className="lr-button" onClick={()=>set(complete?0:height+1)}>
        {complete?'Start over':count===2?'Hash final pair':'Hash '+count/2+' pairs'}<Arrow/>
      </button>
    </div>
    <div className="lr-response" role="status">
      <strong>{complete?'Eight keys share one root':!height?'Each leaf holds a public key':count+' parent hashes remain'}</strong>
      <p>{complete?'Every leaf contributes to this last hash. Bob can now check any of the eight keys against one trusted root.':
        height===0?'Hash each pair of neighbors together to get one value above them, called their parent.':
        count===2?'Hash these last two values together to make the root.':
        'Pair the four new hashes the same way. Each pair gives one parent in the next row.'}</p>
    </div>
  </div>
}

export function LeafProof({data,slot,pick}:ExampleProps&{slot:number,pick:(i:number)=>void}) {
  const [compact,hide]=useDemo('compact',false)
  const [height,set]=useDemo('rebuilt',0)
  const proof=data.tree.proofs[slot]
  const complete=height===HEIGHT
  const match=proof.hashes[height]===data.tree.root.digest
  const side=complete?'':proof.siblings[height].index%2?'right':'left'
  return <div className="lr-trees">
    <Tree tree={data.tree} height={height} slot={slot} compact={compact} select={n=>{pick(n);set(0)}}/>
    <div className="lr-actions">
      <button className="lr-button" onClick={()=>set(complete?0:height+1)}>
        {complete?'Trace again':'Hash with S'+(height+1)}<Arrow/>
      </button>
      <button className="lr-text" aria-pressed={compact} onClick={()=>hide(!compact)}>
        {compact?'Show full tree':'Hide unused branches'}
      </button>
    </div>
    <div className="lr-response" role="status">
      {complete?<strong className="lr-verdict" data-ok={match}><Check ok={match}/>{match?'Root matches':'Root differs'}</strong>:
        <strong>Leaf {slot} · {height} of {HEIGHT} pairs hashed</strong>}
      <p>{complete?'This is FXMSS. A one-time signature and three neighboring hashes connect leaf '+slot+' to the published root.':
        'Alice supplies the striped neighbors S1, S2 and S3. Place S'+(height+1)+' on the '+side+' for the next hash.'}</p>
    </div>
  </div>
}

export function OneTimeKeys({run}:{run:CounterDemo}){
  const lost=run.next===null
  return (
    <ol className="lr-keys" aria-label="One-time keys">
      {Array.from({length:LEAVES},(_,slot)=>{
        const state=leafStatus(run,slot)
        return <li key={slot} data-state={state}>
          <b>{slot}</b><span>{lost?'?':<KeyIcon/>}</span>
          <small>{lost?'Unknown':state==='spent'?'Spent':state==='next'?'Next':'Unused'}</small>
        </li>
      })}
    </ol>
  )
}

export function Counter({run,update}:{run:CounterDemo,update:(next:CounterDemo)=>void}) {
  const next=signingChoice(run)
  const lost=run.next===null
  const used=run.next===LEAVES
  return <div className="lr-counter" data-stopped={next===null}>
    <div className="lr-count">
      <span>Saved counter</span><strong>{lost?'?':run.next}</strong><Arrow/>
      <b>{lost?'No reliable count':used?'All keys spent':'Use key '+run.next+' next'}</b>
    </div>
    <OneTimeKeys run={run}/>
    <Actions>
      {next!==null&&<><button className="lr-button" onClick={()=>update(advanceDemo(advanceDemo(run,'save'),'sign'))}>Sign once <Arrow/></button>
        <button className="lr-text" onClick={()=>update(advanceDemo(run,'lose'))}>Lose count</button></>}
      {(run.next!==0)&&<Reset onClick={()=>update(startDemo(0))} label="Restart demo"/>}
    </Actions>
    <div className="lr-response" aria-live="polite">
      <strong>{next===null?'Same public key, different path':run.next===0?'One key per signature':'Key '+(next-1)+' is now spent'}</strong>
      <p>{next===null?<>
        {lost?'Alice can’t tell which keys are unused.':'Alice has spent all eight keys.'} She leaves this tree behind. She can still sign using a separate set of trees.</>:
        run.next===0?'Sign once to spend a key. Watch the counter move to the next unused one.':
        'Before releasing the signature, Alice saves '+next+' so she never chooses the same key twice.'}</p>
    </div>
  </div>
}
