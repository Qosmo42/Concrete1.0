import { stateHref } from './signingState.ts'
import { useExample } from './ExampleContext.ts'
import { counterSteps } from './bipSteps.ts'
import { useLayoutEffect, useReducer, useRef, useState, type KeyboardEvent } from 'react'
import { Equation, Field, PairEquation } from './Equation.tsx'
import { HEIGHT, LEAVES } from './merkle.ts'
import { Icon } from './Icons.tsx'
import { Header } from './Lesson.tsx'
import { tipRail, joinTips } from './chainLayout.ts'
import { advanceFx, initialFxState, type FxNode, type FxState, type FxTree, type Shape } from './fxmss.ts'
import { pairAt } from './proofSteps.ts'
import { ChainPreview, previewHeight, previewWidth } from './ChainPreview.tsx'
import type { Chains } from './wots.ts'
import { FxTrace } from './FxTrace.tsx'
import { KeyGeneration, type BuildView } from './KeyGeneration.tsx'
import './fxmss.css'

export function ShapeIcon({ shape }: { shape: Shape }) {
  return <svg width="23" height="19" viewBox="0 0 24 20" aria-hidden="true">
    <path stroke="currentColor" fill="none" strokeWidth="1.35" strokeLinejoin="round"
      d={shape === 'balanced'
        ? 'M2 17L6 10L10 17M14 17L18 10L22 17M6 10L12 3L18 10'
        : 'M2 17L7 12L12 17M7 12L12 7L17 12M12 7L17 2L22 7'} />
    {(shape === 'balanced' ? [[2,17],[10,17],[14,17],[22,17],[6,10],[18,10],[12,3]]
      : [[2,17],[7,12],[12,17],[12,7],[17,12],[17,2],[22,7]]).map(([x,y]) =>
      <circle key={x + '-' + y} cx={x} cy={y} r="1.7" fill="currentColor" />)}
  </svg>
}

export type TraceView = {
  level: number, hashRun: number, comparing: boolean, wrongAt: number, hashes: string[], siblings: string[]
  readSibling?: (level:number)=>void, signing?: boolean, visit?: (level: number) => void, toggle: () => void, pause: () => void
}

