import { Calculation } from './Calculation.tsx'
import { BipCode } from './BipCode.tsx'
import { fxSteps, tipSteps, type CodeStep } from './bipSteps.ts'
import { DetailName } from './BipNames.tsx'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { addressTopic, HashFlow } from './HashFlow.tsx'
import { Icon } from './Icons.tsx'
import { decodeHex, HEIGHT, type Example } from './merkle.ts'
import { hashInput, hex, type Chains } from './wots.ts'
import { tipInputs, type ChainData } from './wotsTw.ts'
import './equation.css'

export const brief = (value: string) => value.slice(0, 6) + '…'

// Keep the symbolic expression in place. The values move from operands to
// result each time the player reaches a new operation, including on rewind.
export function Equation({ formula, inputs, result, title, symbol, children, steps, pause, cycle, trigger, triggerLabel, onExpandedChange, summary, flow, persistent, controls, operator = '→' }: {
  onExpandedChange?:(open:boolean)=>void, triggerLabel?: string, persistent?: boolean, controls?:ReactNode
  formula: ReactNode, inputs?: ReactNode, result?: ReactNode, trigger?: ReactNode, title: string, symbol?: string, children?: ReactNode,
  steps?: CodeStep[], pause?: () => void, cycle: string | number, operator?: string, summary?: ReactNode, flow?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  if (persistent) return <Calculation title={title} className="concise" pause={pause} steps={controls}>
    {flow}{children}
    {steps && <BipCode steps={steps} pause={pause}/>}
  </Calculation>
  function expand(next:boolean) {
    setOpen(next)
    onExpandedChange?.(next)
  }
  function inspect() {
    pause?.()
    expand(!open)
  }
  const details = <>
    <div className="math-line">{formula}</div>
    {children}
  </>
  return <div className={trigger ? 'proof-status' : 'equation'}>
    {trigger ? <button className="calculation-trigger" aria-controls="calculation-panel" aria-expanded={open} title={triggerLabel ?? 'See calculation · ' + title}
      aria-label={triggerLabel ?? 'See calculation'} aria-describedby={id + '-values'} onClick={inspect}>
      <span id={id + '-values'}>{trigger}</span>
      <Icon name={open?'minus':'plus'} size={13} />
    </button> : <>
    <div className="math-line">{formula}</div>
    <div className="substitution" key={cycle}>
      <span className="arguments">{inputs}</span>
      <span className="becomes">{operator}</span>
      <strong className="answer">{result}</strong>
    </div>
    <button className="inspect-math lesson-link" aria-controls="calculation-panel" aria-expanded={open} onClick={inspect}>
      See calculation <Icon name={open?'minus':'plus'} size={14} />
    </button>
    </>}
    {open && <Calculation title={symbol ? <DetailName label={title} symbol={symbol}/> : title}
        className={flow || (trigger && summary) ? 'concise' : ''} close={() => expand(false)}>
        {flow ? <>
          {flow}
          {children}
        </> : trigger && summary ? <>
          <div className="calculation-summary">{summary}</div>
          <details className="calculation-details">
            <summary><Icon name="down" size={15} />Details</summary>
            {details}
          </details>
        </> : details}
        {steps && <BipCode steps={steps}/>}
    </Calculation>}
  </div>
}

export function Field({ label, value }: { label: string, value: string }) {
  return <div className="byte-field"><span>{label}</span><code>{value}</code></div>
}

function PlainHashBytes({ parts, labels, result }: {
  parts: Uint8Array[], labels: string[], result: string
}) {
  const bytes = parts.reduce((total, part) => total + part.length, 0)
  return <>
    <p>Join the fields in order (∥) and hash all {bytes} bytes once with SHA-256.</p>
    {parts.map((part, i) => <Field key={i} label={labels[i] + ' · ' + part.length + ' B'} value={hex(part)} />)}
    <Field label="SHA-256(input) · 32 B" value={result} />
  </>
}

function useTipHash(chains:ChainData,asLeaf?:boolean) {
  const parts = useMemo(() => tipInputs(chains), [chains])
  const tips = useMemo(() => parts.slice(2).map(hex), [parts])
  const n = tips.length
  const tw = chains.scheme === 'WOTS-TW'
  const path = tw ? 'sl' : 'sf'
  const formula = <><i>L</i><sub>{chains.leaf}</sub> = <i>T</i><sub>{path}</sub>(pk_seed, ADRS, tip<sub>0</sub> ∥ … ∥ tip<sub>{n-1}</sub>)</>
  const flow=<HashFlow parts={parts} result={chains.publicKey} caption={asLeaf ? 'Leaf '+chains.leaf : chains.scheme + ' public key'}
      address={addressTopic(parts[1], tw ? 'WotsTwPk' : 'WotsCPk', 'Leaf ' + chains.leaf)}
      input={{
        label: n + ' tips', symbol:'M_l', preview: n * 16 + ' bytes', meta: n + ' × 16 bytes',
        content: <>
          <p>Take the 16 bytes at position 15 of each chain. Join them in chain order, from 0 through {n-1}.</p>
          <ol className="tip-values" start={0} tabIndex={0} aria-label="Tip values in chain order">
            {tips.map((value, index) => <li key={index}><code>{value}</code></li>)}
          </ol>
        </>,
      }}
      explanation={'These bytes form the public key for leaf ' + chains.leaf + '.'} />
  return {tw,tips,n,formula,flow}
}

export function TipHash({chains}:{chains:ChainData}) {
  return useTipHash(chains,true).flow
}

export function KeyEquation({ chains, pause, trigger, generating, triggerLabel, persistent, asLeaf, controls }: {
  chains: ChainData, pause: () => void, trigger?: ReactNode, generating?: boolean, triggerLabel?: string, persistent?:boolean, asLeaf?:boolean, controls?:ReactNode
}) {
  const {tw,tips,n,formula,flow}=useTipHash(chains,asLeaf)
  const steps=tipSteps(tw,!!generating)
  const title = asLeaf ? chains.scheme+' public key' : persistent ? n+' chain tips' : 'Compress the '+n+' tips'
  return <Equation trigger={trigger} persistent={persistent} controls={controls} title={title} steps={steps} cycle={chains.publicKey} pause={pause}
    triggerLabel={triggerLabel ?? (generating ? `How ${n} tips form leaf ${chains.leaf}` : undefined)}
    formula={formula} inputs={<>{brief(tips[0])} ∥ … ∥ {brief(tips[n-1])}</>} result={brief(chains.publicKey)}
    flow={flow} />
}

export function PairEquation({ left, right, result, depth, index, siblingFirst, pause, expected, trigger, triggerLabel, onExpandedChange, path, persistent }: {
  left: string, right: string, result: string, depth: number, index: number, siblingFirst?: boolean,
  pause: () => void, expected?: string, trigger?: ReactNode, triggerLabel?: string
  onExpandedChange?:(open:boolean)=>void, path?: {level:number, leaf:number}, persistent?:boolean
}) {
  const linked = result.length === 32
  const parts = linked ? hashInput.parent(left, right, depth, index) : [decodeHex(left), decodeHex(right)]
  const building = siblingFirst === undefined
  const childIndex = 2 * index + Number(!!siblingFirst)
  const previous = path && (path.level === 1 ? 'Leaf '+path.leaf : 'Parent '+(path.level-1))
  const sibling = path && 'S'+path.level
  const inputs = previous && sibling ? (siblingFirst ? [sibling,previous] : [previous,sibling]) : undefined
  const labels = inputs ? ['Left · '+inputs[0], 'Right · '+inputs[1]]
    : building ? ['Left child', 'Right child'] : siblingFirst ? ['Left sibling', 'Right node'] : ['Left node', 'Right sibling']
  const order = `Index ${childIndex} is ${siblingFirst ? 'odd, so the sibling goes first' : 'even, so the current node goes first'}.`
  const parent = depth === 0 ? 'Root' : 'Parent'
  const formula = <><i>{parent}</i> = {linked ? <><i>H</i>(pk_seed, ADRS, </> : 'SHA-256('}left ∥ right)</>
  const title = linked ? 'Height '+(255-depth)+' · Index '+index : 'Hash the ordered pair'
  const caption = depth === 0 ? 'FXMSS root' : path ? 'Parent '+path.level : 'Parent'
  return <Equation trigger={trigger} title={title} persistent={persistent} onExpandedChange={onExpandedChange}
    triggerLabel={triggerLabel ?? (building ? depth === 0 ? 'How the FXMSS root is computed' : `Hash pair at height ${255-depth}, index ${index}` : undefined)}
    steps={linked ? fxSteps(depth, index, siblingFirst) : undefined}
    cycle={result} pause={pause} formula={formula}
    inputs={<>{brief(left)} ∥ {brief(right)}</>} result={brief(result)}
    flow={linked && <HashFlow parts={parts} result={result} caption={caption}
      address={addressTopic(parts[1], 'FxmssTree', 'Index ' + index)}
      input={{
        label: 'Children', symbol:'M_2', preview: building ? 'Left ∥ right' : siblingFirst ? 'Sibling first' : 'Sibling last', meta: '2 × 16 bytes',
        content: <>
          {building
            ? <p>Read child {childIndex} first and child {childIndex + 1} second at height {254 - depth}. The parent has height {255 - depth} and index {index}.</p>
            : <p>{order} Divide {childIndex} by two and round down to get parent index {index}.</p>}
          <Field label={labels[0]} value={left} />
          <Field label={labels[1]} value={right} />
        </>,
      }}
      operand={inputs?.join(' ∥ ') ?? 'left ∥ right'} />}>
    {!linked && <>
      <p>{order} Divide by two and round down to get parent index {index}.</p>
      <PlainHashBytes parts={parts} labels={labels} result={result} />
    </>}
    {expected && <>
      {linked && <Field label="Calculated root" value={result} />}
      <Field label="Reference root" value={expected} />
      <p>{result === expected ? 'Every byte matches.' : 'The calculated root differs from the reference.'}</p>
    </>}
  </Equation>
}

export function PlainLeaf({ index, input, result, pause }: {
  index: number, input: string, result: string, pause: () => void
}) {
  return <Equation title="Hash a leaf" pause={pause} cycle={result}
    formula={<><i>L</i><sub>{index}</sub> = SHA-256(UTF-8(“{input}”))</>}
    inputs={hex(new TextEncoder().encode(input))} result={brief(result)}>
    <p>This teaching tree uses plain SHA-256. Encode the text as UTF-8 before hashing it.</p>
    <PlainHashBytes parts={[new TextEncoder().encode(input)]} labels={['Text in hex']} result={result} />
  </Equation>
}
export function MerkleEquation({ example, leaf, step, chains, pause }: {
  example: Example, leaf: number, step: number, chains?: Chains, pause: () => void
}) {
  const proof = example.proofs[leaf]
  if (step === 0) return chains ? <KeyEquation chains={chains} pause={pause} />
    : <PlainLeaf index={leaf} input={example.inputs![leaf]} result={proof.leaf.digest} pause={pause} />
  const { left, right, parent } = proof.steps[step - 1]
  return <PairEquation left={left.digest} right={right.digest} result={parent.digest}
    siblingFirst={left.index === proof.siblings[step-1].index}
    depth={HEIGHT - step} index={parent.index} pause={pause}
    expected={step === HEIGHT ? example.root.digest : undefined} />
}
