import { useState, type CSSProperties } from 'react'
import { Icon } from './Icons.tsx'
import { BytePattern } from './MessageGraph.tsx'
import { moveInRow } from './MessageBytes.tsx'
import type { Attempt, Mapping } from './messageTrace.ts'
import type { MessageExperiment } from './useMessageExperiment.ts'
import './grinding.css'

type Search=MessageExperiment['search']
type Inspect=(operand:number)=>void
type Props={lab:MessageExperiment,close:()=>void,inspect:Inspect,choice?:number}

// This is a hypothetical change to two positions of the winning attempt.
// The actual hash, signature and positions in the chart stay untouched.
function Balance({positions}:{positions:number[]}){
  const [moved,move]=useState(false)
  const up=positions.findIndex(n=>n<15)
  const down=positions.findIndex((n,i)=>i!==up&&n>0)
  return <div className="gd-balance">
    <div>
      <button aria-pressed={moved} onClick={()=>move(!moved)}>
        <Icon name={moved?'replay':'plus'} size={13}/>{moved?'Undo move':'Advance chain '+up}
      </button>
      <span>Sum <code>240</code></span>
    </div>
    {[up,down].map((i,row)=>{
      const start=positions[i],end=start+(moved?(row?-1:1):0)
      return <div className="gd-chain" key={i}>
        <span>Chain {i}</span>
        <span aria-hidden="true">{Array.from({length:16},(_,n)=>
          <i data-now={n===end} data-was={n===start} key={n}/>)}</span>
        <code>{start}{moved&&<> → <b>{end}</b></>}</code>
      </div>
    })}
    <span className="sr-only" aria-live="polite">{moved?'Chain '+up+' rises by one. Chain '+down+' falls by one. The sum stays 240.':'Original positions restored.'}</span>
  </div>
}

function WhySum({match,attempt}:{match?:number,attempt?:Attempt}){
  return <div className="gd-why" id="gd-why">
    <div><code>32 × (0 + 15) / 2 = 240</code>
      <p>Each position ranges from 0 to 15. For 32 chains the most likely total is halfway between 0 and 480.</p>
      <p>A fixed sum replaces the checksum chains. If one position goes up, another must go down. Hashing only moves forward.</p>
    </div>
    {attempt&&<div>
      <p>Try a change to two positions from counter {match}.</p>
      <Balance key={attempt.mapped} positions={attempt.positions}/>
    </div>}
  </div>
}

// Each bar is one chain, grouped in the same byte pairs as the equation.
function Positions({mapping,lab,open,inspect}:{mapping:Mapping,lab:MessageExperiment,open:boolean,inspect:Inspect}) {
  const {pair,focusPair}=lab
  const select=(n:number)=>{
    focusPair(n)
    inspect(-1)
  }
  return <div className="gd-positions">
    <span className="gd-label">32 chain positions <span>· 0–15</span></span>
    <div role="group" aria-label="Chain positions by output byte">
      {Array.from({length:16},(_,i)=>{
        const [a,b]=mapping.positions.slice(i*2,i*2+2)
        return <button key={i} aria-pressed={open&&pair===i} tabIndex={pair===i?0:-1}
          title={'Byte '+i+' · '+mapping.mapped.slice(i*2,i*2+2)+' → '+a+', '+b}
          aria-label={'Byte '+i+', chain '+2*i+' at '+a+', chain '+(2*i+1)+' at '+b}
          aria-controls="ah-ingredient" onClick={()=>select(i)} onKeyDown={e=>moveInRow(e,i,16,select)}>
          {[a,b].map((v,j)=><span key={j}><i style={{'--level':(100*v/15)+'%'} as CSSProperties}/><code>{v}</code></span>)}
        </button>
      })}
    </div>
  </div>
}