export function FxDiagram({ tree, state, inspect, trace, proofOnly, build, previewChains }: {
  tree: FxTree, state: FxState, inspect: (slot: number) => void
  trace?: TraceView, proofOnly: boolean, build?: BuildView, previewChains?: Chains
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<FxNode | null>(null)
  const [size, setSize] = useState({ width: 960, height: 350 })
  useLayoutEffect(() => {
    const figure = frame.current!
    const measure = () => {
      const { clientWidth:width, clientHeight:height } = figure
      if (width && height) setSize({ width, height })
    }
    const resize = new ResizeObserver(measure)
    measure()
    resize.observe(figure)
    return () => resize.disconnect()
  }, [])
  const { width, height } = size
  const { selected, used } = state
  const { rows, root, shape } = tree
  const proof = tree.proofs[selected]
  const showChainPreview = !!previewChains
  const balanced = shape === 'balanced'
  const path = !trace || !!trace.visit
  const top = path ? 49 : 36
  const besideLeaf = !balanced || width >= 740
  // Allow room below a leaf for the status and, on narrow trees, the sibling label.
  const previewOffset = !balanced ? 44 : besideLeaf ? 56 : 66
  const bottom = showChainPreview ? previewOffset + 30 : path ? besideLeaf ? 58 : 68 : 54
  // Leave room for the sibling label and the key's status on the spine.
  const inset = path && !balanced ? Math.min(84, Math.max(56, width * .145)) : 29
  const available = width - 2 * Math.max(inset, width * .063)
  // Verification shows faint context for omitted subtrees, so reserve the
  // complete layout. Only the standalone proof filter crops the spine.
  const fitted = proofOnly && !balanced && !trace?.readSibling
  const levels = fitted ? proof.leaf.depth : rows.length - 1
  const slots = balanced ? LEAVES - 1 : levels + 1
  const maxHeight = fitted ? top + bottom + Math.max(path ? 86 : 62, levels * (path ? 69 : 38)) : undefined
  const span = balanced
    ? Math.min(available, (height - top - bottom) * 10.5)
    : Math.min(available, (height - top - bottom) * (path ? 2.46 : 3.1),
        fitted ? slots * (path ? 123 : 104) : Infinity)
  const gutter = (width - span) / 2
  const pitch = (height - top - bottom) / levels
  const r = balanced ? Math.min(path ? 23 : 17, span / 17) : Math.min(path ? 19 : 15, span / (slots * 2.5))
  const parentR = Math.min(13, r * .61)
  const x = ({ depth, index }: FxNode) => balanced
    ? width / 2 + span * ((index + .5) * 2 ** (rows.length - 1 - depth) - LEAVES / 2) / (LEAVES - 1)
    : gutter + (levels - depth + 2 * index) * span / slots
  const y = (node: FxNode) => top + pitch * node.depth
  function branch(node: FxNode, parent: FxNode) {
    const a = x(node), b = x(parent), dy = y(node) - y(parent)
    const offset = Math.min(Math.abs(a - b) * .16, dy * .24) * Math.sign(b - a)
    return `M${a} ${y(node)} C${a+offset} ${y(node)-dy*.62} ${b-offset} ${y(parent)+dy*.62} ${b} ${y(parent)}`
  }
  const atRoot = trace && trace.level === proof.leaf.depth
  const finished = trace?.comparing
  const mismatch = finished && trace.hashes.at(-1) !== root.digest
  const isWrongSibling = (n: FxNode) => trace && trace.wrongAt > 0 && proof.siblings[trace.wrongAt - 1] === n
  const rootX = x(root)
  const leafX = x(proof.leaf)
  const recovered = trace && trace.level >= 0
  const connection = trace && !path ? joinTips(tipRail(width), leafX, y(proof.leaf), height) : undefined
  const visible = (n: FxNode) => !proofOnly || proof.path.includes(n) || proof.siblings.includes(n)
  // Keep the preview attached to the selected leaf. On a sloping tree,
  // drop below only the branches that would be covered by the button.
  const underStem = (leaf: FxNode) => showChainPreview && !balanced &&
    leaf.depth > proof.leaf.depth && x(leaf) + r + 50 >= leafX
  const previewLeft = Math.max(5, Math.min(leafX - previewWidth/2, width - previewWidth - 5))
  let previewTop = y(proof.leaf) + previewOffset
  if (showChainPreview && !balanced) {
    for (const {leaf,slot} of tree.proofs) {
      if (!visible(leaf) || leaf.depth <= proof.leaf.depth) continue
      const hasLabel = !build && slot <= used
      const beside = leaf.index === 1 && !underStem(leaf)
      if (x(leaf) + r + (hasLabel && beside ? 48 : 0) + 10 > previewLeft)
        previewTop = Math.max(previewTop, y(leaf) + r + (hasLabel && !beside ? 34 : 12))
    }
  }
  const marginBottom = showChainPreview ? Math.max(0, previewTop + previewHeight + 14 - height) : undefined
  const ready = (node: FxNode) => !build || build.frame >= build.plan.readyAt(node)
  const building = (node: FxNode) => build && build.frame === build.plan.readyAt(node)
  const omitted=trace?.readSibling && proofOnly ? rows.slice(1).flat().filter(n=>!visible(n)) : []
  const parents = rows.flat().filter(n => n.slot === undefined && visible(n))

  // An inspected pair may be outside the proof. Keep its two real inputs
  // visible even after the pointer leaves the parent to read the equation.
  const [inspected,setInspected] = useState<FxNode | null>(null)
  useLayoutEffect(()=>{
    if (inspected && !visible(inspected)) setInspected(null)
  },[proofOnly,inspected])
  const focusPair = inspected ?? (trace && !trace.comparing && trace.level>0 ? proof.path[trace.level] : null)
  function emphasis(node:FxNode, edge=false) {
    const parent = rows[node.depth-1]?.[node.index >> 1]
    if (focusPair && (parent===focusPair || !edge && node===focusPair)) return 'pair'
    if (parent===preview || (!edge && node===preview) || isWrongSibling(node)) return
    if (inspected) return 'quiet'
    if (build) {
      if (building(parent) || !edge && (building(node) || node.slot!==undefined && build.frame<build.plan.steps.leaf)) return
      return 'quiet'
    }
    if (!proof.path.includes(node) && !proof.siblings.includes(node)) return 'quiet'
    if (focusPair && node!==proof.leaf || !focusPair && proof.siblings.indexOf(node)>0) return 'linked'
  }

  function move(e: KeyboardEvent, slot: number) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const right = balanced ? 1 : -1
    const next = {
      ArrowRight: slot + right, ArrowLeft: slot - right, ArrowUp: slot - 1, ArrowDown: slot + 1,
      Home: 0, End: LEAVES - 1,
    }[e.key]
    if (next === undefined) return
    e.preventDefault()
    const target = Math.min(LEAVES - 1, Math.max(0, next))
    if (target === slot) return
    if (build) build.pause()
    inspect(target)
    document.getElementById('fx-key-' + target)?.focus()
  }

  return <div className={'fx-plot' + (!balanced ? ' tall-tree' : '')} ref={frame} style={{maxHeight, marginBottom}} role="group" data-examining={!!inspected}
    aria-label={trace?.readSibling?'Reconstruct the FXMSS root':build ? 'Build the tree. Select a leaf to explore its chains' : 'Choose a key to inspect its proof'}
    aria-describedby="fx-tree-guide">
    <span id="fx-tree-guide" className="sr-only">{trace?.readSibling?
      'Open the selected leaf to see its chains. Select a striped sibling to read it from the signature. Select a parent to see its two inputs.' :
      'Use arrow keys on a leaf to move between keys. Enter opens its chains. Tab to a parent to inspect the two child hashes. Exploring the tree never spends a key.'}</span>
    <svg width="100%" height="100%" aria-hidden="true">
      <defs>
        <pattern id="fx-stripes" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="5" height="5" fill="var(--paper)" />
          <path d="M2.5 0v5" stroke="var(--hatch)" strokeWidth="1.45" />
        </pattern>
      </defs>
      {omitted.length>0 && <g className="vr-omitted">
        {omitted.map(node=><path key={node.digest} d={branch(node,rows[node.depth-1][node.index>>1])}/>)}
        {omitted.map(node=><circle key={node.digest} cx={x(node)} cy={y(node)} r={node.slot===undefined?parentR*.75:r*.78}/>)}
      </g>}
      <g className="fx-edges">
        {rows.slice(1).flat().filter(visible).map(node => {
          const parent = rows[node.depth - 1][node.index >> 1]
          const onPath = trace && proof.path.includes(node)
          const sibling = trace && proof.siblings.includes(node)
          const level = proof.leaf.depth - node.depth + 1
          const drawn = trace ? (onPath || sibling) && level <= trace.level : ready(parent)
          const arriving = trace ? level === trace.level && !trace.comparing : building(parent)
          const changed = trace && (onPath ? level > trace.wrongAt : isWrongSibling(node))
          const d = branch(node, parent)
          return <g key={node.digest} data-fx={emphasis(node,true)}>
            {(!drawn || arriving) && <path d={d} className={onPath ? 'fx-route' : sibling ? 'fx-supply' : ''} />}
            {drawn && <path d={d} pathLength="1"
              className={'fx-drawn' + (changed ? ' fx-error' : '') + (arriving ? ' fx-arriving' : '')} />}
            {preview === parent && !isWrongSibling(parent) &&
              <path d={d} pathLength="1" className={'fx-pair-preview' + (changed ? ' fx-error' : '')} />}
          </g>
        })}
        {showChainPreview && <path className="fx-chain-stem" d={`M${leafX} ${y(proof.leaf)}V${previewTop}`}/>}
        {connection && trace && <path
          className={'fx-join' + (recovered ? trace.wrongAt === 0 ? ' fx-error' : ' recovered' : '')}
          d={connection} />}
        {connection && trace && trace.level === 0 && <path key={trace.hashRun} className="fx-key-sweep" pathLength="1"
          d={connection} />}
      </g>
      {trace && !path && <text x={leafX + (leafX < width/2 ? 8 : -8)} y={height - 19}
        textAnchor={leafX < width/2 ? 'start' : 'end'}
        className={'trace-label' + (recovered && trace.wrongAt === 0 ? ' altered' : '')}>
        {trace.level >= -1 ? 'Leaf ' + selected : 'WOTS+C · 32 chains'}
        {recovered && <tspan key={trace.hashRun} className={trace.level === 0 ? 'leaf-result' : undefined}>
          {' · ' + trace.hashes[0].slice(0, 8) + '…'}
        </tspan>}
      </text>}
      {parents.filter(n => n.depth > 0).map(n => {
        const level = proof.path.indexOf(n)
        const style = !trace ? ready(n) ? 'fx-on-branch' : 'fx-plain' : level >= 0
          ? level > trace.level ? 'fx-waiting' : level >= trace.wrongAt ? 'fx-error' : 'fx-on-branch'
          : isWrongSibling(n) ? 'fx-error' : proof.siblings.includes(n) ? 'fx-sibling' : 'fx-plain'
        const current = trace ? level > 0 && trace.level === level : building(n)
        return <g key={n.digest} data-fx={emphasis(n)} transform={`translate(${x(n)} ${y(n)})`}>
          <circle r={parentR} className={style} />
          {!current && path && level > 0 && trace && parentR >= 9 && style !== 'fx-error' &&
            <text className="fx-hash-label" y="5">H</text>}
          {current && <g className={'level-focus' + (style === 'fx-error' ? ' damaged' : '')}>
            <circle r={parentR + 3.4} />
            {parentR > 7 && <text y="5">H</text>}
          </g>}
        </g>
      })}
      <g className={'fx-root' + (mismatch ? ' failed' : finished || building(root) ? ' verified' : '') + (!ready(root) ? ' pending' : '')}
        transform={`translate(${rootX} ${top}) scale(${path ? 1 : .79})`}>
        <text className="fx-root-hash" y={-32}>
          {trace && path && (trace.signing?'Stateful · ':'Expected · ')}{ready(root) ? (atRoot && !path ? trace.hashes.at(-1)! : root.digest).slice(0, 8) + '…' : '16 bytes'}
        </text>
        <circle r={25} />
        <circle r={21.5} />
        <text y={5.5}>Root</text>
        {finished && <path className="root-result" d={mismatch ? 'M32 -5l10 10m0 -10L32 5' : 'm31 0 4 4 8-9'} />}
      </g>
    </svg>
    {tree.proofs.map(({ slot, leaf }) => {
      if (!visible(leaf)) return null
      const spent = !build && slot < used
      const siblingNumber=proof.siblings.indexOf(leaf)+1
      const sibling = !!trace && siblingNumber>0
      const active = slot === selected
      const next = !build && slot === used && (used > 0 || (!active && balanced))
      const status = spent ? 'Spent' : next ? 'Next' : ''
      const targetWidth = Math.min(span / slots, Math.max(r * 2 + 10, 44))
      const action = trace?.readSibling && sibling ? 'Inspect supplied' : active ? path ? 'Open chains for' : 'Hide chains for' : 'Select'
      const caption = path && !build && (status || (active && !showChainPreview ? 'Leaf' : ''))
      const captionGap = underStem(leaf) ? 3 : sibling && !besideLeaf ? 25 : 9
      const position = !balanced && leaf.index === 1 && !underStem(leaf)
        ? {left:`calc(50% + ${r + 9 + (sibling ? 26 : 0)}px)`, top:'50%', transform:'translateY(-50%)'}
        : {top: `calc(50% + ${r + captionGap}px)`}
      return <button key={slot} data-fx={emphasis(leaf)} id={'fx-key-' + slot} aria-pressed={build ? undefined : active}
        aria-label={build ? `Open all 32 chains for key ${slot}` : `${action} leaf ${slot}${sibling ? ', sibling hash' : ''}${status ? ', ' + status.toLowerCase() : ''}`}
        title={trace?.readSibling && sibling ? `Read sibling ${siblingNumber} from the signature` : build || active ? (path ? 'Show' : 'Hide') + ' the 32 WOTS+C chains' : `Inspect key ${slot}${status ? ' · ' + status : ''}`}
        tabIndex={active || trace?.readSibling ? 0 : -1} onKeyDown={e => {if(!trace?.readSibling) move(e,slot)}}
        className={'fx-key' + (spent ? ' spent' : next ? ' next-key' : '') + (sibling ? ' sibling-key' : '') +
          (trace && active && !recovered ? ' pending-key' : '') + (build && ready(leaf) ? ' made' : '') +
          (trace && active && trace.level > 0 ? ' traced-key' : '') +
          (isWrongSibling(leaf) || (recovered && active && trace.wrongAt === 0) ? ' damaged' : '')}
        style={{left: x(leaf), top: y(leaf), width: targetWidth, height: Math.max(44, 2*r+8)}}
        onClick={() => build ? build.zoom(slot) : trace && active ? trace.toggle() : trace?.readSibling && sibling ? trace.readSibling(siblingNumber) : inspect(slot)}>
        <span className="fx-disc" style={{width: r*2, height: r*2, fontSize: Math.max(14, r * .93)}}>
          {slot}
          {build && !ready(leaf) && <svg className="fx-round" width={2*r+6} height={2*r+6} aria-hidden="true">
            <circle cx={r+3} cy={r+3} r={r+1} pathLength="16" strokeDasharray={build.frame + ' 16'}/>
          </svg>}
        </span>
        {caption && <span aria-hidden="true" className="key-caption" style={position}>{caption}</span>}
      </button>
    })}
    {previewChains && <ChainPreview chains={previewChains} className="fx-chain-preview" style={{left:previewLeft,top:previewTop}}
      signing={trace?.signing} inline={!!trace && !trace.signing && !trace.readSibling}
      buildRound={build && build.frame-build.plan.steps.first}
      open={()=>build ? build.zoom(selected) : trace?.toggle()} />}
    {trace?.visit && proof.siblings.map((node,i) => {
      const leaf = node.slot !== undefined
      // Put the first sibling's label next to its disc when there is room.
      // At either outside edge, point the label back into the drawing.
      const side = node.index % 2 ? 1 : -1
      const direction = leaf && balanced && (node.index === 0 || node.index === LEAVES-1) ? -side : side
      const position = leaf && !besideLeaf
        ? {left:x(node), top:y(node)+r+15}
        : {left:x(node) + direction * (leaf ? r+18 : parentR+17), top:y(node)}
      return <button key={i} aria-controls="calculation-panel" className={'path-sibling' + (i+1 === trace.wrongAt ? ' different' : '')}
        style={position} onClick={() => trace.visit?.(i+1)}
        title={`Use sibling ${i+1} on the ${node.index % 2 ? 'right' : 'left'}`}
        aria-label={`Use sibling ${i+1}${node.index % 2 ? ' on the right' : ' on the left'}`}
        aria-current={i+1 === trace.level && !trace.comparing ? 'step' : undefined}>
        S{i+1}
      </button>
    })}
    {parents.map(node => {
      const level = proof.path.indexOf(node)
      const children = rows[node.depth+1]
      // On a changed proof the hash must use the exact altered inputs.
      // Unrelated pairs still represent the original tree.
      const pair = trace && level > 0
        ? pairAt(proof.chains, trace.hashes, trace.siblings, level)
        : {left:children[2*node.index].digest, right:children[2*node.index+1].digest, result:node.digest}
      const diameter = node.depth ? Math.max(24, 2*parentR+6) : path ? 52 : 40
      return <div key={node.digest} className={'path-parent' + (node.depth ? '' : ' path-root')}
        style={{left:x(node), top:y(node), width:diameter, height:diameter}}
        onPointerEnter={e => { if (e.pointerType === 'mouse') setPreview(node) }}
        onPointerLeave={() => setPreview(null)}
        onFocus={e => { if (e.target.matches(':focus-visible')) setPreview(node) }}
        onBlur={() => setPreview(null)}>
        {trace?.visit && !trace.signing && level>0 ?
          <button className="calculation-trigger" aria-controls="calculation-panel"
            aria-current={level===trace.level && !trace.comparing ? 'step' : undefined}
            aria-label={node.depth ? `Inspect parent ${level}, hash with sibling ${level}` : 'Inspect the root hash'}
            onClick={()=>trace.visit?.(level)}><span>{node.depth?'H':'Root'}</span></button>
          : trace?.readSibling && level<0 ?
          <button className="calculation-trigger" aria-controls="calculation-panel" aria-label={'Read sibling '+(proof.siblings.indexOf(node)+1)+' from signature'}
            onClick={()=>trace.readSibling?.(proof.siblings.indexOf(node)+1)}><span>S</span></button>
          : trace && isWrongSibling(node) ?
          <Equation title={`Sibling ${trace.wrongAt} changed`} cycle={node.digest} pause={trace.pause}
            trigger="S" triggerLabel={`Inspect changed sibling ${trace.wrongAt}`}
            summary={<>
              <Field label="Original hash" value={node.digest}/>
              <Field label="Supplied hash" value={trace.siblings[trace.wrongAt - 1]}/>
              <p>The signature supplies this hash directly. Changing one bit changes the parent you calculate from it.</p>
            </>} formula={<>First byte ⊕ 00000001</>} />
          : <PairEquation {...pair} index={node.index} depth={node.depth}
            onExpandedChange={open=>setInspected(previous=>open ? node : previous===node ? null : previous)}
            path={trace && level>0 ? {level,leaf:proof.slot} : undefined} pause={() => build ? build.reveal(build.plan.readyAt(node)) : level>0 && trace?.visit ? trace.visit(level) : trace?.pause()}
            expected={!node.depth && pair.result !== node.digest ? node.digest : undefined}
            trigger={node.depth ? 'H' : 'Root'}
            triggerLabel={trace && level > 0 ? node.depth ? `Inspect parent ${level}, hash with sibling ${level}` : 'Inspect the root hash' : undefined} />}
      </div>
    })}
  </div>
}

