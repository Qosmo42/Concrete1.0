import { sampleMessage } from './demoSignatures.ts'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { MESSAGE_DIGITS, type ChainSet, type ChainData } from './wotsTw.ts'
import { useTraceSelection } from './BlockFocus.tsx'
import { useDiagramEquation } from './Calculation.tsx'
import { ChainInspector, type Cell, type OpenCell } from './ChainInspector.tsx'
import { ChainStart, StartPaths } from './ChainStart.tsx'
import { chainColumns, chainRows, moveChainCell, tipRail } from './chainLayout.ts'
import { PositionLab } from './PositionLab.tsx'
import { KeyEquation } from './Equation.tsx'
import { PublicKeyTarget, TipFlow } from './TipFlow.tsx'
import { useChainScrub } from './useChainScrub.ts'
import { ChainReadout } from './ChainReadout.tsx'
import { Playback, useProofPlayer } from './ProofPlayer.tsx'
import { ProofEquation } from './ProofEquation.tsx'
import { GRIND, keyTimeline, signingTimeline, longestChain, ROUND_MS, SUM, POSITIONS, TIP as tip, progressAt, timeline } from './proofSteps.ts'
import { Icon } from './Icons.tsx'
import './chains.css'

const positionsAscending = Array.from({ length: tip + 1 }, (_, i) => i)
const cellId = ({ chain, position }: Cell) => `chain-${chain}-position-${position}`

interface MapProps {
  chains: ChainData
  index: number
  selected: Cell
  inspecting: Cell | null
  inspector: ReactNode
  fixedKey: boolean
  follow: (chain: number) => void
  inspect: (cell:Cell,focus?:boolean)=>void
  preview: (cell: Cell | null) => void
  frame: number
  rounds: number
  level: number
  hashRun: number
  finishChains: () => void
  combine: () => void
  pause: () => void
  previewing: boolean
  readingDigits: boolean
  playing: boolean
  advancing: boolean
  speed: number
  generating: boolean
  signing?: boolean
  toggle: () => void
  pathStep?: ReactNode
  embedded?: boolean
  editedChain?: number
}