function Trial({mapping,lab,choice,inspect}:Omit<Props,'close'>&{mapping:Mapping}){
  const {counter,sum,match}=mapping
  const {search,trace:{values,edit}}=lab
  const verifying=edit.bit!==undefined
  const met=sum===240
  const status=verifying?(met?'Sum matches':'Sum mismatch'):counter===match?'First match':
    met?'Later match':Math.abs(sum-240)+(sum<240?' too low':' too high')
  return <div className="gd-flow">
    <div className="gd-inputs">
      <button className="gd-hash gd-digest" onClick={()=>inspect(3)} aria-pressed={choice===3}
        aria-controls="ah-ingredient" aria-label="Inspect the fixed digest">
        <span className="gd-label">{verifying?'Digest with R′':'Fixed digest'}</span>
        <BytePattern value={values.digest}/>
      </button>
      <div className="gd-counter">
        <span className="gd-label">{verifying?'Signed counter':'Counter'}</span>
        <div>
          {!verifying&&<button aria-label={counter>match?"Return to first match":"Previous attempt"} aria-disabled={!search.attempts||!counter}
            onClick={()=>search.select(Math.min(match,counter-1))}><Icon name="left" size={15}/></button>}
          <button className="gd-number" onClick={()=>inspect(5)} aria-pressed={choice===5}
            aria-label={'Inspect counter '+counter+' in bytes'} aria-controls="ah-ingredient">{counter}</button>
          {!verifying&&<button aria-label="Next attempt" aria-disabled={!search.attempts||counter>=match}
            onClick={()=>search.select(counter+1)}><Icon name="right" size={15}/></button>}
        </div>
      </div>
    </div>
    <div className="gd-join" aria-hidden="true"><i/><i/></div>
    <button className="gd-hash gd-h" title="See how each byte selects two chain positions" aria-label="Inspect the 16 bytes from H_grind"
      aria-pressed={choice===-1} aria-controls="ah-ingredient" onClick={()=>inspect(-1)}>
      <b>H_grind <Icon name="inspect" size={13}/></b>
      <BytePattern value={mapping.mapped} focus={choice===-1?lab.pair:undefined}/>
      <span>16 bytes</span>
    </button>
    <div className="gd-arrow" aria-hidden="true"/>
    <Positions {...{mapping,lab,inspect}} open={choice===-1}/>
    <div className="gd-arrow" aria-hidden="true"/>
    <div className="gd-total" data-met={met}>
      <span className="gd-label">Sum</span>
      <strong>{sum}</strong><span>{status}</span>
    </div>
  </div>
}

// The x coordinate is the counter itself, including zero. The last dot is
// the first match. A received signature never runs this search.
function AttemptPlot({attempts,current,select}:{attempts:Attempt[],current:number,select:(n:number)=>void}){
  const last=attempts.length-1
  const span=Math.max(20,Math.ceil(attempts.reduce((n,t)=>Math.max(n,Math.abs(t.sum-240)),0)/10)*10)
  const x=(n:number)=>n/last*100+'%'
  const y=(sum:number)=>60-50*(sum-240)/span
  const outside=current>last
  const selected=Math.min(current,last)
  return <div className="gd-plot">
    <span className="gd-y-label" aria-hidden="true">Sum</span>
    <div className="gd-axis" aria-hidden="true">
      <span>{240+span}</span><span>240</span><span>{240-span}</span>
    </div>
    <div className="gd-points">
      <svg aria-hidden="true" width="100%" height="120">
        {[10,60,110].map(v=><line key={v} x2="100%" y1={v} y2={v} className={v===60?'gd-target':'gd-limit'}/>)}
        {attempts.map(({sum},n)=><g key={n} data-after={n>current} data-chosen={n===current}>
          <line x1={x(n)} x2={x(n)} y1={60} y2={y(sum)}/>
          <circle cx={x(n)} cy={y(sum)} r={n===current?4.3:last>160?1.5:last>65?2.2:3}/>
        </g>)}
        {!outside&&<line x1={x(current)} x2={x(current)} y1={y(attempts[current].sum)+8} y2={115} className="gd-cursor"/>}
        {!outside&&<circle className="gd-ring" cx={x(current)} cy={y(attempts[current].sum)} r={7.5}/>}
      </svg>
      <div className="gd-ticks" aria-hidden="true">
        <span>0</span>
        <span>Counter{!outside&&<> <b>{current}</b></>}</span>
        <span>{last}</span>
      </div>
      <input type="range" min="0" max={last} value={selected} aria-label="Explore the counter search"
        aria-valuetext={'Counter '+selected+', sum '+attempts[selected].sum+(selected===last?', first match':'')}
        onChange={e=>select(e.target.valueAsNumber)}
        onClick={e=>{if(outside)select(e.currentTarget.valueAsNumber)}}/>
    </div>
  </div>
}

