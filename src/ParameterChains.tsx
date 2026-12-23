import { useState } from 'react'
import { Icon } from './Icons.tsx'
import { balancedLimit, formatNumber, indexBits, parameterLink, rootHeight, statefulBytes } from './parameterGuide.ts'
import { TIP } from './proofSteps.ts'
import { MESSAGE_DIGITS, twPositions, type ChainSet } from './wotsTw.ts'
import { NODE_BYTES } from './fxmss.ts'
import type { Chains } from './wots.ts'

const digits = Array.from({length:TIP+1}, (_,i)=>i)
const weights = [8,4,2,1]
const bin = (n:number, size:number) => n.toString(2).padStart(size,'0')

const zeroDigits = twPositions(new Uint8Array(NODE_BYTES)).positions

// The example row survives the jump between its digit and the full signature.
// Trying a different digit only changes the small, single-chain illustration.
export function ChainMeasure({name,chains}:{name:string,chains:ChainSet}) {
  const [selected,pick]=useState<number>()
  if (name.endsWith('CHAIN_BITS')) {
    const index=selected ?? Math.max(0,chains.rows.findIndex(r=>r.start>=9&&r.start<14))
    return <BitChain chains={chains} index={index}/>
  }
  const initial = name.endsWith('COUNT2') ? MESSAGE_DIGITS :
    name==='WOTS_C_CONSTANT_SUM' ? chains.rows.length-1 :
    name.endsWith('COUNT1') && (selected??0)>=MESSAGE_DIGITS ? 0 : selected??0
  return <ChainGrid key={name} name={name} chains={chains} initial={initial} onPick={pick}/>
}

