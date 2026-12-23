import { FunctionFamilies } from './FunctionFamilies.tsx'
import { addressedFunction } from './hashFamilies.ts'
import { useCodeInput } from './CodeScope.tsx'
import { DetailName, Name, useBipNames } from './BipNames.tsx'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { AddressView, type AddressKind } from './AddressView.tsx'
import { Icon } from './Icons.tsx'
import { DigestSplit, FormulaLink, useFormulaDisclosure, type FormulaChoice } from './FormulaLink.tsx'
import { hex, sha256 } from './wots.ts'
import './hashFlow.css'

// Use the diagram's names in the same order as the two inputs to H.
export function pathLabels(height: number, leaf: number, siblingFirst: boolean): [string,string] {
  const child = height === 1 ? 'Leaf ' + leaf : 'H' + (height - 1)
  const sibling = 'S' + height
  return siblingFirst ? [sibling,child] : [child,sibling]
}

type Topic = {
  label: string
  symbol?: string
  preview?: string
  meta: string
  content: ReactNode
}

// A diagram can expose the same input twice, as a node and as a term
// in the equation. Both controls can then open or close one explanation.
export const HashChoice=createContext<FormulaChoice|undefined>(undefined)

type HashProps = {
  initialTopic?: number
  parts: Uint8Array[]
  address: Topic & {kind:AddressKind}
  input: Topic
  operand?: string
  digest?: string
  explanation?: string
  result: string
  caption: string
  notice?: ReactNode
}

export function addressTopic(bytes: Uint8Array, kind: AddressKind, preview: string): HashProps['address'] {
  return {
    kind, label: 'Address', symbol:'ADRS', preview, meta: kind + (bytes.length === 10 ? ' · 10-byte prefix' : ' · 22 bytes'),
    content: <AddressView bytes={bytes} kind={kind} />,
  }
}

// Chain steps retain the full digest. Other operations store only the
// first half, so recover the rest from the same inputs on demand.
function HashResult({ parts, digest, result }: Pick<HashProps,'parts'|'digest'|'result'>) {
  const [computed, setComputed] = useState<string | null>()
  useEffect(() => {
    if (digest) return
    let active = true
    sha256(...parts).then(bytes => { if (active) setComputed(hex(bytes)) },
      () => { if (active) setComputed(null) })
    return () => { active = false }
  }, [digest, parts])
  const full = digest ?? computed
  return <DigestSplit kept={result} discarded={full&&full.slice(32)}/>
}

// The first two inputs are always the padded public seed and the address.
// The final operand groups the remaining bytes in their actual hashing order.
export function HashFlow({ parts, address, input, operand, digest, explanation, result, caption, notice, initialTopic }: HashProps) {
  const {bip}=useBipNames()
  const choice=useContext(HashChoice)
  const {id, selected, disclosure: control, onKeyDown} = useFormulaDisclosure('hash/'+address.kind+'/'+(initialTopic??''),initialTopic ?? null,choice)
  useCodeInput(selected===0||(selected!==null&&selected>=3)?'hash':undefined)
  const publicSeed: Topic = {
    label: 'Public seed', symbol:'pk_seed', preview: '16 B + padding', meta: '16 bytes',
    content: <>
      <p>The signer and verifier share this value. It stays the same for every chain and step. Both add 48 zero bytes after it.</p>
      <code>{hex(parts[0].slice(0, 16))}</code>
    </>,
  }
  const padding: Topic = {
    label: 'Padding', meta:'48 zero bytes',
    content: <>
      <p>Append 48 zero bytes to the 16-byte public seed to fill one 64-byte SHA-256 block.</p>
      <code>{hex(parts[0].slice(16))}</code>
    </>,
  }
  const operation=addressedFunction(address.kind,parts.length-2)
  const output: Topic = {
    label: caption, meta: '16 bytes',
    content: <>
      <p>SHA-256 hashes the inputs in order (∥). <code>[:16]</code> keeps the first 16 bytes. {explanation}</p>
      <HashResult key={result} parts={parts} digest={digest} result={result}/>
    </>,
  }
  // The key generation diagram links directly to the result at index 3.
  const inputs = [publicSeed, address, input, output, padding]
  const comparing = selected === inputs.length
  const familyControl = control(inputs.length)
  const active = selected === null || comparing ? null : inputs[selected]
  function disclosure(index: number) {
    const topic = inputs[index]
    return {
      'aria-label': topic === output ? caption + ', 16-byte result' : topic.symbol ? topic.label+', '+topic.symbol : topic.label,
      'data-key-term': comparing && (operation==='PRF'?index===2:index===1) || undefined,
      ...control(index),
    }
  }
  function term(topic: Topic) {
    if (topic.symbol && !topic.symbol.startsWith('M_')) return <Name bip={bip} symbol={topic.symbol} label={topic.label} />
    return operand ?? topic.label
  }
  return <div className="hash-flow" onKeyDown={onKeyDown}>
    {notice}
    <div className="hf-operation" data-linked={comparing||!!active}>
      <div className="formula-expression hf-equation">
        <span className="hf-function"><button type="button" className="fn-symbol" {...familyControl}
          title={'Compare '+operation+' with other functions'}>{operation}</button> =</span>
        <span><strong className="formula-hash">SHA-256</strong>(</span>
        <span className="hf-operand"><button type="button" {...disclosure(0)} title={publicSeed.preview}>{term(publicSeed)}</button></span>
        <span className="hf-operand"><span className="hf-join" title="Concatenate the bytes">∥</span><button type="button" {...disclosure(4)}>zeros(48)</button></span>
        <span className="hf-operand"><span className="hf-join" title="Concatenate the bytes">∥</span><button type="button" {...disclosure(1)} title={address.preview}>{term(address)}{parts[1].length===10?'[:10]':''}</button></span>
        <span className="hf-tail">
          <span className="hf-operand"><span className="hf-join" title="Concatenate the bytes">∥</span><button type="button" {...disclosure(2)} title={input.preview}>{term(input)}</button>)<span title="Keep the first 16 bytes">[:16]</span></span>
          <span className="hf-result">
            <span aria-hidden="true">→</span>
            <button type="button" {...disclosure(3)}>
              {caption}<Icon name={active === output ? 'minus' : 'plus'} size={14}/>
            </button>
          </span>
        </span>
      </div>
      <FormulaLink target={selected ?? undefined}/>
    </div>
    <div id={id} className="hash-explanation" hidden={!active&&!comparing} aria-live={comparing?undefined:'polite'} aria-atomic="true">
      {comparing ? <FunctionFamilies key={operation} name={operation}/> : active === output ? output.content : active && <>
        <div className="topic-title">
          <h3>{active.symbol ? <DetailName label={active.label} symbol={active.symbol}/> : active.label}</h3>
          <span>{active.meta}</span>
        </div>
        {active.content}
      </>}
    </div>
  </div>
}