export function ChainMap({ chains, selected:reading, inspecting, inspector, fixedKey, follow, inspect, preview, frame, rounds, level, hashRun, finishChains, combine, pause, previewing, readingDigits, playing, advancing, speed, embedded, pathStep, editedChain, generating, signing, toggle }: MapProps) {
  const selected = inspecting ?? reading
  const svg = useRef<SVGSVGElement>(null)
  const [{ width, height }, measure] = useState({ width: 1024, height: 370 })
  useLayoutEffect(() => {
    const element = svg.current!
    const update = () => {
      if (element.clientWidth && element.clientHeight) {
        measure({ width: element.clientWidth, height: element.clientHeight })
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { rows, scheme } = chains
  const tw = scheme === 'WOTS-TW'
  const moving = advancing && rounds > 0 && frame === (generating ? 0 : SUM) + rounds
  // A new tip counts when the moving value reaches its tip, 74% of
  // the way through the round. Scrubbing and reduced motion are immediate.
  const [landed, setLanded] = useState(0)
  const inFlight = moving && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    if (!inFlight) {
      setLanded(0)
      return
    }
    const timer = window.setTimeout(() => setLanded(rounds), .74 * ROUND_MS / speed)
    return () => window.clearTimeout(timer)
  }, [inFlight, rounds, speed])
  const finishedRounds = inFlight && landed !== rounds ? rounds - 1 : rounds
  const startOf = (i: number) => generating ? 0 : rows[i].start
  const hasTip = rows.map(row => startOf(row.index) + finishedRounds >= tip)
  const count = hasTip.filter(Boolean).length
  const ready = count === rows.length
  const hideCursor = !signing && level >= 0 && !previewing && !inspecting
  const axis = 11
  const { compact, prf, left, numberX, tipX:railStart } = chainColumns(width, generating)
  // Signing copies a value straight out of each row. Use the space normally
  // occupied by the fan of tips for a wider, easier-to-read set of positions.
  const tipX = signing ? Math.max(railStart,width-(compact?80:128)) : railStart
  const pitch = (tipX - left) / tip
  const x = (p: number) => left + p * pitch
  const hub = tipRail(width)
  const { dy, y, center, divider } = chainRows(height, rows.length)
  const limit = (i:number) => signing ? rows[i].start : tip
  const select = (cell:Cell) => inspect({chain:cell.chain,position:Math.min(limit(cell.chain),cell.position)})
  const scrub = useChainScrub(left, tipX, select, inspect, pause)
  const cellW = Math.min(pitch * .54, dy * 1.68, 23)
  const cellH = Math.min(dy * .56, cellW * .82, 10)
  const half = cellW / 2
  const corner = Math.min(2, cellH * .23)
  const speedVars = { '--round': ROUND_MS / speed + 'ms', '--pace': 1 / speed, '--travel':pitch+'px' } as CSSProperties
  const labelSize = Math.max(9.7, Math.min(12, dy + 1, pitch * .81))
  const previewStart = (i: number | null) => {
    if (!playing) preview(i === null ? null : {chain:i, position:0})
  }

  function navigate(e: ReactKeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) inspect(selected,true)
      return
    }
    const next = moveChainCell(e.key, selected, rows, generating, signing)
    if (!next) return
    e.preventDefault()
    e.stopPropagation()
    select(next)
  }

  return <><div data-collect={!inspecting && !readingDigits && level >= -1 || undefined}
      className={'chain-figure' + (level >= -1 ? ' tips-ready' : '') + (compact ? ' compact' : '') +
      (generating ? ' generating' : '')} style={speedVars}>
    <ChainStart fixed={fixedKey} generating={generating} toggle={toggle} chains={chains} chain={selected.chain} compact={compact}
      prf={prf} center={center} select={follow} inspect={() => inspect({chain:selected.chain, position:0})} />
    <svg className={moving ? 'chain-map advancing' : 'chain-map'} data-playing={playing || undefined} ref={svg} role="grid" aria-label={rows.length + ' hash chains, each with positions 0 to 15'}
      aria-rowcount={rows.length} aria-colcount={16} aria-describedby="chain-help" aria-activedescendant={cellId(selected)}
      tabIndex={0} onKeyDown={navigate} onPointerLeave={() => preview(null)}
      onPointerUp={scrub.finish} onPointerCancel={scrub.finish} onLostPointerCapture={scrub.finish}
      onPointerMove={e => { if (!scrub.move(e) && previewing && e.target === svg.current) preview(null) }}>
      <defs>
        <pattern id="signed-value" width="3.5" height="3.5" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
          <rect width="3.5" height="3.5" fill="var(--paper)" />
          <path d="M2 0v5" stroke="var(--signature-ink)" strokeWidth="1.15" />
        </pattern>
      </defs>
      {generating && <StartPaths chains={chains} chain={selected.chain} center={center} from={prf + (compact ? 27 : 40)}
        numberX={numberX} left={left} y={y} select={chain => inspect({chain, position:0})} preview={previewStart} />}
      {!signing && <TipFlow key={hashRun} chains={chains} tipX={tipX} y={y} hub={hub} center={center} embedded={embedded}
        level={level} hasTip={hasTip} count={count} focus={hideCursor ? undefined : selected.chain} editedChain={editedChain} />}
      <g className="tick" aria-hidden="true" style={{fontSize: Math.max(9.5, Math.min(12, pitch * .65))}}>
        <text x={numberX} y={axis} className="row-heading">{width >= 720 ? 'Chain' : '#'}</text>
        {positionsAscending.map(position =>
          <text key={position} x={x(position)} y={pitch < 13.5 ? axis + (position % 2 ? 5 : -5) : axis}
            className={(hideCursor ? tip : selected.position) === position ? 'emphasized' : undefined}>
            {position}
          </text>)}
        {signing ? <text x={hub} y={axis}>{compact?'Value':'Signature'}</text> :
          width >= 720 && <text x={tipX + 33} y={axis} className="row-heading">Tip</text>}
      </g>
      {tw && <g className="checksum-rule" style={{transform:`translate(${numberX - 6}px, ${divider}px)`}} aria-hidden="true">
        <text y="4">Checksum</text>
        <path d={`M69 0H${tipX - numberX + 6 + half}`} />
      </g>}
      {rows.map(({ index: chain }) => {
        const start = startOf(chain)
        const checksumRow = tw && chain >= MESSAGE_DIGITS
        const cy = y(chain)
        const active = !hideCursor && selected.chain === chain
        const watching = active
        const altered = chain === editedChain
        const stop = limit(chain)
        const end = Math.min(stop, start + rounds)
        return <g key={chain} role="row" aria-label={`${checksumRow ? 'Checksum chain' : 'Chain'} ${chain}`} aria-rowindex={chain + 1}
          style={{transform:`translateY(${cy}px)`}} data-inspecting={active && !!inspecting || undefined}
          className={'chain-row' + (altered ? ' altered-chain' : '') + (watching ? ' watching' : '')}>
          {active && <rect className="row-guide" aria-hidden="true" x={numberX-11} y={-dy/2}
            width={tipX-numberX+11+half+4} height={dy} rx={dy/4} />}
          <g aria-hidden="true" className="map-lines">
            <path className="remaining-line" d={`M${x(start)} 0H${x(stop)}`} />
            <g transform={`translate(${x(start)} 0)`}>
              <line className="completed-line" x1="0" x2={x(tip) - x(start)} vectorEffect="non-scaling-stroke"
                style={{transform: `scaleX(${start === tip ? 0 : (end - start)/(tip - start)})`}} />
            </g>
          </g>
          <g data-pick className={'tick index-tick' + (active || watching ? ' emphasized' : '')} aria-hidden="true"
            style={{fontSize:labelSize}}
            onPointerMove={e => {
              if (generating && e.pointerType === 'mouse' && (!previewing || !active || selected.position !== 0)) previewStart(chain)
            }}
            onPointerLeave={() => preview(null)}
            onClick={() => inspect({chain, position:end})}>
            <title>{'Inspect chain ' + chain}</title>
            <rect className="target" x={numberX-13} y={-dy/2} width={left-numberX+13-pitch/2} height={dy} />
            {generating && <rect x={numberX-8} y={-dy/2} width="16" height={dy} fill="var(--paper)" />}
            <text x={numberX} y="0">{chain}</text>
          </g>
          {signing && <g aria-hidden="true" className={'sc-chain-output'+(finishedRounds>=stop?' included':'')}
            onPointerMove={e=>{
              if (!playing && e.pointerType==='mouse' && !(previewing && active && selected.position===stop))
                preview({chain,position:stop})
            }}
            onPointerLeave={()=>preview(null)}
            onClick={()=>inspect({chain,position:stop})}>
            <title>{`Chain ${chain} · position ${stop} · ${rows[chain].values[0]}`}</title>
            {active && <path className="sc-transfer" d={`M${x(stop)+half+3} 0H${hub-(compact?26:40)}m-3 -2 3 2-3 2`}/>}
            <rect className="target" x={hub-(compact?28:43)} y={-dy/2} width={compact?56:86} height={dy}/>
            <text x={hub} y="0" style={{fontSize:labelSize}}>
              {finishedRounds>=stop ? rows[chain].values[0].slice(0,compact?5:8)+'…' : 'at '+stop}
            </text>
          </g>}
          {positionsAscending.map(position => {
            const cell = { chain, position }
            const focused = active && position === selected.position
            const status = signing && position===stop ? 'sign-stop'+(position<=end?' captured':'')
              : position < start || position > stop ? 'skipped' : position === start ? generating ? 'initial' : 'supplied'
              : position <= end ? 'computed' : 'pending'
            const available = position >= start && position <= stop
            const entering = position > start
            const cellLeft = entering ? -pitch + half : -pitch/2
            const cellRight = position === stop ? pitch/2 : half
            const arriving = available && moving && position === start + rounds
            const reading = readingDigits && position === start && (frame === POSITIONS && !checksumRow || frame === SUM && (!tw || checksumRow))
            return <g key={position} role="gridcell" id={cellId(cell)} aria-selected={focused}
              aria-colindex={position+1} aria-disabled={!available} aria-controls={available ? "calculation-panel" : undefined}
              aria-label={`${checksumRow ? 'Checksum chain' : 'Chain'} ${chain}, position ${position}, ${!available ? signing?'after signature':'before signature' : signing && position===stop ? 'signature value' : status}${position === tip ? ', tip' : ''}`}
              data-input={active && !!inspecting && position === selected.position - 1 && available || undefined}
              className={`matrix-node ${status}${position === tip ? ' at-tip' : ''}${arriving ? ' arriving' : ''}${reading ? frame === POSITIONS ? ' reading' : ' summing' : ''}${altered ? ' altered-chain' : ''}`}
              style={reading ? { '--i':checksumRow ? (chain - MESSAGE_DIGITS) * 6 : chain } as CSSProperties : undefined}
              transform={`translate(${x(position)} 0)`}
              onPointerMove={e => {
                // A selected calculation stays pinned while the pointer moves.
                if (inspecting || e.pointerType !== 'mouse' || playing || (previewing && (focused || readingDigits && active))) return
                if (available || previewing) preview(available ? cell : null)
              }}
              onPointerDown={available ? e => scrub.begin(e, cell, start) : undefined}
              onClick={available ? e => { if (e.detail === 0) inspect(cell) } : undefined}>
              {available && <title>{entering ? `Chain ${chain} · hash ${position-1} → ${position}`
                : generating ? `Chain ${chain} · PRF → position 0` : `Chain ${chain} · signature at position ${start}`}</title>}
              <rect className="target" x={cellLeft} y={-dy/2} width={cellRight-cellLeft} height={dy} />
              {entering && <line className="hover-edge" x1={-pitch + half} x2={-half} y1="0" y2="0" />}
              {available ? <rect className="point" x={-half} y={-cellH/2} width={cellW} height={cellH} rx={corner} />
                : <rect className="point" x={-half*.65} y={-.7} width={cellW*.65} height={1.4} rx=".7" />}
              {focused && entering && pitch - cellW > 9 && <path className="step-direction" aria-hidden="true"
                d={`M${-pitch/2-1.5} -2.4 l3 2.4 -3 2.4`} />}
              {focused && <rect className="selection-ring" x={-half-2} y={-cellH/2-1.7}
                width={cellW+4} height={cellH+3.4} rx={corner+1.3} />}
            </g>
          })}
        </g>
      })}
    </svg>
    {!signing && <button className={level < 0 ? 'hash-tips' : 'hash-tips replay-hash'} style={{left:hub, top:center}}
      aria-label={!ready ? `Finish all ${rows.length} chains, ${count} tips ready` : level < 0 ? `Hash ${rows.length} tips into one public key` : 'Replay the public key hash'}
      title={!ready ? 'Hash each unfinished chain up to position 15' : level < 0 ? 'Hash the ' + rows.length + ' tips in order' : 'Replay the public key hash'}
      data-finish={!ready||undefined} onClick={ready ? combine : finishChains}>
      <span>{ready ? <>Hash<small>SHA‑256</small></> : <>Finish<small>chains</small></>}</span>
      {ready && <Icon name={level < 0 ? 'play' : 'replay'} size={12} />}
    </button>}
    {!embedded && !signing && <PublicKeyTarget chains={chains} hub={hub} center={center}
      pause={pause} generating={generating} hashed={level >= 0} hashRun={hashRun} />}
  </div>
    {inspector || pathStep || <ChainReadout chains={chains} selected={selected} generating={generating}
      follow={follow} level={level} readingDigits={readingDigits} pause={pause} />}
  </>
}

