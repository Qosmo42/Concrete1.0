import { Calculation } from './Calculation.tsx'
import type { KeyboardEvent } from 'react'
import { BipCode } from './BipCode.tsx'
import { chainSteps } from './bipSteps.ts'
import { hex } from './wots.ts'
import { digitAt, inspectOperation, MESSAGE_DIGITS, signatureOffset, type ChainData } from './wotsTw.ts'
import { addressTopic, HashFlow } from './HashFlow.tsx'
import { FormulaLink, useFormulaDisclosure } from './FormulaLink.tsx'
import { Icon } from './Icons.tsx'
import { TIP } from './proofSteps.ts'
import { moveChainCell } from './chainLayout.ts'
import './chainInspector.css'

export type Cell = { chain: number, position: number }
export type OpenCell = (cell: Cell) => void

export function ChainInspector({ cell, chains, choose, generating, showTips, signing, pause, playing }: {
  signing?:boolean,
  cell: Cell, chains: ChainData, choose: OpenCell, pause: () => void, playing:boolean, generating: boolean, showTips: () => void,
}) {
  const { chain, position } = cell
  const start = generating ? 0 : chains.rows[chain].start
  const limit = signing ? chains.rows[chain].start : TIP
  const supplied = !generating && position === start
  const offset = signatureOffset(chains, chain)
  const digit = chains.scheme === 'WOTS+C' ? 'Mapped digit' : chain < MESSAGE_DIGITS ? 'Message digit' : 'Checksum digit'
  const heading = <>Chain {chain}
    {supplied && <> · {digit} <code>0x{digitAt(chains, chain)}</code></>}
    <span className="sr-only"> {supplied ? 'signature' : position === 0 ? 'PRF' : 'hash'} at position {position}</span></>

  function move(e: KeyboardEvent<HTMLElement>) {
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement ||
        e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
    if(e.key==='Escape'){
      e.preventDefault()
      const matrix=document.querySelector<SVGSVGElement>('main .chain-map')
      matrix?.focus({preventScroll:true})
      matrix?.scrollIntoView({block:'nearest'})
      return
    }
    const next = moveChainCell(e.key, cell, chains.rows, generating, signing)
    if (!next) return
    e.preventDefault()
    if (next.chain !== chain || next.position !== position) choose(next)
  }

  return <Calculation className="chain-inspector" quiet={playing} pause={pause} onKeyDown={move} title={heading}>
      {supplied ? <SignatureInput chains={chains} chain={chain} offset={offset}/> : <ChainHash operation={inspectOperation(chains, chain, position)} cell={cell} generating={generating} />}
      {supplied && start !== TIP && <button className="first-hash" onClick={() => choose({chain, position:start+1})}>
        <span>{TIP-start} {start === TIP-1 ? 'hash' : 'hashes'} to the tip</span>
        {start === TIP-1 ? 'Hash once' : 'First hash'} <Icon name="right" size={14}/>
      </button>}
      {signing && <p className="sc-stop-note">{digit} {chain % MESSAGE_DIGITS} = {limit}. {position===limit
        ? `Include these 16 bytes at offsets ${offset}–${offset+15} of the ${chains.scheme} signature.`
        : `Hash ${limit-position} more ${limit-position===1?'time':'times'} to reach the signature value.`}</p>}
      {!signing && position === TIP && <button className="see-tips" onClick={showTips}>
        {supplied && <span>The signature supplies this tip.</span>}
        See all {chains.rows.length} tips <Icon name="right" size={14}/>
      </button>}
      <BipCode pause={pause} steps={chainSteps(chains.scheme==='WOTS-TW',chain,position,supplied,signing)}/>
  </Calculation>
}

