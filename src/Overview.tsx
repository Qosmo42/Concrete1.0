import { step as code } from './bipSteps.ts'
import { useState } from 'react'
import { HypertreeGlyph } from './HypertreeMap.tsx'
import { Equation } from './Equation.tsx'
import { NODE_BYTES, WOTS_BYTES, type FxProof, type FxTree } from './fxmss.ts'
import { Icon } from './Icons.tsx'
import { LEAVES } from './merkle.ts'
import { useExample } from './ExampleContext.ts'
import './overview.css'

const scenarios = (next:number)=>({
  known: {
    label: 'Counter known',
    title: 'Leaf '+next+' is next',
    text: 'Before releasing a signature with leaf '+next+', the signer saves '+(next+1)+' as the next counter.',
  },
  lost: {
    label: 'Counter lost',
    title: 'Switch to the stateless path',
    text: 'Guessing could reuse a one-time key. The larger signature needs no counter and works with the same public key.',
  },
  spent: {
    label: 'All leaves spent',
    title: 'Why is the next signature larger?',
    text: 'The stateless path needs no counter. Its signature carries a FORS proof and five layers of tree proofs.',
  },
})
type Scenario = keyof ReturnType<typeof scenarios>
const statefulSize = (proof: FxProof) => 1 + 16 + Math.ceil(proof.leaf.depth / 8) + proof.bytes
const forsBytes = 16 * 10 * (13 + 1)
const layersBytes = 5 * 704
const statelessBytes = 1 + 16 + forsBytes + layersBytes

function SizeEquation({ scenario, proof }: { scenario: Scenario, proof: FxProof }) {
  const stateful = scenario === 'known'
  const { leaf, bytes: fxBytes } = proof
  return <Equation cycle={scenario} title={stateful ? 'Stateful signature size' : 'Stateless signature size'}
    steps={stateful ? [code('sfSign','Signature'),code('fxSign','FXMSS',undefined,1315)] :
      [code('slSelect','Indicator'),code('slSign','Signature')]} operator="="
    formula={stateful ? <>Height + R + index + FXMSS</> : <>Tag + R + FORS + hypertree</>}
    inputs={stateful ? `1 + 16 + 1 + ${fxBytes}` : `1 + 16 + ${forsBytes} + ${layersBytes}`}
    result={(stateful ? statefulSize(proof) : statelessBytes).toLocaleString('en-US') + ' B'}>
    {stateful ? <>
      <p>Counter {proof.slot} selects index {leaf.index} at height 255 − {leaf.depth} = {255 - leaf.depth}.</p>
      <p>Count one byte for the height, 16 for the randomizer R and ⌈{leaf.depth} / 8⌉ = 1 for the index.</p>
      <p>WOTS+C contributes 2 + 32 × 16 = {WOTS_BYTES} bytes. The {leaf.depth} siblings add {leaf.depth * NODE_BYTES}, giving {fxBytes} FXMSS bytes.</p>
    </> : <>
      <p>{scenario === 'spent' ? 'Counter 8 is past the last leaf, key 7.' : 'Without a counter, the signer cannot select a fresh key.'} The first byte is 255, the stateless tag. The randomizer R adds 16 bytes.</p>
      <p>FORS uses ten trees. Each contributes one value and thirteen siblings. That makes 10 × (1 + 13) × 16 = {forsBytes} bytes.</p>
      <p>Each hypertree layer needs 35 WOTS-TW values and nine sibling hashes. Five layers take 5 × (35 + 9) × 16 = {layersBytes} bytes.</p>
    </>}
    <p>The shared public key holds three 16-byte fields. Its 48 bytes are counted separately.</p>
  </Equation>
}

// Keep the same keys, root and proof path when arriving from Use keys.
function SmallTree({ scenario, tree }: { scenario: Scenario, tree: FxTree }) {
  const {slot:next}=useExample()
  const nodes = tree.rows.map(row => row.map(node => {
    const { depth, index, slot } = node
    const balanced = tree.shape === 'balanced'
    return {
      depth, index, slot,
      x: balanced ? (index + .5) * 320 / 2 ** depth : 160 - depth * 20 + index * (48 + 14 * (LEAVES - 1 - depth)),
      y: 14 + depth * 162 / (tree.rows.length - 1),
      active: scenario === 'known' && tree.proofs[next].path.includes(node),
    }
  }))
  return <svg viewBox="0 0 320 196" aria-hidden="true">
    {nodes.slice(1).map(row => row.map(node => {
      const parent = nodes[node.depth - 1][node.index >> 1]
      return <line key={node.depth + '-' + node.index} className={node.active ? 'chosen' : undefined}
        x1={node.x} y1={node.y} x2={parent.x} y2={parent.y} />
    }))}
    {nodes.flat().map(({ x, y, index, slot, depth, active }) => {
      const used = slot !== undefined && (scenario === 'spent' || (scenario === 'known' && slot < next))
      return <g key={depth + '-' + index} transform={`translate(${x} ${y})`}
        className={active ? 'chosen' : used ? 'used' : undefined}>
        {depth === 0 && <circle r={13} className="rim" />}
        {slot !== undefined && active && <circle r={18.5} className="rim" />}
        <circle r={slot !== undefined ? 14.5 : depth === 0 ? 9 : 8} />
        {slot !== undefined && <text y="0.36em">{scenario === 'lost' ? '?' : slot}</text>}
        {used && <path d="M-11 11 11 -11" />}
      </g>
    })}
  </svg>
}

