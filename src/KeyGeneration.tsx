import { Calculation as Detail } from './Calculation.tsx'
import { DetailName } from './BipNames.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChainMap, ProofBoard, useChainView } from './ChainLesson.tsx'
import { ChainHash } from './ChainInspector.tsx'
import { BipCode } from './BipCode.tsx'
import { chainSteps, keySteps } from './bipSteps.ts'
import { KeyEquation, PairEquation } from './Equation.tsx'
import { Playback, useProofPlayer } from './ProofPlayer.tsx'
import { Icon } from './Icons.tsx'
import { buildFrame, generationPlan, publicKeyFields, type BuildStage } from './generationPlan.ts'
import { chainOperation } from './wots.ts'
import type { ChainData } from './wotsTw.ts'
import type { FxTree } from './fxmss.ts'
import { LEAVES } from './merkle.ts'
import { keyTimeline, TIP } from './proofSteps.ts'
import './keyGeneration.css'

type Panel = { kind: 'input' | 'key' | 'chains', index: number }
const positions = Array.from({ length: TIP + 1 }, (_, i) => i)

function Inputs({ tree, field, initialSlot }: { tree: FxTree, field: number, initialSlot: number }) {
  const [slot, setSlot] = useState(initialSlot)
  const [chain, setChain] = useState(0)
  const { chains } = tree.proofs[slot]
  return <>
    <div className="kg-selectors">
      <label>Leaf <select value={slot} onChange={e => setSlot(Number(e.target.value))}>
        {tree.proofs.map(p => <option key={p.slot}>{p.slot}</option>)}
      </select></label>
      <label>Chain <select value={chain} onChange={e => setChain(Number(e.target.value))}>
        {chains.rows.map(r => <option key={r.index}>{r.index}</option>)}
      </select></label>
      <span>Position 0</span>
    </div>
    <ChainHash operation={chainOperation(chains, chain, 0)} cell={{chain, position:0}}
      initialTopic={field} generating />
    <div className="hash-source"><BipCode steps={chainSteps(false,chain,0)}/></div>
  </>
}

export function PublicKey({ tree, field, inStatelessTree = false, statelessLink }: {
  tree: FxTree, field: number, inStatelessTree?: boolean, statelessLink?: ReactNode
}) {
  const [current, setCurrent] = useState(field)
  const fields = publicKeyFields(tree)
  const selected = fields[current]
  return <>
    <div className="kg-bytes" role="group" aria-label="Public key fields in byte order">
      {fields.map((item, i) => <button key={item.name} aria-pressed={i === current} onClick={() => setCurrent(i)}>
        <DetailName label={item.label} symbol={item.name}/><small>Bytes {16*i}–{16*i+15}</small>
      </button>)}
    </div>
    <div className="kg-full-key" aria-label="Full public key in hexadecimal">
      {fields.map((item, i) => <code key={item.name} className={current === i ? 'chosen' : ''}>{item.value}</code>)}
    </div>
    <div aria-live="polite">
      <code>{selected.name}</code> · 16 bytes
      <p>{selected.text}</p>
      {current === 1 && statelessLink}
      {current === 1 && !inStatelessTree && <a className="lesson-link" href="#key-generation/stateless">Build this root →</a>}
      {current === 2 && inStatelessTree && <a className="lesson-link" href="#key-generation/fxmss">Build this root →</a>}
    </div>
    <details className="calculation-details">
      <summary><Icon name="down" size={15} />Where do the seeds come from?</summary>
      <p>SHRINCS splits a 48-byte random seed into three equal parts. This lesson uses fixed public examples.</p>
      <dl className="kg-parts">
        <dt>sk_seed</dt><dd>Derives the private chain starts for both trees.</dd>
        <dt>sk_prf</dt><dd>Helps randomize signatures. Neither root needs it.</dd>
        <dt>pk_seed</dt><dd>Goes into the hash functions and the public key.</dd>
      </dl>
      <p>The signer also chooses the FXMSS shape and depth. Here the two bytes are <code>{tree.shape === 'balanced' ? '01 03' : '00 07'}</code> for the {tree.shape} tree.</p>
    </details>
    <div className="hash-source"><BipCode steps={keySteps('public',selected.name)}/></div>
  </>
}

