import { useWalkthrough } from './WalkthroughControls.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ProofBoard, ChainMap, useChainView } from './ChainLesson.tsx'
import { changedProof, type FxProof, type ProofEdit } from './fxmss.ts'
import type { TraceView } from './FxmssLesson.tsx'
import { FxPathStep } from './FxPathStep.tsx'
import { Icon } from './Icons.tsx'
import { Playback } from './ProofPlayer.tsx'
import { ProofEquation } from './ProofEquation.tsx'
import { SignatureSize } from './SignatureSize.tsx'
import './trace.css'
import './fxPath.css'

const bits = (n: number) => n.toString(2).padStart(8, '0')
type Change = Awaited<ReturnType<typeof changedProof>>

export function FxTrace({ proof, treeView, intro, expanded, expand, building, followSpend }: {
  intro: (pause: () => void) => ReactNode, building: boolean, followSpend: boolean
  expanded: boolean, expand: (open: boolean) => void
  proof: FxProof,
  treeView: (trace: TraceView) => ReactNode,
}) {
  const {guided}=useWalkthrough()
  const [change, setChange] = useState<Change | null>(null)
  const [target, setChoice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const generation = useRef(0)
  const { graph, map, playback, pinned, pause, keyStatus, comparing,
    setProofChain, returnToProof, proofSteps } = useChainView(proof.chains, change?.chains, proof.siblings.length, expanded ? undefined : 'leaf')
  const { chains, index:chain, generating, follow:pick, advancing, hashRun, level } = map
  const { frame, steps, speed, jump } = playback
  const { end, leaf } = steps
  // Spending selects a fresh proof. Its ordinary playback is interruptible
  // and has no way to advance the state counter a second time.
  useLayoutEffect(() => {
    if (!followSpend) return
    if (!guided || window.matchMedia('(prefers-reduced-motion: reduce)').matches) jump(end, true)
    else {
      playback.setSpeed(2)
      playback.play()
    }
  }, [followSpend])
  const choice = target ?? (expanded ? 'chain' : String(Math.max(0, level - 1)))
  // Opening the chains is a detour. Keep the reader's place on this path.
  const savedPath = useRef(proofSteps.leaf)
  const hashes = generating ? proof.hashes : change?.hashes ?? proof.hashes
  const siblings = (!generating && change ? change.siblings : proof.siblings.map(n => n.digest))
  const wrongAt = generating || !change ? Infinity : change.edit.kind === 'chain' ? 0 : change.edit.index + 1
  const editedChain = !generating && change?.edit.kind === 'chain' ? change.edit.index : undefined
  const focusSibling = change?.edit.kind === 'sibling' ? change.edit.index + 1
    : !change && level > 0 && !comparing ? level : undefined
  const tree = { hashes, siblings, wrongAt, expected:proof.rebuilt }
  const focusToggle = useRef(false)
  useEffect(() => {
    if (!focusToggle.current) return
    focusToggle.current = false
    const button = graph.current?.querySelector<HTMLButtonElement>('.toggle-chains, .fx-chain-preview')
    button?.focus({preventScroll:true})
    // On a short screen keep the collapse control and the tree above the matrix in view.
    const picture = graph.current?.querySelector('.proof-board')
    if (expanded && picture) picture.scrollIntoView({block:picture.clientHeight > window.innerHeight ? 'start' : 'nearest'})
    else button?.scrollIntoView({block:'nearest'})
  }, [expanded, graph])
  function toggleChains() {
    focusToggle.current = true
    if (!expanded) savedPath.current = frame
    const back = !generating && frame >= proofSteps.leaf ? frame : savedPath.current
    returnToProof(expanded ? back : 0)
    expand(!expanded)
  }
  useEffect(() => {
    if (building) return
    function move(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey ||
          document.querySelector('dialog[open]') || e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (e.target instanceof Element && e.target.closest('.fx-key')) return
        e.preventDefault()
        jump(frame + (e.key === 'ArrowRight' ? 1 : -1))
      } else if (e.key === ' ' && e.target === document.body) {
        e.preventDefault()
        if (!e.repeat) playback.play()
      } else if (expanded && !generating && e.key === 'Escape' && !e.repeat) {
        e.preventDefault()
        toggleChains()
      }
    }
    document.addEventListener('keydown', move)
    return () => document.removeEventListener('keydown', move)
  }, [frame, expanded, generating, playback.playing, building])
  // Keep the proof player mounted and paused while the construction replays.
  if (building) return intro(pause)
  const collapse = <button className="toggle-chains" aria-expanded="true" aria-controls="fx-chains"
    aria-label={'Hide chains for leaf ' + proof.slot + ' (32 WOTS+C chains)'} onClick={toggleChains}>
    <Icon name="minus" size={16} /> Hide chains
  </button>
  function restore(n: number) {
    generation.current++
    setBusy(false)
    setError(false)
    setChange(null)
    setChoice(null)
    if (n !== end) savedPath.current = proofSteps.leaf
    jump(n)
  }
  async function flip() {
    const version = ++generation.current
    const edit: ProofEdit = choice === 'chain' ? { kind: 'chain', index: chain }
      : { kind: 'sibling', index: Number(choice) }
    setChoice(choice)
    setBusy(true)
    pause()
    try {
      const result = await changedProof(proof, edit)
      if (generation.current !== version) return
      setError(false)
      setChange(result)
      if (edit.kind === 'chain') setProofChain(edit.index)
      jump(end)
    } catch {
      if (generation.current === version) setError(true)
    } finally {
      if (generation.current === version) setBusy(false)
    }
  }
  const experiment = !generating && <div className="trace-experiment">
    {!change && <label>
      <select aria-label="Proof input to change" disabled={busy}
        value={choice === 'chain' ? 'chain-' + (editedChain ?? chain) : choice} onChange={e => {
          const selected = e.target.value
          if (selected.startsWith('chain-')) {
            const index = Number(selected.slice(6))
            if (expanded) pick(index)
            else setProofChain(index)
            setChoice('chain')
          } else setChoice(selected)
        }}>
        <optgroup label="Proof path">
          {siblings.map((_,i) => <option key={i} value={i}>Sibling {i+1}</option>)}
        </optgroup>
        <optgroup label="Chain inputs">
          {chains.rows.map(({ index }) => <option key={index} value={'chain-' + index}>Chain {index} input</option>)}
        </optgroup>
      </select>
    </label>}
    {change && <span className="byte-diff">
      <span>{change.edit.kind === 'chain' ? 'Chain ' + change.edit.index : 'Sibling ' + (change.edit.index+1)}</span>
      <code>{bits(change.originalByte)} → {bits(change.changedByte).slice(0,7)}<b>{bits(change.changedByte)[7]}</b></code>
    </span>}
    <button className="bit-toggle" disabled={busy} onClick={change ? () => restore(end) : flip}>
      {change ? 'Restore original' : 'Flip bit'}
    </button>
  </div>
  const pathStep = <div className={'path-working' + (expanded ? ' chain-insight' : '')}
    aria-live={playback.playing ? 'off' : 'polite'} aria-atomic="true">
    <FxPathStep chains={chains} tree={tree} level={level} comparing={comparing} pause={pause}/>
  </div>
  return <>
    {intro(pause)}
    <div ref={graph} className={'trace-graph ' + (expanded ? 'with-chains' : 'path-only')}>
      <div className={'trace-picture proof-board' + (advancing ? ' in-motion' : '')}
        style={{'--pace':1/speed} as CSSProperties}>
        <ProofBoard generating={generating} siblings={!expanded} action={expanded && <>{collapse}{experiment}</>}
          status={expanded && level <= 0 ? keyStatus ?? <ProofEquation chains={chains} index={chain}
            pinned={pinned} steps={steps} frame={frame} pause={pause} siblings={siblings} />
            : <SignatureSize chains={chains} index={editedChain ?? chain} siblings={siblings}
              sibling={focusSibling} pause={pause} />}>
          {treeView({ level, hashRun, comparing, wrongAt, hashes, siblings, pause,
            visit:expanded ? undefined : i => jump(leaf+i), toggle:toggleChains })}
          {expanded ? <div className="trace-matrix" id="fx-chains">
            <p id="chain-help" className="sr-only">Left and right move along a chain. Up and down change rows. Home selects the {generating ? 'PRF output' : 'signature'}. End goes to the tip. Press Enter to move to the equation.</p>
            <ChainMap {...map} embedded editedChain={editedChain} pathStep={level > 0 && pathStep} />
          </div> : <div className="path-step fx-path-summary">
            {pathStep}
            {(comparing || change) ? experiment : !guided &&
              <div className="trace-experiment">
                <button className="lesson-link" onClick={()=>jump(end)}>Check root →</button>
              </div>}
          </div>}
        </ProofBoard>
      </div>
      {error && <p role="alert">Couldn’t recalculate this example. Reset and try again.</p>}
      <Playback {...playback} reset={generating ? playback.reset : () => restore(steps.origin ?? 0)} />
    </div>
  </>
}