// A striped input comes straight from the signature. Its digit tells the
// verifier where to put the bytes in the chain, not how to derive them.
function SignatureInput({chains, chain, offset}: {chains: ChainData, chain: number, offset: number}) {
  const {id, selected, disclosure, onKeyDown} = useFormulaDisclosure('signature')
  const {start, values} = chains.rows[chain]
  const counter = chains.scheme === 'WOTS+C'
  return <div className="hash-flow" onKeyDown={onKeyDown}>
    <div className="hf-operation" data-linked={selected !== null}>
      <div className="formula-expression hf-equation signature-input">
        <span><button type="button" {...disclosure(0)}>signature[{offset}:{offset+16}]</button></span>
        <span className="hf-result">
          <span aria-hidden="true">→</span>
          <button type="button" {...disclosure(1)} aria-label={'Position '+start+', 16-byte input'}>
            <i aria-hidden="true" />Position {start}<Icon name={selected === 1 ? 'minus' : 'plus'} size={14}/>
          </button>
        </span>
      </div>
      <FormulaLink target={selected ?? undefined}/>
    </div>
    <div id={id} className="hash-explanation" hidden={selected===null} aria-live="polite" aria-atomic="true">
      {selected===0 && <>
        <div className="topic-title"><h3>{chains.scheme} signature</h3><span>Bytes {offset}–{offset+15}</span></div>
        <p>{counter && 'The counter takes the first two bytes. '}Each chain contributes 16 bytes.
          {' '}Chain {chain} starts at byte <code>{counter && '2 + '}{chain} × 16 = {offset}</code>.
          {' '}Its digit <code>0x{digitAt(chains,chain)}</code> places these bytes at position {start}.</p>
      </>}
      {selected===1 && <div className="hf-bytes"><span>16 bytes</span><code>{values[0]}</code></div>}
    </div>
  </div>
}

type Operation = ReturnType<typeof inspectOperation>

export function ChainHash({ operation, cell, generating, initialTopic }: {
  operation: Operation, cell: Cell, generating: boolean, initialTopic?: number
}) {
  const { prf, parts, digest, start, changed } = operation
  const { position, chain } = cell
  const tw = parts[1][9] < 16
  const count = tw ? 35 : 32
  const previous = position - 1
  const fromSignature = !generating && previous === start
  const sourceText = prf
    ? 'The signer uses this private seed to derive all ' + count + ' starts. The verifier never needs it. This example uses a public test value.'
    : fromSignature ? 'The verifier takes these 16 bytes from the signature and starts hashing here. Earlier positions are unnecessary.'
    : previous === 0 ? 'The PRF produced these 16 bytes for chain ' + chain + '. They go into the first hash with the address for step 0.'
    : 'The first 16 bytes of the previous hash become the input here. Hash them with the address for step ' + previous + ' to get position ' + position + '.'
  const explanation = prf ? 'The PRF starts chain ' + chain + ' with these bytes.'
    : position === TIP ? 'This tip is one of ' + count + ' inputs to the public key hash.'
    : undefined
  return <HashFlow initialTopic={initialTopic} parts={parts} result={digest.slice(0, 32)}
    caption={position === TIP ? 'Tip at 15' : 'Position ' + position}
    address={addressTopic(parts[1], tw ? prf ? 'WotsTwPrf' : 'WotsTwHash' : prf ? 'WotsCPrf' : 'WotsCHash', prf ? 'Chain ' + chain : 'Step ' + previous)}
    input={{
      label: prf ? 'Secret seed' : 'Position ' + previous, symbol:prf?'sk_seed':'M_1',
      preview: (prf ? 'Demo · ' : '') + hex(parts[2]).slice(0, prf ? 4 : 8) + '…',
      meta: prf ? '16 bytes' : (fromSignature ? 'Signature' : 'Previous result') + ' · 16 bytes',
      content: <><p>{sourceText}</p><code>{hex(parts[2])}</code></>,
    }}
    digest={digest} explanation={explanation}
    notice={changed && <p className="changed-input">This hash uses the modified value at position {start}.</p>} />
}