// The expanded row uses the very same positions and calculations as the
// individual WOTS lessons. Its player leaves the tree paused in place.
function AllChains({ chains, start, close, pick }: {
  chains: ChainData, start: number, close: () => void, pick: (i: number) => void
}) {
  const first = Math.floor(chains.leaf/LEAVES)*LEAVES
  const { graph, map, playback, keyStatus } = useChainView(chains, chains, 0, start)
  const exit = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    exit.current?.focus({preventScroll:true})
    exit.current?.scrollIntoView({block:'nearest'})
  }, [])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
          document.querySelector('dialog[open],.block-menu') || e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLInputElement) return
      if (e.key === 'Escape' && !e.repeat) {
        e.preventDefault()
        close()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        playback.jump(playback.frame + (e.key === 'ArrowRight' ? 1 : -1))
      } else if (e.key === ' ' && e.target === document.body && !e.repeat) {
        e.preventDefault()
        playback.play()
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [playback, close])
  return <div ref={graph} className="kg-zoom trace-graph">
    <div className="kg-return">
      <button ref={exit} onClick={close} aria-label="Back to tree"><Icon name="left" size={16}/>Back to tree</button>
      <Icon name="right" size={14}/>
      <label>Key <select aria-label="Inspect key" value={chains.leaf} onChange={e => pick(Number(e.target.value))}>
        {Array.from({length:LEAVES}, (_,i) => <option key={i}>{first+i}</option>)}
      </select></label>
      <span>{chains.scheme} · {chains.rows.length} chains</span>
    </div>
    <div className="proof-board" style={{'--pace':1/playback.speed} as CSSProperties}>
      <p className="sr-only" id="chain-help">Move with the arrow keys. Press Enter to move to the equation.</p>
      <ProofBoard generating status={keyStatus}><ChainMap {...map} /></ProofBoard>
    </div>
    <Playback compact {...playback} />
  </div>
}

function generationText(frame: number, { steps, parents }: ReturnType<typeof generationPlan>) {
  if (!frame) return 'The seeds stay fixed. Each of the 256 chains gets its own address.'
  if (frame === steps.first) return 'The PRF derives 32 starts for each of the eight keys.'
  if (frame < steps.tips) return 'Each hash uses a new step address. Pick a leaf to see all 32 chains.'
  if (frame === steps.tips) return 'Every chain has reached position 15. Keep the 32 tips in order.'
  if (frame === steps.leaf) return 'Each key hashes its 32 tips into one 16-byte leaf.'
  if (frame === steps.end) return 'The root fills the last 16 bytes of the public key.'
  const pairs = parents.filter(p => p.frame === frame).length
  return pairs === 1 ? 'Hash the next pair, left child first, to make one parent.'
    : `Hash ${pairs} pairs, left child first, to make ${pairs} parents.`
}

export type BuildView = {
  frame: number, plan: ReturnType<typeof generationPlan>, reveal: (frame:number) => void,
  pause: () => void, zoom: (slot: number) => void
}

function BuildStep({ tree, slot, view, open }: {
  tree: FxTree, slot: number, view: BuildView, open: (p: Panel) => void
}) {
  const { frame, plan: {steps, parents}, pause } = view
  const { chains } = tree.proofs[slot]
  const arrow = <span className="kg-arrow" aria-hidden="true">→</span>
  if (frame <= steps.first) {
    const input = (name: string, index: number) =>
      <button onClick={() => open({kind:'input', index})} aria-controls="calculation-panel">{name} <Icon name="down" size={12}/></button>
    return <div className="kg-expression">
      <div className="kg-factors">{input('Public seed',0)}{input('Address',1)}{input('Secret seed',2)}</div>
      {arrow}{input('PRF',3)}{arrow}<strong>32 starts per key</strong>
    </div>
  }
  if (frame < steps.tips) {
    const round = frame-steps.first
    return <button className="kg-expression kg-rounds" onClick={() => view.zoom(slot)}
      aria-label={`Inspect all 32 chains for key ${slot} at step ${round}`}>
      Key {slot}
      <span className="kg-strip" aria-hidden="true">
        {positions.map(n => <i key={n} className={n === round ? 'head' : n < round ? 'passed' : ''}/>)}
      </span>
      <strong>Step {round} / {TIP}</strong><Icon name="plus" size={14}/>
    </button>
  }
  if (frame <= steps.leaf) return <KeyEquation chains={chains} pause={pause} generating
    trigger={<span className="kg-expression">32 tips {arrow} Hash {arrow} <strong>Leaf {slot}</strong></span>}/>
  const level = parents.filter(parent => parent.frame === frame)
  const {node,left,right} = level.find(parent => tree.proofs[slot].path.includes(parent.node)) ?? level[0]
  return <PairEquation pause={pause} depth={node.depth} index={node.index} result={node.digest}
    left={left.digest} right={right.digest}
    triggerLabel={node.depth === 0 ? 'Inspect the final pair of hashes' : `Inspect the pair for parent ${node.index} at height ${255-node.depth}`}
    trigger={<span className="kg-expression">
      {level.length * 2} nodes {arrow} {level.length === 1 ? 'Hash pair' : 'Hash pairs'} {arrow}
      <strong>{node.depth === 0 ? '1 root' : level.length === 1 ? '1 parent' : level.length + ' parents'}</strong>
    </span>}/>
}

