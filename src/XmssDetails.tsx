import './statelessRoot.css'
import { useEffect, useState } from 'react'
import { BipCode } from './BipCode.tsx'
import { chainSteps, step, tipSteps, xmssSteps } from './bipSteps.ts'
import { HashFlow, addressTopic } from './HashFlow.tsx'
import { Icon } from './Icons.tsx'
import { hex } from './wots.ts'
import { TIP } from './proofSteps.ts'
import { buildTwKey, leafRange, topInput, TW_CHAINS, type TwKey } from './xmss.ts'

const chains = Array.from({length:TW_CHAINS}, (_,i) => i)

export function XmssHash({parts,height,index,result,layer,keypair,labels}: {
  parts:Uint8Array[],height:number,index:number,result:string,layer:number,keypair?:number,labels?:[string,string]
}) {
  const [, ,left,right] = parts
  const range = leafRange(height,index)
  function childLabel(i:number) {
    const child = 2*index+i
    if (height === 1 && child === keypair) return 'Leaf '+child
    const name = labels ? labels[i]+' · ' : ''
    return name + (height === 1 ? 'leaf ' : 'leaves ') + leafRange(height-1,child)
  }
  return <>
    {!labels && <p>Hash the left child followed by the right child. The result covers leaves {range}.</p>}
    <HashFlow parts={parts} result={result} initialTopic={labels ? undefined : 2}
      caption={height === 9 ? layer === 4 ? 'Stateless root' : 'Layer '+layer+' root' : labels ? 'H'+height : 'Parent of leaves '+range}
      address={addressTopic(parts[1],'XmssTree',`h ${height} · i ${index}`)}
      input={{label:'Children', symbol:'M_2', preview:'16 B + 16 B', meta:'Left ∥ right · 32 bytes',
        content:<>{labels && <p>Hash the left child first, then the right. The result covers leaves {range}.</p>}<div className="tw-children">{[left,right].map((value,i) =>
          <div key={i}><span>{i ? 'Right' : 'Left'} · {childLabel(i)}</span>
            <code>{hex(value)}</code></div>)}</div></>}}
      operand={labels?.join(' ∥ ')??'left ∥ right'}
      explanation="The address identifies this parent by layer, tree, height and index."/>
    <div className="hash-source"><BipCode steps={keypair!==undefined?xmssSteps(keypair,height):[
      step('xmssNode','Parent','node_height = '+height+'   ·   node_index = '+index),
      step('H','H'),step('XmssTree','ADRS'),
    ]}/></div>
  </>
}

function Tips({data}: {data:TwKey}) {
  const [chain, pick] = useState(0)
  const parts = topInput.leaf(data.key,data.tips)
  return <>
    <p>Take position 15 from each chain in order. T_sl hashes the 35 tips into one 16-byte WOTS-TW public key.</p>
    <HashFlow parts={parts} result={hex(data.leaf)} initialTopic={2} caption={'XMSS leaf '+data.key}
      address={addressTopic(parts[1],'WotsTwPk','key '+data.key)}
      input={{label:'35 tips',symbol:'M_l',preview:'560 B',meta:'35 × 16 bytes',
        content:<div className="tw-tips">
          <div role="group" aria-label="Chain tips in order">{chains.map(i =>
            <button key={i} aria-label={'Tip '+i} onClick={() => pick(i)} aria-pressed={chain === i}>{i}</button>)}</div>
          <span>Tip {chain} · bytes {chain*16}–{chain*16+15}</span><code>{hex(data.tips[chain])}</code>
        </div>}}
      operand="35 tips" />
    <div className="hash-source"><BipCode steps={tipSteps(true,true)}/></div>
  </>
}

type Point = {chain:number, position:number}

function TwStep({data, point, select, topic}: {
  data:TwKey, point:Point, select:(p:Point) => void, topic?:number
}) {
  const {chain,position} = point
  const row = data.rows[chain]
  const start = position === 0
  const parts = start ? topInput.start(data.key,chain) : topInput.step(data.key,chain,position-1,row[position-1])
  return <div className="tw-step">
    <div className="kg-selectors">
      <label>Chain <select value={chain} onChange={e => select({...point,chain:Number(e.target.value)})}>
        {chains.map(i => <option key={i}>{i}</option>)}
      </select></label>
      <div className="tw-stepper">
        <button aria-label="Previous position" disabled={start} onClick={() => select({chain,position:position-1})}><Icon name="left" size={15}/></button>
        <span>Position {position}</span>
        <button aria-label="Next position" disabled={position === TIP} onClick={() => select({chain,position:position+1})}><Icon name="right" size={15}/></button>
      </div>
    </div>
    <p>{start ? 'A pseudorandom function (PRF) derives this start from both seeds and a unique address.'
      : `F hashes position ${position-1} with its address to give ${position === TIP ? 'the tip at position 15' : 'position '+position}.`}</p>
    <HashFlow parts={parts} initialTopic={topic} result={hex(row[position])}
      caption={position === TIP ? 'Tip of chain ' + chain : 'Position ' + position}
      address={addressTopic(parts[1],start ? 'WotsTwPrf' : 'WotsTwHash',`key ${data.key} · ${chain}`)}
      input={{label:start ? 'Secret seed' : 'Position '+(position-1),symbol:start?'sk_seed':'M_1',preview:hex(parts[2]).slice(0,8)+'…',
        meta:start ? '16 bytes' : 'Position '+(position-1)+' · 16 bytes',
        content:<><p>{start ? 'The same demonstration seed supplies every chain. Changing the key or chain number changes the start.'
          : 'The previous hash supplied these 16 bytes. The step in the address is its position.'}</p><code>{hex(parts[2])}</code></>}}
      explanation={start ? 'Type 5 selects the WOTS-TW starting value.' : 'Type 0 selects a single WOTS-TW chain step.'}/>
    <div className="hash-source"><BipCode steps={chainSteps(true,chain,position)}/></div>
  </div>
}

export function TwInspector({index,position,leaf=false,topic}: {index:number,position:number,leaf?:boolean,topic?:number}) {
  const [data, setData] = useState<TwKey | null>()
  const [point, select] = useState({chain:0,position})
  useEffect(() => {
    let active = true
    buildTwKey(index).then(key => {if (active) setData(key)}, () => {if (active) setData(null)})
    return () => {active = false}
  }, [index])
  if (!data) return <p role="status">{data === null ? 'Unable to calculate the chains.' : 'Computing the 35 chains…'}</p>
  if (leaf) return <Tips data={data}/>
  return <TwStep data={data} point={point} select={select} topic={topic}/>
}