function BitChain({chains,index}:{chains:ChainSet,index:number}) {
  const start = chains.rows[index].start
  const [position,select] = useState(start)
  const terms=weights.filter(w=>w&position)
  const count = chains.scheme==='WOTS+C'?'WOTS_C_CHAIN_COUNT':'WOTS_TW_CHAIN_COUNT'
  return <div className="pm-digit">
    <div className="pm-bit-group" role="group" aria-label="Four bits of one example digit">
      <span className="pm-brace">Flip a bit <span>·</span> {position===start?'Chain '+index:
        <button className="pm-link" onClick={()=>select(start)}>Reset to {start}</button>}</span>
      {weights.map(w=><button key={w} aria-label={'Toggle bit worth '+w} aria-pressed={!!(w&position)} onClick={()=>select(position^w)}>
        <b>{(w&position)?1:0}</b><span>{w}</span>
      </button>)}
    </div>
    <div className="pm-digit-sum" aria-live="polite">
      {bin(position,4)}₂ = {terms.length>1 && terms.join(' + ')+' = '}<b>{position}</b>
    </div>
    <div className="pm-positions" role="group" aria-label="Positions in a chain">
      <svg className="pm-leader" viewBox="0 0 512 40" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M256 1C256 30 ${position*32+16} 10 ${position*32+16} 39`} vectorEffect="non-scaling-stroke"/>
      </svg>
      {digits.map(n=><button key={n} aria-label={'Select position '+n} aria-pressed={n===position}
        data-done={n<position} onClick={()=>select(n)}><i/>{n}</button>)}
    </div>
    <div className="pm-endpoints"><span>Start</span><span>Tip</span></div>
    <div className="pm-note">
      <span>{position} {position===1?'hash':'hashes'} from start · {TIP-position} to tip</span>
      <a href={parameterLink(count)}>See all {chains.rows.length} chains →</a>
    </div>
  </div>
}

function Stepper({name,value,count,choose}:{name:string,value:number,count:number,choose:(i:number)=>void}) {
  return <div className="pm-stepper">
    <button aria-label={'Previous '+name} onClick={()=>choose((value+count-1)%count)}><Icon name="left" size={15}/></button>
    <span>{name} {value}</span>
    <button aria-label={'Next '+name} onClick={()=>choose((value+1)%count)}><Icon name="right" size={15}/></button>
  </div>
}

function ChainGrid({name,chains,initial,onPick}:{name:string,chains:ChainSet,initial:number,onPick:(i:number)=>void}) {
  const isTw=chains.scheme==='WOTS-TW'
  const sum=name==='WOTS_C_CONSTANT_SUM'
  const max=name==='WOTS_TW_CHECKSUM_MAX'
  const checks=name.endsWith('COUNT2')
  const message=name.endsWith('COUNT1')
  const [index,setIndex] = useState(initial)
  const pick=(i:number)=>{setIndex(i);onPick(i)}
  const [zero,setZero] = useState(max)
  const total=chains.rows.length
  const positions=zero?zeroDigits:chains.rows.map(r=>r.start)
  const digit=positions[index]
  const checksum=MESSAGE_DIGITS*TIP-positions.slice(0,MESSAGE_DIGITS).reduce((s,d)=>s+d,0)
  return <div className="pm-matrix">
    <div>
      <div className="pm-axis">{digits.map(i=><span key={i}>{i%5===0?i:''}</span>)}</div>
      <div className="pm-rows" role="group" aria-label="Signature positions, use up and down arrows to select a chain">
      <div className="pm-span" aria-hidden="true" data-dim={checks} data-cut={isTw}>32</div>
      {isTw&&<div className="pm-span pm-checks" aria-hidden="true" data-dim={message}>3</div>}
      {positions.map((start,i)=>
        <button key={i} data-cut={i===MESSAGE_DIGITS} data-dim={sum ? i>index : checks?i<MESSAGE_DIGITS : message&&i>=MESSAGE_DIGITS}
          onClick={()=>pick(i)} aria-label={'Chain '+i+', position '+start} aria-pressed={i===index}
          tabIndex={i===index?0:-1} onKeyDown={event=>{
            if (event.key!=='ArrowUp' && event.key!=='ArrowDown') return
            event.preventDefault()
            const next=(index+(event.key==='ArrowUp'?total-1:1))%total
            pick(next)
            event.currentTarget.parentElement!.querySelectorAll('button')[next].focus()
          }}>
          <span>{i===index||([0,31,34].includes(i)&&Math.abs(i-index)>1)?i:''}</span>
          {digits.map(n=><i key={n} data-signed={start===n}/>)}
        </button>)}
      </div>
    </div>
    <div className="pm-grid-read">
      <Stepper name="Chain" value={index} count={total} choose={pick}/>
      <div><small>{isTw&&index>=MESSAGE_DIGITS?'Checksum':'Message'} digit</small><b>{bin(digit,4)} → {digit}</b></div>
      {sum ? <div><small>Sum through row {index}</small><b>{positions.slice(0,index+1).reduce((s,d)=>s+d,0)} / 240</b></div>
      : isTw ? <div><small>Checksum · {checksum}</small><b>0x{checksum.toString(16).padStart(3,'0')}</b></div>
      : <div><small>Signed value</small><b>{chains.rows[index].values[0].slice(0,8)}…</b></div>}
      {max ? <button className="pm-link" onClick={()=>setZero(!zero)}>{zero?'Use example digits':'Set digits to zero'}</button>
        : <a className="pm-link" href={parameterLink(isTw?'WOTS_TW_CHAIN_BITS':'WOTS_C_CHAIN_BITS')} onClick={()=>onPick(index)}>Inspect 4 bits →</a>}
    </div>
  </div>
}

export function HashOutput({chains}:{chains:Chains}) {
  const [index,pick]=useState(0)
  const bytes=chains.rows[index].hashes[1].match(/../g)!
  return <div className="pm-hash">
    <Stepper name="Chain" value={index} count={chains.rows.length} choose={pick}/>
    <span>First hash · SHA-256 · 32 bytes</span>
    <div className="pm-hash-grid">
      {bytes.map((b,i)=><code data-used={i<16} key={i}>{b}</code>)}
    </div>
    <div className="pm-hash-label"><b>Keep 0–15</b><span>Drop 16–31</span></div>
    <span className="pm-down">↓</span>
    <div><code>{bytes.slice(0,16).join('')}</code><small>One chain value · 16 bytes</small></div>
  </div>
}

function DepthTree({depth,balanced}:{depth:number,balanced:boolean}) {
  // Show every node of small trees. Beyond that, continue at the
  // rightmost balanced subtree or on the left spine of an unbalanced tree.
  const folded=depth>4
  const levels=folded?[0,1,depth-2,depth-1,depth]:Array.from({length:depth+1},(_,i)=>i)
  const y=(i:number)=>29+i*128/(levels.length-1)
  const rows=levels.map((d,i)=>{
    const focus=balanced?2**d-1:0
    const length=balanced?(folded&&i>=2 ? 2**(i-2) : 2**d):d===0||folded&&i===2 ? 1:2
    const offset=balanced?2**d-length:0
    return Array.from({length},(_,n)=>{
      const index=offset+n
      const x=balanced ? 66+(n+.5)*268/length : 210-22*i+n*96
      return {x,y:y(i),index,active:index===focus,leaf:d===depth||(!balanced&&index===1)}
    })
  })
  return <svg className="pm-depth" viewBox="0 0 400 181" role="img"
    aria-label={`${balanced?'Balanced':'Unbalanced'} tree, root height 255, leaf depth ${depth}, leaf height ${rootHeight-depth}. ${folded?'Middle levels omitted.':''}`}>
    <text x="27" y="11">Depth</text><text x="369" y="11">Height</text>
    {rows.map((row,i)=><g key={i}>
      <path className="pm-guide" d={`M47 ${y(i)}H344`}/>
      <text x="27" y={y(i)+4} className={i===levels.length-1?'pm-bright':''}>{levels[i]}</text>
      <text x="369" y={y(i)+4} className={i===0||i===levels.length-1?'pm-bright':''}>{rootHeight-levels[i]}</text>
    </g>)}
    {rows.slice(1).map((row,k)=>row.map((node,i)=>{
      const gap=folded && k===1
      const parent=gap ? rows[k].find(p=>p.active)! : rows[k][balanced?i>>1:0]
      const mid=(node.y+parent.y)/2
      return <g key={k+'-'+i}>
        <path className={node.active?'pm-on':''} strokeDasharray={gap?'3 4':undefined}
          d={`M${parent.x} ${parent.y}C${parent.x} ${mid} ${node.x} ${mid} ${node.x} ${node.y}`}/>
        {gap&&<text x={balanced?123:249} y={mid+5} className="pm-fold">{depth-4} hidden {depth===5?'level':'levels'}</text>}
      </g>
    }))}
    {rows.map((row,k)=>row.map(({x,y,active,leaf},i)=>
      <g key={k+'-'+i} className={active?'pm-on':''}>
        {k===0 && <circle cx={x} cy={y} r="10"/>}
        {leaf?<rect x={x-5} y={y-5} width="10" height="10" rx="2"/>:<circle cx={x} cy={y} r="5.3"/>}
      </g>))}
  </svg>
}

export function FxDepth({name}:{name:string}) {
  const balanced = name !== 'FXMSS_HEIGHT'
  const index = name === 'FXMSS_INDEX_BITS'
  const [depth,setDepth] = useState(3)
  const max = balanced?balancedLimit:rootHeight
  const last=2**Math.min(depth,indexBits)-1
  const bytes=statefulBytes(depth).index
  return <div className="pm-depth-demo">
    <div className="pm-depth-label">
      <span>{balanced?'Balanced · BXMSS':'Unbalanced · UXMSS'}</span>
      <button className="pm-link" onClick={()=>setDepth(depth===max?3:max)}>{depth===max?'Back to depth 3':'Show maximum'}</button>
    </div>
    <DepthTree depth={depth} balanced={balanced}/>
    <label className="pm-depth-control">
      <span>Depth <b>{depth}</b></span>
      <input type="range" aria-label="Example tree depth" value={depth} min={1} max={max} onChange={e=>setDepth(e.target.valueAsNumber)}/>
      <span>{max}</span>
    </label>
    {index ? <div className="pm-index">
      <span>Last index <b>{formatNumber(last)}</b></span>
      <div>{bin(last,bytes*8).match(/.{8}/g)!.map((b,i)=><code key={i}>{b}</code>)}</div>
      <span>{bytes} {bytes===1?'byte':'bytes'}</span>
    </div> : <div className="pm-tree-sum" aria-live="polite">{balanced ?
      <>2<sup>{depth}</sup> = {formatNumber(2**depth)} leaves</> :
      <>Leaf height = 255 − {depth} = <b>{rootHeight-depth}</b></>}</div>}
  </div>
}
