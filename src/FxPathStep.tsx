import { KeyEquation, PairEquation } from './Equation.tsx'
import { CompareRoot, type TreeTrace } from './ProofEquation.tsx'
import { pairAt } from './proofSteps.ts'
import type { Chains } from './wots.ts'

function Value({ name, hash, changed }: { name: string, hash: string, changed?: boolean }) {
  return <span className={'path-value' + (changed ? ' different' : '')}>
    <span>{name}</span>
    <code>{hash.slice(0,8)}…</code>
  </span>
}

// The diagram chooses one operation. Keep the short path cue above its
// equation so an open input can follow the next sibling in the same place.
export function FxPathStep({ chains, tree, level, comparing, pause }: {
  chains: Chains, tree: TreeTrace, level: number, comparing: boolean, pause: () => void
}) {
  const { hashes, expected, siblings, wrongAt } = tree
  if (comparing) {
    const rebuilt = hashes.at(-1)!
    return <div className="path-comparison">
      <div className="path-equation">
        <Value name="Rebuilt root" hash={rebuilt} changed={rebuilt !== expected}/>
        <span className="path-equal">{rebuilt === expected ? '=' : '≠'}</span>
        <Value name="Expected root" hash={expected} />
      </div>
      <CompareRoot tree={tree} pause={pause}/>
    </div>
  }
  if (level === 0) return <>
    <span className="path-cue">32 tips × 16 bytes = 512 bytes</span>
    <KeyEquation chains={chains} pause={pause} persistent asLeaf/>
  </>
  const pair = pairAt(chains, hashes, siblings, level)
  return <>
    <span className="path-cue" data-changed={level === wrongAt}>
      <i className="key-signed" aria-hidden="true"/> Sibling {level} on the {pair.siblingFirst ? 'left' : 'right'}
      {level === wrongAt && ' · bit changed'}
    </span>
    <PairEquation {...pair} index={pair.parentIndex} pause={pause}
      path={{level,leaf:chains.leaf}} persistent/>
  </>
}
