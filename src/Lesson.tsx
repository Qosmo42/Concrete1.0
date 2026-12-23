import { siteLink } from './siteLink.ts'
import { useExample } from './ExampleContext.ts'
import { ThemeToggle } from './ThemeToggle.tsx'
import { useVerification } from './VerificationNavigation.ts'
import { BlockMenu } from './BlockMenu.tsx'
import { useSigningNavigation } from './SigningNavigation.ts'
import { useEffect, useReducer, useState, type Dispatch } from 'react'
import type { SigningPath } from './demoSignatures.ts'
import { HEIGHT, type Proof, type Example, type HashNode } from './merkle.ts'
import { describe, prefix, spanOf } from './notation.ts'
import { initialState, navigate, type State, type Action } from './navigation.ts'
import { MerkleEquation } from './Equation.tsx'
import type { Chains } from './wots.ts'
import { TreeFigure } from './Tree.tsx'
import { Icon } from './Icons.tsx'
import './header.css'

export type Stage = 'signing' | 'verification'
type Page = Stage | 'key-generation' | 'overview' | 'wots' | 'wots-tw' | 'merkle' | 'fxmss' | 'fors' | 'hypertree' | 'paths' | 'parameters' | 'adrs'
const sections: Record<Page,string> = {
  overview:'overview', parameters:'parameters', adrs:'adrs', 'key-generation':'shrincs_keygen', signing:'shrincs_sign',
  verification:'shrincs_verify', wots:'wotsc', 'wots-tw':'wots-tw', merkle:'fxmss_pubkey_from_sig',
  fxmss:'fxmss', fors:'fors_pubkey_from_sig', hypertree:'hypertree_verify', paths:'overview',
}

const parameterTopics: Partial<Record<Page, string>> = {
  wots:'WOTS_C_CHAIN_BITS', 'wots-tw':'WOTS_TW_CHAIN_BITS', fxmss:'FXMSS_HEIGHT',
  fors:'SPHX_FORS_COUNT', hypertree:'SPHX_LAYER_COUNT', 'key-generation':'n',
  signing:'FXMSS_INDEX_BITS', verification:'FXMSS_HEIGHT', adrs:'n',
}

export function Header({ pause, page, leaf, path, inChains = false, inFors = false, verificationSlot, specSection, pageHref }: {
  pause?: () => void, page: Page, leaf?: number, path?: SigningPath, inChains?: boolean, inFors?: boolean, verificationSlot?: number, specSection?: string, pageHref?: string
}) {
  const signing = useSigningNavigation()
  const verification = useVerification()
  const section = specSection ?? sections[inFors?'fors':page]
  const topic = inFors ? parameterTopics.fors
    : inChains ? (path === 'stateless' || page === 'hypertree' ? parameterTopics['wots-tw'] : parameterTopics.wots)
    : path === 'stateless' && (page === 'verification' || page === 'adrs') ? 'SPHX_DIGEST_PREFIX_SIZE'
    : path === 'stateless' && page === 'signing' ? 'SHRINCS_SL_SIGNATURE_SIZE'
    : path === 'stateless' && page !== 'overview' ? parameterTopics.hypertree : parameterTopics[page]
  const {slot}=useExample()
  const selected=verificationSlot??leaf??slot
  const stateless = path==='stateless'||page==='wots-tw'||page==='fors'||page==='hypertree'
  const variant = stateless ? '/stateless' : selected ? '/'+selected : ''
  return (
    <header>
      {/* Keyboard navigation here must not advance the lesson underneath. */}
      <div className="masthead" onKeyDown={e=>e.stopPropagation()}>
        <a {...siteLink('#overview')} className="brand" aria-label="SHRINCS Explained" title="SHRINCS Explained home"
          aria-current={page==='overview'?'page':undefined}><span className="brand-mark" aria-hidden="true" />
          <span>SHRINCS <span>Explained</span></span>
        </a>
        <nav aria-label="Lessons" className="lesson-nav">
          <BlockMenu page={page} leaf={leaf??slot} pause={pause} />
          <a {...siteLink('#key-generation')} aria-label="Key generation" aria-current={page === 'key-generation' ? 'page' : undefined}>
            <span className="nav-full">Key generation</span><span className="nav-short">Key gen</span>
          </a>
          <a {...siteLink((page==='signing'&&pageHref) || signing?.home || '#signing'+variant)} aria-current={page === 'signing' ? 'page' : undefined}>
            <span className="stage-full">Signing</span><span className="stage-short">Sign</span>
          </a>
          <a {...siteLink((page==='verification'&&pageHref) || verification?.home || signing?.verification || '#verification'+variant)}
            aria-current={page === 'verification' ? 'page' : undefined}>
            <span className="stage-full">Verification</span><span className="stage-short">Verify</span>
          </a>
          <a className="nav-params" {...siteLink(topic ? '#parameters/'+topic : '#parameters')} aria-label="Parameters"
            aria-current={page === 'parameters' ? 'page' : undefined} title="Explore BIP parameters">
            <span className="nav-full">Parameters</span><span className="nav-short">Params</span>
          </a>
        </nav>
        <div className="header-tools">
          <ThemeToggle />
          <a href={`https://github.com/SHRINCS/shrincs-bip/blob/main/SHRINCS.md#${section}`}
            target="_blank" rel="noreferrer" aria-label="SHRINCS specification, opens in a new tab">
            <span>Spec</span> <Icon name="external" size={15} /></a>
        </div>
      </div>
    </header>
  )
}

