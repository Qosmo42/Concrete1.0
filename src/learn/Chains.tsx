import type { KeyboardEvent } from 'react'
import { useDemo, useDisclosure } from './useDemo.ts'
import { fingerprint } from '../merkle.ts'
import { chainOperation } from '../wots.ts'
import { Icon } from '../Icons.tsx'
import { Actions, Arrow, PositionChoice, Print, Reset } from './Illustrations.tsx'
import { openingChain, type ExampleProps } from './course.ts'

const end=15
type Row=ExampleProps['data']['tree']['proofs'][0]['chains']['rows'][number]

// A group of many values gets a single stop in the tab order.
export function moveAlong(e:KeyboardEvent<HTMLDivElement>){
  if(e.altKey||e.metaKey||e.ctrlKey)return
  const buttons=Array.from(e.currentTarget.querySelectorAll('button'))
  const here=buttons.indexOf(e.target as HTMLButtonElement)
  if(here<0)return
  const columns=buttons.findIndex(b=>b.offsetTop!==buttons[0].offsetTop)
  const i={ArrowLeft:here-1,ArrowRight:here+1,Home:0,End:buttons.length-1,
    ArrowUp:columns>0?here-columns:undefined,ArrowDown:columns>0?here+columns:undefined}[e.key]
  if(i===undefined)return
  e.preventDefault()
  const next=buttons[Math.min(buttons.length-1,Math.max(0,i))]
  next.focus()
  next.click()
}

function Value({value,title}:{value?:string,title:string}){
  return <div className="lr-value">
    <span>{title}</span>
    <div className="lr-stamp" title={value}>{value&&<Print value={fingerprint(value)} columns={16}/>}</div>
    <code>{value?value.slice(0,8)+'…':'—'}</code>
  </div>
}

function Chain({row,position,select}:{row:Row,position:number,select?:(i:number)=>void}){
  const start=select?0:row.start
  return <div className="lr-track" role={select?'group':'img'}
    aria-label={select?'Chain positions, 0 through 15':'Chain '+row.index+', reveal position '+start+', reached '+position}
    onKeyDown={select?moveAlong:undefined}>
    {row.hashes.map((hash,i)=>{
      const state=i<start?'hidden':i===start&&!select?'signature':i===position?'current':i<position?'done':'future'
      const label=<><small>{i}</small><i style={{animationDelay:select?'0s':Math.max(0,i-start)*.036+'s'}}>
        {(state==='done'||state==='current')&&<Print value={fingerprint(hash.slice(0,32))} columns={16}/>}
      </i></>
      return select?<button key={i} aria-label={'Position '+i} aria-pressed={position===i} tabIndex={position===i?0:-1}
        data-state={state} onClick={()=>select(i)}>{label}</button>:
        <span key={i} data-state={state}>{label}</span>
    })}
    <b className="lr-start">Secret</b><b className="lr-tip">Tip</b>
  </div>
}

export function Chains({data}:ExampleProps){
  const [position,select]=useDemo('position',0)
  const chains=data.tree.proofs[0].chains
  const row=chains.rows[openingChain]
  const previous=Math.max(position-1,0)
  const atEnd=position===end
  return <div className="lr-chain">
    <div className="lr-transform" key={position}>
      <Value title={previous?'Position '+previous:'Secret start'} value={row.hashes[previous].slice(0,32)}/>
      <div className="lr-process"><span>Hash</span><Arrow/></div>
      <Value title={atEnd?'Tip · 15':'Position '+(position||1)}
        value={position?chainOperation(chains,row.index,position).digest.slice(0,32):undefined}/>
    </div>
    <Chain {...{row,position,select}}/>
    <div className="lr-actions">
      <button className="lr-button" onClick={()=>select(atEnd?0:position+1)}>
        {atEnd?<><Icon name="replay" size={15}/>Start over</>:<>{position?'Hash again':'Hash once'}<Arrow/></>}
      </button>
      {atEnd?<button className="lr-text" onClick={()=>select(end-1)}>Inspect step {end-1}</button>:
        <button className="lr-text" onClick={()=>select(end)}>Jump to the tip</button>}
    </div>
    <div className="lr-response" role="status">
      <strong>{atEnd?'15 hashes make one chain tip':position?'Step '+position+' of 15':'One secret, 15 steps'}</strong>
      <p>{atEnd?'Anyone can hash forward from a value they receive. Recovering an earlier value would be impractical.':
        position?'Watch the pattern on the right. Hash again and it becomes the input on the left.':
        'Try a step. SHRINCS hashes the previous value with a public seed and the address of the step.'}</p>
    </div>
  </div>
}

export function OneTime({data,which,pick}:ExampleProps&{which:number,pick:(index:number)=>void}){
  const [done,finish]=useDemo('done',false)
  const [all,expand]=useDisclosure('sum','lr-positions')
  const {chains}=data.tree.proofs[0]
  const row=chains.rows[which]
  const left=end-row.start
  const {message,proof}=data.original.stateful
  if(proof.kind!=='stateful')throw new Error('Expected a WOTS+C proof')
  return <div className="lr-once">
    <div className="lr-digits">
      <div className="lr-from"><strong>“{message}”</strong><Arrow/></div>
      <div className="lr-numbers" role="group" aria-label="Choose one of 32 chains" onKeyDown={moveAlong}>
        {chains.rows.map(({start,index})=><button key={index} aria-pressed={index===which} tabIndex={index===which?0:-1}
          aria-label={'Chain '+index+', position '+start} onClick={()=>pick(index)}>{start}</button>)}
      </div>
      <button className="lr-text lr-sum" aria-expanded={all} aria-controls="lr-positions" onClick={expand}>
        Sum {chains.sum}<Icon name={all?'minus':'plus'} size={15}/>
      </button>
    </div>
    <div id="lr-positions" hidden={!all}>
      <PositionChoice source="Trial hash" binary={fingerprint(proof.mapped)} index={which}/>
      <p className="lr-reveal">Alice tries different numbers with the message hash until the 32 positions add up to {chains.sum}.
        She sends the trial number ({proof.counter}) so Bob can find the same positions.</p>
    </div>
    <div className="lr-chain-choice" role="status" aria-atomic="true">
      <strong>Chain {which}</strong><span>Value at {row.start}</span>
      <span>{left?'Bob hashes '+left+(left===1?' time':' times'):'Already at the tip'}</span>
    </div>
    <Chain key={which} row={row} position={done?end:row.start}/>
    <Actions>
      {done?<><div className="lr-join">
        <span>32 tips</span><Arrow/><b>Hash together</b><Arrow/>
        <span className="lr-leaf-print"><Print value={fingerprint(chains.publicKey)} columns={16}/>One public key</span>
      </div><Reset label="Reset" onClick={()=>finish(false)}/></>:
        <button className="lr-button" onClick={()=>finish(true)}>Finish all 32 chains <Arrow/></button>}
    </Actions>
    <div className="lr-response" role="status">
      <strong>{done?'One key signs one message':'One value per chain'}</strong>
      <p>{done?'Bob hashes all 32 tips to get one WOTS+C public key. Alice needs new chains for her next message.':
        'Pick a number. Alice sends the striped value. Bob uses it to finish the chain.'}</p>
    </div>
  </div>
}