function SearchPlot({search,mapping}:{search:Search,mapping:Mapping}){
  const {attempts,select,play,running,paused,stepOnly,failed}=search
  const {counter,match}=mapping
  if(!attempts)return <p className="gd-note" role="status">{failed?'Couldn’t load the counter search.':'Calculating the counter search…'}</p>
  if(!match)return <p className="gd-note">Counter 0 already gives 240. The signer stops after one try.</p>
  const action=running?'Pause':stepOnly?(counter>=match?'Start at 0':'Try next counter'):
    paused?'Resume search':'Search from 0'
  return <div className="gd-history">
    <div className="gd-legend">
      <button data-play className="gd-play" onClick={play}>
        <Icon name={running?'pause':stepOnly?'next':'play'} size={14}/>{action}
      </button>
      <span>Select a dot to inspect that attempt.</span>
      <div aria-live={running?'off':'polite'} aria-atomic="true">
        <span className="sr-only">Counter {counter}, sum {mapping.sum}. </span>
        {counter>match?'Past the first match':<>Try <b>{counter+1}</b> of {attempts.length}</>}
      </div>
    </div>
    <AttemptPlot attempts={attempts} current={counter} select={select}/>
  </div>
}

export function GrindingDiagram({lab,close,inspect,choice}:Props){
  const [why,explain]=useState(false)
  const {search,trace:{mapping,edit}}=lab
  const verifying=edit.bit!==undefined
  return <section id="ah-graph" className="gd" data-running={search.running} aria-labelledby="gd-title" aria-busy={lab.pending}>
    <div className="gd-top">
      <h2 id="gd-title" tabIndex={-1}><span>4</span>WOTS+C grinding</h2>
      <button onClick={close}><Icon name="left" size={15}/>Back to message</button>
    </div>
    <div className="gd-intro">
      <p>{verifying?'You changed R. The verifier checks the signed counter once against the new digest.':
        'Hash the same digest with each counter, starting at 0. Stop at the first sum of 240.'}</p>
      <button onClick={()=>explain(!why)} aria-expanded={why} aria-controls={why?'gd-why':undefined}>
        Why 240? <Icon name={why?'minus':'plus'} size={14}/>
      </button>
    </div>
    {why&&<WhySum match={mapping?.match} attempt={search.attempts?.at(-1)}/>}
    {lab.error?<p className="gd-note" role="alert">Couldn’t calculate the digest. <button onClick={lab.reset}>Reset example</button></p>:
      lab.pending||!mapping?<p className="gd-note" role="status">Calculating the digest…</p>:<>
      <Trial {...{lab,choice,mapping,inspect}}/>
      {verifying?<div className="gd-check">
        <span>Target <code>240</code></span>
        <span>{mapping.sum===240?'The sum passes. The chain values still need verification.':'The sum check fails here.'}</span>
        <button onClick={()=>lab.changeR()}><Icon name="replay" size={14}/>Restore R</button>
      </div>:<SearchPlot {...{search,mapping}}/>}
    </>}
  </section>
}

// The successful counter is a two-byte prefix of the WOTS+C portion,
// distinct from the wallet’s state counter and the FXMSS leaf index.
export function GrindOutcome({lab,inspect}:{lab:MessageExperiment,inspect:Inspect}){
  const {trace:{mapping,edit},search}=lab
  if(!mapping||lab.pending||lab.error)return null
  const {counter,match,sum}=mapping
  const encoded=counter.toString(16).padStart(4,'0')
  const bytes=<button aria-label={'Counter bytes '+encoded.slice(0,2)+' '+encoded.slice(2)}
    onClick={()=>inspect(5)}><code>{encoded.slice(0,2)}</code><code>{encoded.slice(2)}</code></button>
  if(edit.bit!==undefined)return <>The WOTS+C signature still begins with {bytes} (counter {counter}).</>
  if(counter===match)return <>Counter {counter} becomes {bytes} in the WOTS+C signature. The verifier checks it once.</>
  const past=counter>match
  return <>{past?(sum===240?'This also sums to 240, but the signer must use the first match.':'The signer already stopped at counter '+match+'.'):
    'The sum must equal 240 exactly. Change only the counter and hash again.'}{' '}
    <button className="gd-skip" onClick={()=>search.select(match)}>First match <Icon name="right" size={13}/></button></>
}