function KeyPosition({ tree, used, pause }: { tree: FxTree, used: number, pause: () => void }) {
  // This calculation follows the signing counter, even when the reader
  // has selected another leaf for inspection.
  const exhausted = used === LEAVES
  const proof = tree.proofs[Math.min(used, LEAVES - 1)]
  const { slot, leaf: { depth, index } } = proof
  const balanced = tree.shape === 'balanced'
  const height = 255 - depth
  const lastPair = slot === LEAVES - 1
  const expression = balanced ? `(${slot}, 255 − ${HEIGHT})`
    : lastPair ? `(0, 255 − ${LEAVES - 1})` : `(1, 255 − 1 − ${slot})`
  return <Equation title="How FXMSS chooses a key" symbol="state_ctr" steps={counterSteps(used,balanced)} pause={pause}
    trigger={<>{used} / {LEAVES} spent</>} triggerLabel={`${used} of ${LEAVES} keys spent. How the counter works`}
    summary={<>
      <div className="fx-counter-map" aria-hidden="true">{Array.from({length:LEAVES}, (_,n) =>
        <span key={n} className={n < used ? 'spent' : n === used ? 'next' : ''}>{n}</span>)}</div>
      <p>{exhausted ? 'All eight keys are spent. The next message needs the stateless path.'
        : <>The counter points to <strong>key {used}</strong>. Before signing, the signer saves {used + 1} so this key can’t be chosen again.</>}</p>
      <p>Exploring the tree keeps the counter unchanged. A spent leaf can still help verify a proof.</p>
      {exhausted && <a className="lesson-link" href={balanced ? '#paths/spent' : '#paths/spent/unbalanced'}>See the stateless path →</a>}
    </>}
    cycle={tree.shape + used}
    formula={exhausted ? <>select({used}) → None</> : <>select({slot}) = {expression} = ({index}, {height})</>}>
    {!exhausted && <p>Leaf {slot} is at index {index}, height {height}. Its number gives its turn in the signing order.</p>}
    <p>{balanced
      ? 'In this balanced tree the index equals the counter, and every leaf has height 255 − 3 = 252.'
      : 'For turns 0–6, the index is 1 and the height is 255 − 1 − state_ctr. Turn 7 uses the left leaf at index 0 and height 248.'}</p>
    {!exhausted && <p>For key {slot}, depth = 255 − {height} = {depth}. The FXMSS signature takes 2 + 32 × 16 + {depth} × 16 = {proof.bytes} bytes.</p>}
    <p>At turn 8, the function returns None. A missing state counter gives the same result. Resetting this simulation starts a fresh example.</p>
  </Equation>
}