function Controls({ state, dispatch }: { state: State, dispatch: Dispatch<Action> }) {
  const { playing, step } = state
  const label = playing ? 'Pause' : step === HEIGHT ? 'Replay' : 'Play'
  return (
    <div className="controls" role="group" aria-label="Reconstruction playback">
      <button aria-label="Reset" title="Reset" className="reset" onClick={() => dispatch({ type: 'reset' })}>
        <Icon name="replay" />
      </button>
      <button aria-label="Previous step" title="Previous step" aria-disabled={step === 0}
        onClick={() => { if (step > 0) dispatch({ type: 'back' }) }}>
        <Icon name="back" size={21} />
      </button>
      <button aria-label={label} title={label} className="play" onClick={() => dispatch({ type: 'toggle' })}>
        <Icon name={playing ? 'pause' : 'play'} size={22} />
      </button>
      <button aria-label="Next step" title="Next step" aria-disabled={step === HEIGHT}
        onClick={() => { if (step < HEIGHT) dispatch({ type: 'next' }) }}>
        <Icon name="next" size={21} />
      </button>
    </div>
  )
}

function Caption({ proof, step, hashes, example }: { proof: Proof, step: number, hashes: boolean, example: Example }) {
  const linked = example.bytes === 16
  const letter = example.inputs?.[proof.leaf.index]
  const withLetters = letter?.length === 1
  if (step === 0) return <>
    <h2>Start with {withLetters ? 'letter ' + letter : 'leaf ' + proof.leaf.index}</h2>
    {linked
      ? <p>The <a className="lesson-link" href={'#wots-c/' + proof.leaf.index}>32 chains</a> give us <code>{proof.leaf.digest.slice(0, 8)}…</code>. Each striped hash comes from the signature.</p>
      : <p>The striped hashes form the <em>authentication path</em>, one sibling per level.</p>}
  </>

  const { left, right } = proof.steps[step - 1]
  const onLeft = right.index === proof.siblings[step - 1].index
  const input = (node: HashNode) => (
    <span className="operand">
      <span className="sr-only">the hash for {describe(node).toLowerCase()}</span>
      <span aria-hidden="true">{hashes ? <code>{prefix(node.digest)}…</code> :
        withLetters && node.level === 0 ? example.inputs?.[node.index] : <SymbolName node={node} />}</span>
    </span>
  )

  if (step === 1 && withLetters && !hashes) return <>
    <h2>Combine the two letter hashes</h2>
    <p>Place the hash of {input(left)} on the left and the hash of {input(right)} on the right. Hash that pair once.</p>
  </>
  if (step === 1) return <>
    <h2>Combine leaves {left.index} and {right.index}</h2>
    <p>Leaf {proof.leaf.index} is on the {onLeft ? 'left' : 'right'}. Join {input(left)} and {input(right)} from left to right, then hash the pair once.</p>
  </>
  if (step === 2) return <>
    <h2>Move up one level</h2>
    <p>The current hash goes on the {onLeft ? 'left' : 'right'}. Join {input(left)} and {input(right)} in order, then hash the pair once.</p>
  </>
  return <>
    <h2>{proof.matches ? 'The rebuilt root matches' : 'The rebuilt root differs'}</h2>
    {linked && proof.matches
      ? <p>Hash {input(left)} and {input(right)}, then compare all 16 bytes. <a className="lesson-link" href={'#fxmss/' + proof.leaf.index}>Try FXMSS →</a></p>
      : <p>Hash {input(left)} and {input(right)} as one ordered pair. {proof.matches
      ? 'Three sibling hashes cover the other seven leaves.'
      : 'This path does not prove inclusion.'}</p>}
  </>
}