export function ProofBoard({ status, children, action, siblings, generating }: {
  status: ReactNode, children: ReactNode, action?: ReactNode, siblings?: boolean, generating: boolean
}) {
  return <div className={generating ? 'proof-workspace showing-generation' : 'proof-workspace'}>
    <div className="matrix-key">
      <ul className="chain-key" aria-label="Diagram legend">
        {generating ? <li><i className="key-initial" />PRF start</li> :
          <li><i className="key-signed" />{siblings ? 'Sibling hash' : 'Signature'}</li>}
        <li><i className="key-hashed" />Computed</li>
      </ul>
      {action}
      <div className="proof-progress">{status}</div>
    </div>
    {children}
  </div>
}

// Inspecting a calculation leaves all the other rows in place.
// The next walkthrough follows the last explicitly selected row.
export function useChainView<T extends ChainData>(source: T, proof: T = source, depth = 0, initial?: number | 'leaf' | 'signature', initialChain?:number, initialPosition?:number) {
  const signing = initial==='signature'
  const generateAt = signing ? 0 : typeof initial === 'number' ? initial : undefined
  const proofSteps = timeline(proof, depth, initial === 'leaf')
  const verifier = useProofPlayer(proofSteps)
  const forward = signing ? signingTimeline(source) : keyTimeline
  const signer = useProofPlayer(forward, signing && initialChain!==undefined ? forward.end : generateAt)
  const [proofChain, setProofChain] = useState(() => !signing && initialChain!==undefined ? initialChain : longestChain(source))
  const [keyChain, setKeyChain] = useState<number | null>(generateAt === undefined ? null : initialChain??0)
  const showEquation = useDiagramEquation()
  const trace = useTraceSelection()
  const [cursor, setCursor] = useState<Cell | null>(() => {
    if (initialChain===undefined || initialPosition===undefined) return null
    const start=proof.rows[initialChain].start
    return {chain:initialChain,position:Math.max(start,Math.min(initialPosition,tip))}
  })
  const [hover, preview] = useState<Cell | null>(null)
  const [digitFrame, selectDigitFrame] = useState<number | null>(null)
  const generating = keyChain !== null
  const chains = generating ? source : proof
  const steps = generating ? forward : proofSteps
  const player = generating ? signer : verifier
  const { graph, frame, setFrame, advancing, hashRun, playing, setPlaying, togglePlay, speed, setSpeed } = player
  const { rounds, level, comparing } = progressAt(frame, steps)
  const pinned = cursor?.position ?? null
  const readingDigits = !generating && !cursor && frame >= GRIND && frame <= SUM
  // During the checksum step point out the three extra digits. A manual
  // choice takes priority without changing the row followed in playback.
  const guide = readingDigits && chains.scheme === 'WOTS-TW' && digitFrame !== frame
  const chain = cursor?.chain ?? keyChain ?? (!guide ? proofChain : frame === SUM
    ? Math.max(proofChain, MESSAGE_DIGITS) : proofChain < MESSAGE_DIGITS ? proofChain : 0)
  const start = generating ? 0 : chains.rows[chain].start
  // Preview the first verifiable F without advancing any other chain. A
  // striped value is an input, including on rows whose signature IS the tip.
  const initialHash = !generating && frame===0 && initialChain===undefined && !playing
  const inspecting = !!cursor || (!readingDigits && (signing || level < -1))
  const selected = cursor ?? (hover && !inspecting
    ? readingDigits ? {chain:hover.chain,position:chains.rows[hover.chain].start} : hover
    : {chain,position:Math.min(signing ? chains.rows[chain].start : tip, start + (initialHash ? 1 : rounds))})
  const pause = () => setPlaying(false)
  function clear() {
    preview(null)
    setCursor(null)
    showEquation()
  }
  function toggle() {
    pause()
    clear()
    if (generating) setKeyChain(null)
    else {
      signer.setFrame(0)
      signer.setSpeed(speed)
      setKeyChain(chain)
    }
  }
  useEffect(() => {
    if (!generating || generateAt !== undefined) return
    function close(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || document.querySelector('dialog[open]')) return
      e.preventDefault()
      signer.setPlaying(false)
      clear()
      setKeyChain(null)
      graph.current?.querySelector<HTMLButtonElement>('.key-generation')?.focus({preventScroll:true})
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [generating, generateAt, graph, signer.setPlaying])

  function jump(to: number, instant = false) {
    pause()
    clear()
    if (!generating && to !== frame) selectDigitFrame(null)
    setFrame(Math.max(steps.origin ?? 0, Math.min(steps.end, to)), instant)
  }
  function returnToProof(to: number) {
    signer.setPlaying(false)
    verifier.setPlaying(false)
    verifier.setFrame(to)
    setKeyChain(null)
    clear()
  }
  function selectChain(index: number) {
    trace?.(true)
    if (cursor) {
      const first = generating ? 0 : chains.rows[index].start
      const last = signing ? chains.rows[index].start : tip
      inspect({chain:index,position:Math.min(last,Math.max(first,cursor.position))})
      return
    }
    if (generating) setKeyChain(index)
    else {
      setProofChain(index)
      if (readingDigits) selectDigitFrame(frame)
    }
    jump(!signing && level >= 0 ? steps.tips : frame)
  }
  function play() {
    togglePlay()
    clear()
    if (!generating) selectDigitFrame(null)
  }
  function inspect(cell: Cell,focus = false) {
    trace?.(true)
    pause()
    preview(null)
    if (generating) setKeyChain(cell.chain)
    else setProofChain(cell.chain)
    setCursor(cell)
    showEquation(focus)
  }
  function showTips() {
    trace?.(true)
    jump(steps.tips)
  }
  const map = {
    chains, signing, index:chain, selected, inspecting:inspecting ? selected : null, follow:selectChain, inspect, preview, speed,
    frame, rounds, advancing, level, hashRun, pause, finishChains:() => jump(steps.tips), combine:() => jump(steps.leaf),
    previewing:!!cursor || (!inspecting && !!hover), playing, generating, toggle, readingDigits, fixedKey:generateAt !== undefined,
    inspector:inspecting && <ChainInspector signing={signing} cell={selected} chains={chains} generating={generating}
      choose={inspect} pause={pause} playing={playing} showTips={showTips} />,
  }
  const playback = { frame, steps, playing, play, jump, tw:chains.scheme === 'WOTS-TW', reset:() => jump(0), speed, setSpeed }
  const keyStatus = !generating ? null : level >= 0
    ? <KeyEquation chains={chains} pause={pause} trigger={chains.rows.length + ' tips → 1 key'} generating />
    : level === -1 ? <span>{chains.rows.length} tips · {chains.rows.length * 16} B</span>
    : !rounds ? <span>{chains.rows.length} PRF calls</span>
    : <span><b>{chains.rows.length * rounds}</b> / {chains.rows.length * tip} hashes</span>
  return { graph, map, playback, pinned, pause, keyStatus, comparing, setProofChain, returnToProof, proofSteps }
}

function ChainCaption({ chains, map, tips, pinned, standalone }: {
  standalone:boolean
  chains: ChainSet, map: MapProps, tips: number, pinned: number | null
}) {
  const { rows } = chains
  const { generating, frame, rounds, level, selected } = map
  const { chain:index, position:end } = selected
  const start = generating ? 0 : rows[index].start
  if (!generating && end === start && (pinned !== null || map.previewing && rounds > 0 && level < -1)) return <><strong>Chain {index}</strong> starts at position {start}. {start === tip ?
    'The signature gives us the tip directly.' : 'The stripe is the 16-byte value supplied by the signature.'}</>
  if (pinned !== null && end > start) return <><strong>Chain {index}</strong> · Hash the value at {end - 1} with the public seed and step address to get position {end}.</>
  if (level >= 0) return <>Hash all <strong>{rows.length} tips</strong> in order. The first 16 bytes of the result form the {chains.scheme} public key.</>
  if (frame === tips) return <>Every chain has reached <strong>position 15</strong>. The {rows.length} tips now give us {rows.length * 16} bytes to hash together.</>
  if (frame === tips - 1) return <>All <strong>{rows.length} chains</strong> have reached position 15. Follow the lines to see how the tips come together.</>
  if (generating && end === 0) return <>The signer gives each chain a different address. A <strong>pseudorandom function (PRF)</strong> produces the value at position 0.</>
  if (rounds > 0) {
    if (end === tip && !map.previewing) return <><strong>Chain {index}</strong> has reached its tip. Only chains still short of position 15 keep moving.</>
    return <><strong>F</strong> hashes the public seed, the address for step {end - 1} and the value at {end - 1}. Its first 16 bytes fill position {end}.</>
  }
  if (generating) return <>Every hash step uses a new address. Select the <strong>PRF output</strong> to see how a chain starts.</>
  if (chains.scheme === 'WOTS-TW') {
    if (frame === SUM) return <>The checksum is <strong>480 − {chains.sum} = {chains.checksum}</strong>. Its hex digits <code>0x{chains.checksum.toString(16).padStart(3,'0')}</code> set positions {chains.rows.slice(MESSAGE_DIGITS).map(r => r.start).join(', ')}.</>
    if (frame === POSITIONS) return <>Each hex digit picks a position from 0 to 15. The stripe marks the value you get in the signature.</>
    if (frame === GRIND) return <>Read the <strong>16-byte message</strong> as 32 hex digits. Drag across them below. The final three digits are the checksum.</>
    if (standalone) return <><a className="lesson-link" href={'#hypertree/'+chains.layer}>Layer {chains.layer}</a> signs the root of layer {chains.layer-1}. The <strong>32 message chains</strong> and <strong>3 checksum chains</strong> form <a className="lesson-link" href="#key-generation/stateless">XMSS leaf {chains.leaf}</a>.</>
    return <>The <strong>32 message chains</strong> and <strong>3 checksum chains</strong> form one public key. Select a step to update the equation.</>
  }
  if (frame === SUM) return <>The positions add to <strong>240</strong>. That leaves 32 × 15 − 240 = 240 forward hashes to reach the tips.</>
  if (frame === POSITIONS) return <>The 16-byte hash gives <strong>32 hex digits</strong>. Digit {index} is <code>0x{chains.mapped[index]}</code>, so chain {index} starts at {start}.</>
  if (frame === GRIND) return <>Hash the public seed, address, digest and <strong>counter {chains.counter}</strong>. Drag across the digits below to find each start.</>
  if (standalone) return <>For <a className="lesson-link" href={'#adrs/message/'+chains.leaf}>“{sampleMessage}”</a>, the 32 starting positions add up to <strong>240</strong>. Hashing all 32 tips gives <a className="lesson-link" href={'#fxmss/'+chains.leaf}>leaf {chains.leaf} in {chains.treeShape?'balanced':'unbalanced'} FXMSS</a>.</>
  return <>The <strong>32 chains</strong> form one public key. Their starting positions add up to <strong>240</strong>. Select a step to update the equation.</>
}

export function ChainLesson({ chains, header, back, verifying, initialChain, initialPosition }: {
  verifying?:boolean, initialChain?:number, initialPosition?:number
  chains: ChainSet, header: (pause: () => void) => ReactNode, back?: () => void
}) {
  const { graph, map, playback, pinned, pause, keyStatus } = useChainView(chains,chains,0,undefined,initialChain,initialPosition)
  const { index:chain, follow:selectChain, generating } = map
  const { frame, steps, playing, jump, play } = playback
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
          document.querySelector('dialog[open],.block-menu') || e.target instanceof HTMLSelectElement) return
      if (back && !generating && e.key === 'Escape' && !e.repeat) {
        e.preventDefault()
        back()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        jump(frame + (e.key === 'ArrowLeft' ? -1 : 1))
      } else if (e.key === ' ' && e.target === document.body) {
        e.preventDefault()
        if (!e.repeat) play()
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [playing, frame, generating, back])

  return <>
    {header(pause)}
    <main className={'wots' + (chains.scheme === 'WOTS-TW' ? ' tw-lesson' : '')}>
    <div className="intro">
      <h1>{chains.scheme}</h1>
      <p><ChainCaption standalone={!back} chains={chains} map={map} tips={steps.tips} pinned={pinned} /></p>
      {!generating && !verifying && <PositionLab chains={chains} index={chain} pause={pause}
        follow={i => { selectChain(i); jump(SUM); graph.current?.querySelector<SVGSVGElement>('.chain-map')?.focus({preventScroll:true}) }} />}
    </div>
    <div data-diagram className="trace-graph" ref={graph} style={{'--pace':1/playback.speed} as CSSProperties}>
    <section className="matrix proof-board" aria-label={'Explore ' + chains.scheme}>
      <p className="sr-only" id="chain-help">Left and right move along a chain. Up and down change rows. Home selects the {generating ? 'PRF output' : 'signature'}. End selects the tip. The equation follows your selection. Enter moves to it. Escape returns to the grid.</p>
      <ProofBoard generating={generating}
        status={keyStatus ?? <ProofEquation chains={chains} index={chain}
          frame={frame} steps={steps} pinned={pinned} pause={pause} />}>
        <ChainMap {...map} fixedKey={!!verifying || map.fixedKey} />
      </ProofBoard>
    </section>
    <Playback {...playback} />
    </div>
    </main>
  </>
}
