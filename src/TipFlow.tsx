import type { CSSProperties } from 'react'
import type { Chains } from './wots.ts'
import type { ChainData } from './wotsTw.ts'
import { KeyEquation } from './Equation.tsx'

const outputY = (center: number) => center - Math.min(98, center * .45)

// The destination is explorable before playback. Only reveal the computed
// digest on the diagram after the animation has combined all the tips.
export function PublicKeyTarget({ chains, hub, center, pause, generating, hashed, hashRun }: {
  chains: ChainData, hub: number, center: number, pause: () => void, generating: boolean, hashed: boolean, hashRun: number
}) {
  return <div className={'public-target' + (hashed ? ' hashed' : '')} style={{left:hub, top:outputY(center)}}>
    <KeyEquation chains={chains} generating={generating} pause={pause}
      triggerLabel={`How ${chains.rows.length} tips form the ${chains.scheme} public key`}
      trigger={<span className="key-destination" key={hashRun}>
        <span className={'public-symbol'+(chains.leaf >= 100 ? ' long' : '')}><i>L</i><sub>{chains.leaf}</sub></span>
        Public key
        <code>{hashed ? chains.publicKey.slice(0,8) + '…' : '16 bytes'}</code>
      </span>}/>
  </div>
}

// Keep the input paths in row order right up to the single hash. A path
// starts at the very same coordinates as its position-15 cell.
export function TipFlow({ chains, tipX, y, hub, center, embedded, level, hasTip, count, focus, editedChain }: {
  chains: ChainData, tipX: number, y: (row: number) => number, hub: number, center: number,
  hasTip: boolean[], count: number, embedded?: boolean, level: number, focus?: number, editedChain?: number
}) {
  const ready = count === chains.rows.length
  const endX = hub - 26
  const bend = (endX - tipX) * .56
  const label = outputY(center)
  const toKey = `M${hub} ${center-19} V${label+24}`
  const toTree = `M${hub} ${label-20} V0`
  return <g aria-hidden="true" className={'tip-flow' + (level >= 0 ? ' hashed' : '')}>
    {chains.rows.map(({ index }) => {
      const startY = y(index)
      const endY = center + (index - (chains.rows.length - 1) / 2) * .7
      const d = `M${tipX} ${startY} C${tipX+bend} ${startY} ${endX-bend} ${endY} ${endX} ${endY}`
      return <g key={index} data-follow={focus===index||undefined} className={'strand' + (hasTip[index] ? ' available' : '') +
        (focus === index && hasTip[index] ? ' traced' : '') +
        (editedChain === index && hasTip[index] ? ' changed' : '')}
        style={{ '--i':index } as CSSProperties}>
        <path d={d} />
        {level === 0 && <path className="tip-pulse" d={d} pathLength="1" />}
      </g>
    })}
    <text className={ready ? undefined : 'tip-count'} x={hub} y={center+41}>{(ready ? '' : count + ' / ') + chains.rows.length + ' tips'}</text>
    {ready && <text className="byte-count" x={hub} y={center+58}>{chains.rows.length * 16} bytes</text>}
    <g className={'hash-output' + (editedChain !== undefined ? ' changed' : '')}>
      <path d={toKey} />
      {embedded && <path d={toTree} />}
      <path className="output-arrow" d={`M${hub-4} ${label+29} l4 -5 4 5`} />
      {level === 0 && <path className="key-pulse" d={toKey} pathLength="1" />}
      {embedded && <g className="key-label">
        <text x={hub} y={label-3}>Public key</text>
        <text className="byte-count" x={hub} y={label+13}>{level >= 0 ? chains.publicKey.slice(0, 8) + '…' : '16 bytes'}</text>
      </g>}
      {level === 0 && embedded && <path className="key-pulse to-tree" d={toTree} pathLength="1" />}
    </g>
  </g>
}

// The same index drives the selected row, its path, and the byte range
// in the concatenated tips. One keyboard stop covers all the blocks.
export function TipStrip({ rows, index, select }: {
  rows: Chains['rows'], index: number, select: (index: number) => void
}) {
  return <div className="tip-strip" style={{'--tip-width':100 / rows.length + '%'} as CSSProperties}>
    {rows.map(row => <i key={row.index} aria-hidden="true" className={row.index === index ? 'chosen' : undefined}
      style={{'--i':row.index} as CSSProperties} />)}
    <input type="range" min={0} max={rows.length-1} step={1} value={index}
      aria-label="Inspect the tips in chain order" aria-valuetext={tipRange(rows[index])}
      title="Drag to trace a tip back to its chain"
      onKeyDown={e => e.stopPropagation()}
      onChange={e => select(e.target.valueAsNumber)} />
  </div>
}

function tipRange(row: Chains['rows'][number]) {
  const size = row.tip.length
  return 'Tip ' + row.index + ' · bytes ' + (row.index * size) + '–' + ((row.index + 1) * size - 1)
}

export function KeyReadout({ chains, tip, select }: { chains: ChainData, tip?: number, select: (row: number) => void }) {
  const row = tip === undefined ? undefined : chains.rows[tip]
  return <div className="key-readout">
    <span>{row ? tipRange(row) : 'Public key · leaf ' + chains.leaf}</span>
    {row && <TipStrip rows={chains.rows} index={row.index} select={select} />}
    <code>{row ? row.values.at(-1) : chains.publicKey}</code>
  </div>
}