export function FxmssLesson({ examples, startLeaf, startBuilding }: {
  examples: Record<Shape, FxTree>, startLeaf: number, startBuilding: boolean
}) {
  const {shape,setShape,setSlot}=useExample()
  const [building, build] = useState(startBuilding)
  const [proofOnly, setProofOnly] = useState(false)
  const [expanded, expand] = useState(false)
  const prior=history.state?.fxDemoUsed
  const startUsed=Number.isInteger(prior)&&prior>=0&&prior<=LEAVES?prior:0
  const [state, dispatch] = useReducer(advanceFx, { ...initialFxState, selected:startLeaf,
    used:startUsed, inspecting:startUsed>0&&startLeaf!==startUsed-1 })
  const { used, selected, inspecting } = state
  useLayoutEffect(()=>{setSlot(selected)},[selected,setSlot])
  const tree = examples[shape]
  const proof = tree.proofs[selected]
  const full = used === LEAVES
  const focusAfter = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!focusAfter.current) return
    document.querySelector<HTMLElement>(focusAfter.current)?.focus({preventScroll:true})
    focusAfter.current = null
  }, [shape, building, selected, used])

  function inspect(slot: number) {
    if (slot === selected) return
    if (document.activeElement?.matches('.fx-key:focus-visible')) focusAfter.current = '#fx-key-' + slot
    dispatch({type:'inspect', slot})
  }
  function chooseShape(next: Shape) {
    if (next === shape) return
    focusAfter.current = '.fx-shapes [aria-pressed=true]'
    // Compare independent examples at the same point in the signing order.
    dispatch({type:'inspect', slot:selected})
    setShape(next)
  }
  function spend() {
    if (full) return
    // Record the successor first. Undoing a proof step never undoes a spend.
    dispatch({type:'use'})
    setProofOnly(false)
    focusAfter.current = '.fx-spend'
  }
  function reset() {
    dispatch({type:'reset'})
    setProofOnly(false)
    focusAfter.current = '.fx-spend'
  }
  function toggleBuild() {
    focusAfter.current = '.fx-build'
    build(!building)
  }
  const intro = (pause: () => void) => <div className="intro">
    <div className="fx-heading">
      <h1>FXMSS</h1>
      {!expanded && !building && <div className="fx-use" role="group" aria-label="Simulate one-time key use">
        {used > 0 && !full && <button type="button" data-clear-trace className="fx-restart" aria-label="Reset example"
          title="Reset example" onClick={reset}><Icon name="replay" size={15}/></button>}
        <KeyPosition tree={tree} used={used} pause={pause}/>
        <button data-clear-trace={full||undefined} className="fx-spend" type="button" onClick={full ? reset : spend}
          title={full ? 'Start the simulation over' : `Simulate signing once with key ${used}`}>
          {full ? <><Icon name="replay" size={15}/>Reset example</> : <>Use key {used}<span aria-hidden="true">→</span></>}
        </button>
      </div>}
    </div>
    <p aria-live="polite" aria-atomic="true">{building
      ? <>Build eight <strong>WOTS+C keys</strong>, then hash pairs of nodes up to the root.</>
      : expanded ? <>Hash the <strong>32 tips</strong> to get leaf {selected}. Follow its path to the root.</>
      : full ? <><strong>All eight keys are spent.</strong> The next message needs the stateless path.</>
      : used && !inspecting ? <><strong>Key {used - 1} is spent.</strong> Key {used} is next. The root stays the same.</>
      : used ? <>Leaf {selected} is <strong>{selected < used ? 'spent' : selected === used ? 'next' : 'unused'}</strong>. Key {used} is available to sign.</>
      : inspecting ? <>Hash 32 WOTS+C tips to get <strong>leaf {selected}</strong>. Its proof uses {proof.siblings.length} sibling {proof.siblings.length === 1 ? 'hash' : 'hashes'}.</>
      : <>Eight <strong>one-time WOTS+C keys</strong> share one root. Pick a leaf to trace its proof.</>}</p>
  </div>

  function treeView(view: TraceView | BuildView) {
    const trace = 'level' in view ? view : undefined
    const generation = 'plan' in view ? view : undefined
    return <div className="trace-tree">
      <div className="fx-tools">
        <div className="fx-shapes" role="group" aria-label="Tree shape">
          {(['balanced','unbalanced'] as const).map(option =>
            <button key={option} aria-pressed={option === shape} onClick={() => chooseShape(option)}
              title={option === 'balanced' ? 'Three siblings for every leaf' : 'One to seven siblings, depending on the leaf'}>
              <ShapeIcon shape={option} />{option === 'balanced' ? 'Balanced' : 'Unbalanced'}
            </button>)}
        </div>
        {!expanded && <button className="fx-build" onClick={() => { view.pause(); toggleBuild() }}>
          {building ? <><Icon name="left" size={15}/>Back to proof</> : <>Build tree<Icon name="right" size={14}/></>}
        </button>}
        {!expanded && !building && <a href={stateHref(used)} className="fx-manage"
          title={full?'See stateless signing after exhaustion':'Start the simulation at counter '+used} onClick={()=>{
            view.pause()
            history.replaceState({...history.state,fxDemoUsed:used},'')
          }}>Manage state <Icon name="inspect" size={14}/></a>}
        {!building && <label className={'proof-only ' + shape}>
          <input type="checkbox" checked={proofOnly} onChange={e => setProofOnly(e.target.checked)} />
          <span aria-hidden="true" />
          Proof only
        </label>}
      </div>
      <FxDiagram tree={tree} inspect={inspect} state={state} trace={trace} build={generation}
        proofOnly={!building && proofOnly} previewChains={expanded ? undefined : proof.chains} />
    </div>
  }

  return <>
    <Header page="fxmss" leaf={selected}/>
    <main data-diagram className="fxmss tracing">
      <FxTrace key={shape + selected + ':' + used} proof={proof} expanded={expanded} expand={expand}
        intro={intro} treeView={treeView} followSpend={used > 0 && !inspecting}
        building={building} />
      {building && <KeyGeneration tree={tree} slot={selected} treeView={treeView} inspect={inspect} close={toggleBuild} />}
    </main>
  </>
}
