import { useId } from 'react'
import { Icon } from './Icons.tsx'
import type { ChainData } from './wotsTw.ts'
import './chainStart.css'

// The row labels sit on the outgoing wires, just before position zero.
export function StartPaths({ chains, chain, center, from, numberX, left, y, select, preview }: {
  chains: ChainData, chain: number, center: number, from: number, numberX: number, left: number,
  y: (row: number) => number, select: (index: number) => void
  preview: (index: number | null) => void
}) {
  return <g aria-hidden="true" className="start-paths">
    {chains.rows.map(({ index }) => {
      const fromY = center + (index - (chains.rows.length - 1) / 2) * .76
      const bend = (numberX - from) * .56
      const path = `M${from} ${fromY} C${from + bend} ${fromY} ${numberX - bend} ${y(index)} ${numberX} ${y(index)} H${left}`
      return <g data-pick key={index} className={index === chain ? 'traced' : undefined}
        onPointerEnter={e => { if (e.pointerType === 'mouse') preview(index) }}
        onPointerLeave={() => preview(null)}
        onClick={() => select(index)}>
        <path className="wire" d={path} pathLength="1" />
        <path className="pick-wire" d={path} />
      </g>
    })}
  </g>
}

export function ChainStart({ generating, toggle, chains, chain, prf, center, select, inspect, compact, fixed }: {
  generating: boolean, toggle: () => void, chains: ChainData, chain: number,
  prf: number, center: number, select: (index: number) => void, inspect: () => void, compact: boolean, fixed: boolean
}) {
  const side = useId()
  const value = chains.rows[chain].hashes[0].slice(0, 32)
  return <>
    {!fixed && <button className="key-generation" style={{top:generating && compact ? 3 : center}} aria-label="Key generation"
      aria-expanded={generating} aria-controls={side} onClick={toggle}
      title={generating ? 'Close key generation and return to verification' : 'Show how all ' + chains.rows.length + ' chains start'}>
      <Icon name={generating ? 'close' : 'plus'} size={16} />
      <span>{compact && generating ? 'Hide' : 'Key generation'}</span>
    </button>}
    <div id={side} hidden={!generating} className="prf-source" style={{left:prf, top:center}}>
      {generating && <>
        <div className="prf-inputs">
          <span>Public seed</span>
          <span>Secret seed</span>
          <label>Address
            <select aria-label="Chain address" value={chain} onChange={e => select(Number(e.target.value))}>
              {chains.rows.map(row => <option key={row.index} value={row.index}>Chain {row.index}</option>)}
            </select>
          </label>
          <svg width="112" height="90" viewBox="0 0 112 90" preserveAspectRatio="none" aria-hidden="true">
            <path d="M4 0V53Q4 64 15 64H45Q56 64 56 75V87" pathLength="1" />
            <path d="M108 0V53Q108 64 97 64H67Q56 64 56 75V87" pathLength="1" />
            <path d="M56 51V88" pathLength="1" />
            <path d="M52 83L56 88L60 83" />
          </svg>
        </div>
        <button type="button" className="prf-node" aria-controls="calculation-panel"
          aria-label={'How the PRF derives position 0 for chain ' + chain} onClick={inspect}
          title="Inspect the pseudorandom function">
          <span>PRF <Icon name="inspect" size={13} /></span>
          <small>SHA-256</small>
        </button>
        <div className="prf-value">
          <span>First 16 bytes</span>
          <code title={value}>{value.slice(0, 8)}…</code>
        </div>
      </>}
    </div>
  </>
}
