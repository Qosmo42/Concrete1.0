import type { CSSProperties } from 'react'
import { useSigningNavigation } from './SigningNavigation.ts'
import { Icon } from './Icons.tsx'
import { TIP } from './proofSteps.ts'
import { MESSAGE_DIGITS, type ChainSet, type TwChains } from './wotsTw.ts'
import './diagramPreview.css'

export const previewWidth = 156
export const previewHeight = 64

// One column per chain. A signer hashes up to each square, a verifier
// continues from it. During key generation there is no signature yet.
export function ChainPreview({chains, open, className, style, signing, buildRound, inline}: {
  chains:ChainSet, open:()=>void, className:string, style:CSSProperties
  signing?:boolean, buildRound?:number, inline?:boolean
}) {
  const {rows, scheme, leaf} = chains
  const checksum = scheme === 'WOTS-TW'
  const width = rows.length*4 + (checksum ? 6 : 0)
  const generating = buildRound !== undefined
  const title = generating ? 'All 32 chains advance together to position 15.'
    : 'Each square marks the signature position on one '+scheme+' chain.' +
      (checksum ? ' The last three chains encode the checksum.' : '')
  return <button type="button" className={'diagram-preview '+className}
    style={{...style,width:previewWidth,height:previewHeight}} aria-expanded={inline ? false : undefined}
    aria-label={`Show ${rows.length} chains for leaf ${leaf} (${scheme})`}
    title={title} onClick={open}>
    <svg viewBox={`0 0 ${width} 32`} width={width} height="32" aria-hidden="true">
      {checksum && <path d={`M${MESSAGE_DIGITS*4+3} 0V32`} stroke="var(--node-stroke)"/>}
      {rows.map(({index, start}) => {
        const x = index*4 + 2 + (index>=MESSAGE_DIGITS ? 6 : 0)
        const position = generating ? Math.min(TIP,Math.max(0,buildRound)) : start
        const y = 30 - 28*position/TIP
        return <g key={index}>
          <path d={`M${x} 2V30`} stroke="var(--line)"/>
          <path d={`M${x} ${signing || generating ? 30 : 2}V${y}`} stroke="var(--accent-stroke)"/>
          <rect x={x-1.5} y={y-1.5} width="3" height="3" rx=".6"
            fill={generating && buildRound<0 ? 'var(--node-stroke)' : 'currentColor'}/>
        </g>
      })}
    </svg>
    <span>Show {rows.length} chains <Icon name={inline?'down':'right'} size={15}/></span>
  </button>
}

// Keep the stem on the chosen leaf even when the preview must move
// sideways to fit the first or last leaf in the visible window.
export function LayerChains({chains,anchor,width,open}: {
  chains:TwChains, anchor:number, width:number, open:()=>void
}) {
  const signing = !!useSigningNavigation()
  const left = Math.max(4,Math.min(anchor-previewWidth/2,width-previewWidth-4))
  return <ChainPreview chains={chains} signing={signing} open={open} className="hp-open-chains"
    style={{left,'--stem':(anchor-left)+'px'} as CSSProperties}/>
}