export function SigningPaths({ tree, exhausted }: { tree: FxTree, exhausted: boolean }) {
  const {slot:next}=useExample()
  const states=scenarios(next)
  const [scenario, setScenario] = useState<Scenario>(exhausted ? 'spent' : 'known')
  const stateful = scenario === 'known'
  const { title, text } = states[scenario]
  const proof = tree.proofs[scenario === 'spent' ? LEAVES - 1 : next]
  const statefulBytes = statefulSize(proof)
  return <main className="overview">
    <div className="intro">
      <h1>Why two signing paths?</h1>
      <p>{scenario === 'spent'
        ? 'Eight messages spent eight one-time keys. Message 9 takes the other path under the same public key.'
        : 'Each leaf on the left represents a key that can sign only once. A counter tracks the next unused leaf. What happens if that record is lost?'}</p>
    </div>
    <section aria-label="Compare signing paths">
      <div className="scenarios" role="group" aria-label="Signer’s counter">
        {(Object.keys(states) as Scenario[]).map(id =>
          <button key={id} aria-pressed={scenario === id} onClick={() => setScenario(id)}>{states[id].label}</button>)}
      </div>
      <div className="comparison">
        <p className="shared-key">Public key <span>3 × 16 = 48 bytes</span></p>
        <div className="fork" aria-hidden="true" />
        <div className="two-paths">
          <div className={stateful ? 'pathway current' : 'pathway'}>
            <SmallTree scenario={scenario} tree={tree} />
            <div className="size-label">
              <h2>{scenario === 'spent' ? 'Last stateful' : 'Stateful'}</h2><span>{statefulBytes} bytes</span>
            </div>
            <div className="size-bar"><div style={{width: 100 * statefulBytes / statelessBytes + '%'}} /></div>
          </div>
          <div className={!stateful ? 'pathway current' : 'pathway'}>
            <HypertreeGlyph proof overview active={!stateful}/>
            <div className="size-label">
              <h2>Stateless</h2><span>{statelessBytes.toLocaleString('en-US')} bytes</span>
            </div>
            <div className="size-bar"><div /></div>
          </div>
        </div>
      </div>
    </section>
    <section className="playback decision with-equation" aria-label="Signing choice">
      <div className="caption" aria-live="polite" aria-atomic="true">
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      <SizeEquation scenario={scenario} proof={proof} />
      {stateful
        ? <a className="follow" href={'#wots-c/'+next}>Follow leaf {next} <span aria-hidden="true">→</span></a>
        : <button className="follow retry" onClick={() => setScenario('known')}><Icon name="replay" size={16} /> Reset example</button>}
    </section>
    <details className="math">
      <summary>What do the byte counts mean? <Icon name="plus" size={18} /></summary>
      <div className="explanation">
        <div>
          <h3>One 48-byte public key</h3>
          <p>The public key holds a public seed, the stateless root and the stateful root. Each takes 16 bytes. The verifier uses the root for the chosen path.</p>
          <div className="digest">Stateful root in this example<code>{tree.root.digest}</code></div>
        </div>
        <div>
          <h3>Two signature sizes</h3>
          <p>For key {proof.slot}, the {proof.bytes} FXMSS bytes include {WOTS_BYTES} for WOTS+C and {proof.siblings.length * NODE_BYTES} for {proof.siblings.length} sibling hashes. The 18-byte header brings the full signature to {statefulBytes} bytes.</p>
          <p>The stateless signature takes 5,777 bytes. The drawing simplifies five layers of trees, each with 512 leaves.</p>
        </div>
      </div>
    </details>
    <footer><p>Eight one-time keys and one fixed teaching message.</p></footer>
  </main>
}