function SymbolName({ node }: { node: HashNode }) {
  return node.level === HEIGHT ? <>Root</> : <><i>{node.level ? 'H' : 'L'}</i><sub>{spanOf(node)}</sub></>
}

function MathDetails({ proof, step, example }: { proof: Proof, step: number, example: Example }) {
  const { root, bytes } = example
  const linked = bytes === 16
  return (
    <details className="math">
      <summary>How the math works <Icon name="plus" size={18} /></summary>
      <div className="explanation">
        <div>
          <h3>From leaf to root</h3>
          {linked ? <>
          <p>Each leaf is a 16-byte WOTS+C public key. Its three sibling hashes form the <em>authentication path</em>.</p>
          <p>For each parent, <i>H</i> hashes the padded public seed, the parent’s address and two 16-byte children
            in left-to-right order. It keeps the first 16 bytes of SHA-256. The address identifies the operation and the node.</p>
          <p>This small FXMSS tree uses a 16-byte zero seed padded with 48 zero bytes. Each 22-byte tree address
            encodes the height (253–255), the index at that height and type 18, followed by 12 zero bytes.</p>
          <p><a className="lesson-link" href={'#merkle-simple/' + proof.leaf.index}>Try a plain SHA-256 tree →</a></p>
          </> : <>
          <p>A hash is a fixed-size fingerprint of data. Here each leaf is the SHA-256 hash of a UTF-8 string
            such as <code>{example.inputs?.[proof.leaf.index]}</code>. Leaves are numbered 0–7 from left to right.
            <i>L</i> denotes a leaf hash. The subscript on <i>H</i> shows which leaves it covers.</p>
          <p>At each step, ∥ joins two 32-byte hashes, left before right. SHA-256 hashes those 64 bytes once.
            Changing the order changes the input.</p>
          </>}
          <p>The sibling hashes cover {describe(proof.siblings[0]).toLowerCase()}, leaves {spanOf(proof.siblings[1])} and
            leaves {spanOf(proof.siblings[2])}. With those three hashes, leaf {proof.leaf.index}’s hash and its position,
            we can rebuild the root without the other seven inputs.</p>
          <p>Turn on <strong>Show hashes</strong> for the first four hex digits. Select any node to inspect its full hash.
            For a leaf, select it again.</p>
        </div>
        <div>
          <h3>Proof for leaf {proof.leaf.index}</h3>
          <ol className="equations">
            {proof.steps.map(({ left, right, parent }) =>
              <li key={parent.level} aria-current={step === parent.level ? 'step' : undefined}>
                <SymbolName node={parent} /> = {linked ? 'H(seed, A, ' : 'SHA-256('}<SymbolName node={left} /> ∥ <SymbolName node={right} />)
              </li>)}
          </ol>
          <p>Compare all {bytes} bytes with a trusted root. In this example the complete tree supplies the reference.</p>
          <div className="digest">Expected root<code>{root.digest}</code></div>
          {step === HEIGHT && <div className="digest">Reconstructed root<code>{proof.steps[HEIGHT - 1].parent.digest}</code></div>}
        </div>
      </div>
    </details>
  )
}