// The same diagram and node coordinates serve both directions. In the
// build animation every key advances all 32 of its chains in parallel.
export function KeyGeneration({ tree, slot, treeView, inspect, close, startAt }: {
  startAt?: BuildStage, inspect: (slot:number) => void
  tree: FxTree, slot: number, treeView: (view: BuildView) => ReactNode, close: () => void
}) {
  const plan = generationPlan(tree)
  const { steps } = plan
  const player = useProofPlayer(steps, buildFrame(steps, startAt))
  const { advancing, playing, setPlaying, togglePlay, setFrame, speed, setSpeed, graph } = player
  const [panel, setPanel] = useState<Panel | null>(null)
  const resumeAt = useRef<number | null>(null)
  const previousEnd = useRef(steps.end)
  const frame = player.frame === previousEnd.current ? steps.end : Math.min(player.frame, steps.end)
  const pause = () => setPlaying(false)
  const jump = (n: number, instant = false) => {
    pause()
    setFrame(Math.min(steps.end, Math.max(0,n)), instant)
  }
  useLayoutEffect(() => {
    if (previousEnd.current !== steps.end) {
      jump(frame, true)
      previousEnd.current = steps.end
    }
  }, [steps.end,frame])
  useLayoutEffect(() => {
    if (!panel && resumeAt.current !== null) {
      document.getElementById('fx-key-' + resumeAt.current)?.focus({preventScroll:true})
      resumeAt.current = null
    }
  }, [panel])
  useEffect(() => {
    if (panel) return
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
          document.querySelector('dialog[open],.block-menu') || e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLInputElement) return
      if (e.key === 'Escape' && !e.repeat) {
        e.preventDefault()
        close()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        jump(frame + (e.key === 'ArrowRight' ? 1 : -1))
      } else if (e.key === ' ' && e.target === document.body && !e.repeat) {
        e.preventDefault()
        togglePlay()
      }
    }
    document.addEventListener('keydown',shortcut)
    return () => document.removeEventListener('keydown',shortcut)
  }, [panel, frame, playing, close])
  function open(next: Panel) {
    pause()
    setPanel(next)
  }
  if (panel?.kind === 'chains') {
    const chains = <AllChains key={panel.index} chains={tree.proofs[panel.index].chains}
      close={() => {
        resumeAt.current = panel.index
        inspect(panel.index)
        setPanel(null)
      }}
      pick={index => open({kind:'chains',index})}
      start={frame >= steps.leaf ? keyTimeline.end : frame === steps.tips ? keyTimeline.tips : Math.max(0,frame-1)} />
    return <section aria-label="Build a WOTS+C key">{chains}</section>
  }

  const view: BuildView = {frame, plan, pause, reveal:jump, zoom:index => open({kind:'chains', index})}
  const description = generationText(frame, plan)
  return <div className="trace-graph path-only fx-construction" ref={graph}>
    <div className={'trace-picture proof-board' + (advancing ? ' in-motion' : '')} style={{'--pace':1/speed} as CSSProperties}>
      <div className="matrix-key">
        <span>8 keys × 32 chains</span>
        <button className="proof-progress calculation-trigger" aria-controls="calculation-panel"
          onClick={() => open({kind:'key', index:2})}>48 B public key <Icon name="plus" size={13}/></button>
      </div>
      {treeView(view)}
      <div className="path-step kg-step">
        <div className="path-working">
          <BuildStep tree={tree} slot={slot} view={view} open={open}/>
        </div>
        <span aria-live={playing ? 'off' : 'polite'}>{description}</span>
      </div>
    </div>
    <Playback compact steps={steps} frame={frame} playing={playing} jump={jump} play={togglePlay}
      stepText={frame > steps.first && frame < steps.tips ? `Step ${frame - steps.first} of ${TIP}. ${description}` : description} reset={() => jump(0)} speed={speed} setSpeed={setSpeed} />
    {panel && <Detail close={() => setPanel(null)}
      title={panel.kind === 'input' ? 'How a chain starts' : <DetailName label="Public key" symbol="shrincs_pubkey" meta="48 bytes"/>}>
      {panel.kind === 'input' ? <Inputs key={panel.index+'-'+slot} tree={tree} field={panel.index} initialSlot={slot} /> :
        <PublicKey key={panel.index} tree={tree} field={panel.index} />}
    </Detail>}
  </div>
}
