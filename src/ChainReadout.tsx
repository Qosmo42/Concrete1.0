import type { CSSProperties } from 'react'
import { KeyEquation } from './Equation.tsx'
import type { Cell } from './ChainInspector.tsx'
import { digitAt, MESSAGE_DIGITS, type ChainData } from './wotsTw.ts'
import { KeyReadout } from './TipFlow.tsx'
import './chainReadout.css'

// Keep the digits and the rows in the same order. One range input lets
// touch and keyboard users scan every position with a single tab stop.
function DigitReadout({ chains, index, follow }: {
  chains: ChainData, index: number, follow: (i:number) => void
}) {
  const { rows } = chains
  const tw = chains.scheme === 'WOTS-TW'
  const checksum = tw && index >= MESSAGE_DIGITS
  const source = !tw ? 'Mapped hash' : checksum ? 'Checksum' : 'Message'
  const start = rows[index].start
  const digit = digitAt(chains, index)
  return <div className="chain-insight digit-insight">
    <span className="digit-source">{source}</span>
    <div className="digit-strip" style={{'--slot':100 / rows.length + '%'} as CSSProperties}>
      {rows.map(({index:i}) => <span key={i} aria-hidden="true"
        className={(i >= MESSAGE_DIGITS ? 'check-digit ' : '') + (index === i ? 'selected-digit' : '')}>
        {digitAt(chains,i)}
      </span>)}
      <input type="range" min={0} max={rows.length-1} step={1} value={index}
        aria-label={tw ? 'Message and checksum digits' : 'Mapped hash digits'}
        aria-valuetext={`${source} digit 0x${digit}, chain ${index}, position ${start}`}
        title="Drag across the digits to follow their starting positions"
        onChange={e => follow(e.target.valueAsNumber)} onKeyDown={e => e.stopPropagation()} />
    </div>
    <span className="digit-mapping">Chain {index} <code>0x{digit}</code> →
      <span className="signed-position"><i className="key-signed" />Position {start}</span>
    </span>
  </div>
}

// Mapping and aggregation have their own controls. During the chain
// itself the selected cell supplies the equation directly.
export function ChainReadout({chains,selected,generating,follow,level,readingDigits,pause}: {
  chains:ChainData, selected:Cell, generating:boolean, follow:(index:number)=>void,
  level:number, readingDigits:boolean, pause:()=>void
}) {
  if (readingDigits) return <DigitReadout chains={chains} index={selected.chain} follow={follow} />
  if (level===-1) return <div className="chain-insight final-output">
    <KeyReadout chains={chains} select={follow} tip={selected.chain}/>
  </div>
  return <KeyEquation chains={chains} generating={generating} pause={pause} persistent/>
}