export function Lesson({ example, startLeaf, keys }: { example: Example, startLeaf: number, keys?: Chains[] }) {
  const [state, dispatch] = useReducer(navigate, { ...initialState, leaf: startLeaf })
  const linked = example.bytes === 16
  const [hashes, setHashes] = useState(false)
  const { step, leaf, playing } = state
  const proof = example.proofs[leaf]
  const pause = () => dispatch({ type: 'pause' })

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => dispatch({ type: 'tick' }), step === 0 ? 1400 : 3600)
    return () => window.clearTimeout(timer)
  }, [step, playing])

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (document.querySelector('dialog[open]') || e.target instanceof HTMLSelectElement) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        dispatch({ type: e.key === 'ArrowLeft' ? 'back' : 'next' })
      } else if (e.key === ' ' && e.target === document.body) {
        e.preventDefault()
        if (!e.repeat) dispatch({ type: 'toggle' })
      }
    }
    function hide() { if (document.hidden) dispatch({ type: 'pause' }) }
    document.addEventListener('keydown', shortcut)
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('keydown', shortcut)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])

  const transport = (
        <div className="transport">
          <div className="progress" role="group" aria-label="Jump to a step">
            <span>Step {step} <span>of {HEIGHT}</span></span>
            <div className="dots">
              {[0, 1, 2, 3].map(n => (
                <button key={n} aria-label={n ? `Go to step ${n}` : 'Go to start'} aria-current={n === step ? 'step' : undefined}
                  className={n <= step ? 'visited' : ''} onClick={() => dispatch({ type: 'jump', step: n })} />
              ))}
            </div>
          </div>
          <Controls state={state} dispatch={dispatch} />
        </div>
  )
  return <>
    <Header pause={pause} page="merkle" leaf={leaf} />
    <main>
      <div className="intro">
        <h1>Merkle trees</h1>
        {linked
          ? <p>Each leaf holds a one-time public key. Select one to see how three sibling hashes stand in for the other seven leaves.</p>
          : <p>A Merkle tree combines pairs of hashes into a single root. Select a leaf to see how three sibling hashes help prove it belongs to the tree.</p>}
      </div>
      <section className="figure" aria-label="Interactive Merkle tree">
        <div className="key-row">
          <ul className="legend">
            <li><span className="sample solid" />Selected leaf</li>
            <li><span className="sample striped" />Sibling hash</li>
            <li><span className={`sample line ${step === HEIGHT ? 'complete' : ''}`} />Path to root</li>
          </ul>
          <button className="switch" role="switch" aria-checked={hashes} onClick={() => setHashes(!hashes)}>
            Show hashes <span className="track" />
          </button>
        </div>
        <TreeFigure tree={example.tree} inputs={example.inputs} proof={proof} step={step} hashes={hashes} playing={playing}
          onSelect={index => dispatch({ type: 'select', leaf: index })} onPause={pause} />
      </section>
      <section className="playback tree-steps" aria-label="Rebuild the root">
        <div className="caption" aria-live="polite" aria-atomic="true">
          <span className="sr-only">Leaf {leaf}. Step {step} of {HEIGHT}. </span>
          <Caption proof={proof} step={step} hashes={hashes} example={example} />
        </div>
        <MerkleEquation example={example} leaf={leaf} chains={keys?.[leaf]} step={step} pause={pause} />
        {transport}
      </section>
      <MathDetails proof={proof} step={step} example={example} />
      <footer>
        {linked
          ? <p><strong>Eight-leaf example.</strong> This checks inclusion in a small tree built from public examples. It does not verify a full SHRINCS signature.</p>
          : <p><strong>Educational SHA-256 example.</strong> This demo checks leaf inclusion only.
            The <a href={'#merkle/' + leaf}>SHRINCS example</a> uses 16-byte nodes, a public seed and address-dependent hashing for domain separation.</p>}
      </footer>
    </main>
  </>
}
