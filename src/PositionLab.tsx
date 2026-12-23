import { Calculation } from './Calculation.tsx'
import { DetailName } from './BipNames.tsx'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { Icon } from './Icons.tsx'
import { decodeHex } from './merkle.ts'
import { chainPositions, type Chains } from './wots.ts'
import { MESSAGE_DIGITS, twPositions, type ChainSet, type TwChains } from './wotsTw.ts'
import { TIP } from './proofSteps.ts'
import { BipCode } from './BipCode.tsx'
import { step as code } from './bipSteps.ts'
import { GrindHash } from './ProofEquation.tsx'
import './positionLab.css'

type Inspect = { index: number, follow: (chain: number) => void }

function Adjust({ name, n, max, set }: { name: string, n: number, max: number, set: (value: number) => void }) {
  return <div className="lab-adjust">
    <button aria-label={'Decrease ' + name} disabled={n === 0} onClick={() => set(n-1)}><Icon name="minus" size={15}/></button>
    <strong>{n}</strong>
    <button aria-label={'Increase ' + name} disabled={n === max} onClick={() => set(n+1)}><Icon name="plus" size={15}/></button>
  </div>
}

// One keyboard stop for the 32 nibbles. Each is aligned with its decimal
// position. In the checksum experiment, selecting one makes it editable.
function DigitPicker({ digits, index, pick, compact }: {
  digits: string, index: number, pick: (chain: number) => void, compact?: boolean
}) {
  function move(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const target = { ArrowRight:i+1, ArrowLeft:i-1, ArrowUp:i-16, ArrowDown:i+16, Home:0, End:31 }[e.key]
    if (target === undefined || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (target < 0 || target >= MESSAGE_DIGITS) return
    const buttons = e.currentTarget.parentElement!.querySelectorAll('button')
    pick(target)
    buttons[target].focus()
  }
  return <div className={'lab-digits' + (compact ? ' compact-digits' : '')} role="group" aria-label="Choose a digit">
    {Array.from(digits, (digit, i) => {
      const position = parseInt(digit,16)
      const description = `Chain ${i} · 0x${digit} → position ${position}`
      return <button key={i} title={description} aria-label={description} onClick={() => pick(i)}
        onKeyDown={e => move(e,i)} tabIndex={i === index ? 0 : -1} aria-pressed={i === index}>
        <code>{digit}</code>{!compact && <span>{position}</span>}
      </button>
    })}
  </div>
}

type Trial = Awaited<ReturnType<typeof chainPositions>>

function SumPlot({ trials, counter, set }: { trials: Trial[], counter: number, set: (n: number) => void }) {
  const max = trials.length - 1
  const span = Math.max(24, ...trials.map(t => Math.abs(t.sum - 240))) + 5
  const y = (sum: number) => 50 - (sum - 240) * 50 / span
  const x = (n: number) => n * 100 / max + '%'
  return <div className="sum-plot">
    <span className="sum-target">240</span>
    <div className="sum-chart">
      <svg width="100%" height="100" aria-hidden="true">
        <line y1="50" y2="50" x2="100%" stroke="var(--accent)" strokeDasharray="4 3" />
        {trials.map(({sum}, i) => <g key={i} className={i === counter ? 'trial-chosen' : i > counter ? 'upcoming' : undefined}>
          <line x1={x(i)} x2={x(i)} y1="50" y2={y(sum)} />
          <circle cx={x(i)} cy={y(sum)} r={i === counter ? 4.7 : max < 45 ? 2.5 : 1.65} />
        </g>)}
      </svg>
      <input type="range" min="0" max={max} step="1" value={counter} aria-label="Explore counter values"
        aria-valuetext={`Counter ${counter}, sum ${trials[counter].sum}${trials[counter].sum === 240 ? ', match' : ''}`}
        onChange={e => set(e.target.valueAsNumber)} />
      <span>0</span><span>Counter</span><span>{max}</span>
    </div>
  </div>
}

function CounterTrial({ chains, index, follow }: { chains: Chains } & Inspect) {
  const [trials, load] = useState<Trial[] | null>()
  const [counter, choose] = useState(chains.counter)
  const [running, run] = useState(false)
  const [chain, pick] = useState(index)
  // Bound the plot to the example's first hit. A few examples hit at zero
  // or very early, so leave enough room to explore some other counters.
  const max = Math.max(12, chains.counter+2)
  useEffect(() => {
    let live = true
    Promise.all(Array.from({length:max+1}, (_,c) => chainPositions(chains,c))).then(
      data => { if (live) load(data) }, () => { if (live) load(null) })
    return () => { live = false }
  }, [chains, max])
  useEffect(() => {
    if (!running || !trials) return
    if (trials[counter].sum === 240 || counter === max) { run(false); return }
    const next = window.setTimeout(() => choose(counter + 1), Math.max(48, Math.min(420, 4500/max)))
    return () => window.clearTimeout(next)
  }, [counter, running, max, trials])
  function set(n: number) { run(false); choose(n) }
  function search() {
    if (running) return run(false)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return set(chains.counter)
    choose(0)
    run(true)
  }
  if (!trials) return <p role="status">{trials === null ? 'Could not compute the examples.' : 'Computing positions…'}</p>
  const { sum, mapped, positions } = trials[counter]
  const match = sum === 240
  const original = counter === chains.counter
  return <>
    <p>The signer starts at 0 and tries counters until the 32 positions add to <strong>240</strong>. Drag across the plot to inspect a try.</p>
    <div className="lab-tools">
      <span>Counter</span><Adjust name="counter" n={counter} max={max} set={set} />
      <button className="run-lab" onClick={search}><Icon name={running ? 'pause' : 'play'} size={14} />
        {running ? 'Pause' : 'Search from 0'}</button>
    </div>
    <SumPlot trials={trials} counter={counter} set={set} />
    <div className="trial-result" aria-live={running ? 'off' : 'polite'} aria-atomic="true">
      <span>Position sum <strong>{sum}</strong></span>
      <b>{original ? 'First match ✓' : match ? 'Later match' : sum < 240 ? `${240-sum} below target` : `${sum-240} above target`}</b>
    </div>
    <div className="lab-label">H<sub>grind</sub> output · hex above, positions below</div>
    <DigitPicker digits={mapped} index={chain} pick={i => { run(false); pick(i) }} />
    <div className="lab-tools lab-selected">
      <span>Chain {chain} · <code>0x{mapped[chain]}</code> → {positions[chain]}</span>
      {original ? <button className="lesson-link" onClick={() => follow(chain)}>Show chain <Icon name="right" size={13}/></button> :
        <button className="lesson-link" onClick={() => set(chains.counter)}>Restore {chains.counter}</button>}
    </div>
    <details className="lab-details" onToggle={e => { if (e.currentTarget.open) run(false) }}>
      <summary>How is each try hashed? <Icon name="down" size={15}/></summary>
      <GrindHash chains={chains} counter={counter} mapped={mapped} />
    </details>
    <BipCode pause={()=>run(false)} steps={[
      code('wots_c_map_digest','Check','counter = '+counter+'   ·   sum(indexes) = '+sum),code('H_grind','Hash'),
      code('wots_c_grind_to_constant_sum','Search'),
    ]}/>
  </>
}

// A single message edit exposes the opposing movements. Solid cells mark
// the proposed positions. Stripes stay on the signature’s original values.
function TrialRow({ index, original, value }: { index: number, original: number, value: number }) {
  const changed = value !== original
  return <div className="trial-row" aria-label={`Chain ${index}, ${original}${changed ? ' to ' + value : ' unchanged'}`} role="img">
    <span>{index}</span>
    <div aria-hidden="true">
      {Array.from({length:TIP+1}, (_,p) =>
        <i key={p} className={p === original ? 'original' : p === value ? 'required' : undefined} />)}
      {changed && <b className={original < value ? 'right' : 'left'} style={{
        left:(Math.min(original,value)+.5) * 100/16+'%', width:Math.abs(original-value) * 100/16+'%',
      }} />}
    </div>
    <span>{changed && <>{original} → </>}<strong>{value}</strong></span>
  </div>
}

function ChecksumTrial({ chains, index, follow }: { chains: TwChains } & Inspect) {
  const [chain, select] = useState(index < MESSAGE_DIGITS ? index : 0)
  const [value, set] = useState(chains.rows[chain].start)
  function pick(i: number) {
    select(i)
    set(chains.rows[i].start)
  }
  const old = chains.rows[chain].start
  const digits = Array.from(chains.message).with(chain, value.toString(16)).join('')
  const { sum, checksum, checks, positions } = twPositions(decodeHex(digits))
  const back = positions.findIndex((position,i) => position < chains.rows[i].start)
  const hex = checksum.toString(16).padStart(3,'0')
  return <>
    <p>Choose a message digit and change it by one. The stripes mark the original signature.</p>
    <DigitPicker digits={digits} index={chain} pick={pick} compact />
    <div className="lab-tools">
      <span>Chain {chain}</span>
      <Adjust name="message digit" n={value} max={TIP} set={set}/>
      <button className="lesson-link" disabled={old === value} onClick={() => set(old)}>
        <Icon name="replay" size={14}/> Reset</button>
    </div>
    <div className="trial-caption"><span>Message position</span><span>0–15</span></div>
    <TrialRow index={chain} original={old} value={value} />
    <div className="trial-sum">
      <span><small>32 × 15</small>480</span>
      <span>−</span><span><small>Digit sum</small>{sum}</span>
      <span>=</span><span><small>Checksum</small><strong>{checksum}</strong></span>
      <span>=</span><span><small>Hex</small><code>0x{hex}</code></span>
    </div>
    <div className="trial-caption"><span>Checksum positions</span><span>0–15</span></div>
    {checks.map((n,i) => <TrialRow key={i} index={i+32} original={chains.rows[i+32].start} value={n} />)}
    <p className="trial-effect" aria-live="polite" aria-atomic="true">
      {back < 0 ? <>Each chain ends at 15. The checksum counts how many steps remain across the 32 message chains.</>
        : <>Chain <strong>{back}</strong> would have to go <strong>backward</strong> from {chains.rows[back].start} to {positions[back]}. Hashing a signature value can only move it forward.</>}
    </p>
    <div className="lab-bottom">
      <BipCode steps={[
        code('wots_tw_message_to_indexes','Checksum','checksum = 480 − '+sum+' = '+checksum),code('base_2b','Digits','b = 4'),
      ]}/>
      <button className="lesson-link" onClick={() => follow(back >= 0 ? back : 32)}>
        Show original chain {back >= 0 ? back : 32} <Icon name="right" size={13}/></button>
    </div>
  </>
}

export function PositionLab({ chains, index, follow, pause, initiallyOpen=false }: { chains: ChainSet, pause: () => void, initiallyOpen?:boolean } & Inspect) {
  const [open, show] = useState(initiallyOpen)
  const tw = chains.scheme === 'WOTS-TW'
  function go(i: number) {
    show(false)
    follow(i)
  }
  return <div className="position-lab">
    <button className="lab-trigger" aria-controls="calculation-panel" aria-expanded={open} onClick={() => {
      pause()
      show(!open)
    }}>
      <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round">
        <path d="M2 5h3m4 0h7M2 13h7m4 0h3"/><circle cx="7" cy="5" r="2"/><circle cx="11" cy="13" r="2"/>
      </svg>
      {tw ? 'Try the checksum' : 'Try the counter'}
    </button>
    {open && <Calculation close={() => show(false)} className="position-trial"
      title={<DetailName label={tw?'Why three extra chains?':'Finding a sum of 240'} symbol={tw?'checksum':'counter'}/>}>
      <div data-diagram className="lab-body">
        {chains.scheme === 'WOTS-TW'
          ? <ChecksumTrial chains={chains} index={index} follow={go}/>
          : <CounterTrial chains={chains} index={index} follow={go}/>}
      </div>
    </Calculation>}
  </div>
}
