import { useState } from 'react'
import { Equation } from './Equation.tsx'
import { BipCode } from './BipCode.tsx'
import { signatureSteps, step } from './bipSteps.ts'
import { Icon } from './Icons.tsx'
import { NODE_BYTES, WOTS_BYTES } from './fxmss.ts'
import { signatureLayout } from './signatureLayout.ts'
import type { ChainSet } from './wotsTw.ts'
import './signatureSize.css'

function SignatureBytes({ layout, initial, name, signing }: {
  layout: ReturnType<typeof signatureLayout>, initial: number, name: string, signing: boolean
}) {
  const { fields, groups, total } = layout
  const [active, select] = useState(initial)
  const field = fields[active]
  const range = `Bytes ${field.start}–${field.end-1}`
  const go = (i: number) => select(Math.min(fields.length-1,Math.max(0,i)))
  const sibling=field.part==='sibling'
  const valueIndex=sibling ? active-groups.at(-1)!.first : active
  const source=name==='WOTS-TW' ? [
    signing ? step('twSign','Chain','i = '+active,[784,786]) : step('twRead','Chain','i = '+active),
    step('wots_tw_message_to_indexes','Digits',undefined,field.part==='checksum'?704:699),
  ] : name==='FXMSS' ? signatureSteps(true,!signing,sibling?'auth':'wots',valueIndex) : active===0 ? [
    signing ? step('cSign','Counter',undefined,959) : step('cCounter','Counter'),step('wots_c_map_digest','Check'),
  ] : [
    signing ? step('cSign','Chain','i = '+(active-1),[956,958]) : step('cRead','Chain','i = '+(active-1)),
    step('wots_c_map_digest','Digits',undefined,849),
  ]
  return <div className="signature-bytes">
    <div className="signature-groups" role="group" aria-label="Signature fields">
      {groups.map(group =>
        <button key={group.part} aria-pressed={field.part === group.part}
          onClick={() => select(group.first)}>
          <i className={'part-' + group.part} />
          <span>{group.label}</span>
          <code>{group.bytes} bytes</code><Icon name="right" size={13}/>
        </button>)}
      <div><strong>{name} signature</strong><code>{total} bytes</code></div>
    </div>
    <div className="byte-strip">
      {fields.map((f,i) => <i key={f.start} aria-hidden="true"
        className={'part-' + f.part + (i === active ? ' current-byte' : '')}
        style={{flexGrow:f.end-f.start}} />)}
      <input type="range" min={0} max={total-1} value={field.start} step={1}
        aria-label={'Explore ' + name + ' signature bytes'} aria-valuetext={field.label + ', ' + range}
        title="Drag to inspect each part of the signature"
        onChange={e => go(fields.findIndex(f => f.end > e.target.valueAsNumber))}
        onKeyDown={e => {
          if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          go(active + (['ArrowRight','ArrowUp'].includes(e.key) ? 1 : -1))
        }} />
    </div>
    <div className="byte-picker">
      <button aria-label="Previous signature field" disabled={!active} onClick={() => go(active-1)}><Icon name="left" size={15}/></button>
      <div aria-live="polite" aria-atomic="true">
        <span>{field.label}</span><span>{range}</span>
        <code>{field.value}</code>
      </div>
      <button aria-label="Next signature field" disabled={active === fields.length-1} onClick={() => go(active+1)}><Icon name="right" size={15}/></button>
    </div>
    <BipCode steps={source}/>
  </div>
}

export function SignatureSize({ chains, index, siblings = [], sibling, pause, signing = false }: {
  chains: ChainSet, index: number, siblings?: string[], sibling?: number, pause: () => void, signing?: boolean
}) {
  const depth = siblings.length
  const tw = chains.scheme === 'WOTS-TW'
  const layout = signatureLayout(chains, siblings)
  // Siblings use the same one-based labels as the tree and follow every chain.
  const initial = sibling ? layout.fields.length - depth + sibling - 1 : index + Number(!tw)
  const name = depth ? 'FXMSS' : chains.scheme
  return <Equation title={`${name} signature`} symbol={depth?'fxmss_signature':'signature'} cycle={depth} pause={pause}
    trigger={depth ? <>
      <span className="proof-size-math">{WOTS_BYTES} + {depth} × {NODE_BYTES} = </span>
      <b>{layout.total} B</b><span className="proof-size-label">{signing?' FXMSS':' signature'}</span>
    </> : layout.total + ' B signature'}
    triggerLabel={'Show ' + name + ' signature size'}
    summary={<SignatureBytes signing={signing} key={initial} layout={layout} initial={initial} name={name} />}
    formula={depth ? <>|σ<sub>FXMSS</sub>| = |σ<sub>C</sub>| + 16 × depth</>
      : tw ? <>|σ<sub>TW</sub>| = (32 + 3) × 16</> : <>|σ<sub>C</sub>| = 2 + 32 × 16</>}>
    {signing ? <p>For digit <i>d</i>, hash the chain start <i>d</i> times. Keep that 16-byte value. {tw ? 'The final three chains sign the checksum.' : 'The first two bytes hold the search counter.'}</p> : <>
    <p>Each striped chain value takes 16 bytes. From position <i>d</i>, the verifier hashes 15 − <i>d</i> times to reach the tip.</p>
    <p>{tw ? 'The verifier computes all 35 positions from the message, including the last three from its checksum.'
      : 'The verifier reads the first two bytes as a counter and uses it with the digest to find the 32 positions.'}</p></>}
    {depth > 0 && chains.scheme === 'WOTS+C' && <p>Depth = 255 − {chains.leafHeight} = {depth}. The proof adds one 16-byte sibling per level, starting at the leaf.</p>}
  </Equation>
}
