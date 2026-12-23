import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HEIGHT, LEAVES, type HashNode, type Position, type Proof, type Tree } from './merkle.ts'
import { describe, neighbor, prefix, spanOf } from './notation.ts'

interface FigureProps {
  tree: Tree
  inputs?: readonly string[]
  proof: Proof
  step: number
  hashes: boolean
  playing: boolean
  onSelect: (index: number) => void
  onPause: () => void
}

function id({ level, index }: Position) {
  return `node-${level}-${index}`
}

function geometry(width: number, height: number) {
  const narrow = width < 540
  const gutter = Math.max(0, (width - 940) / 2) + (narrow ? 0 : width * 0.025)
  const unit = (width - 2 * gutter) / LEAVES
  const radius = Math.min(26, unit * 0.38, height * 0.078)
  const yPad = radius + (narrow ? 14 : 20)
  const gap = (height - 2 * yPad) / HEIGHT
  function point({ level, index }: Position) {
    return {
      x: gutter + (index + 0.5) * 2 ** level * unit,
      y: height - yPad - level * gap,
      r: Math.min(27, radius + (narrow && level > 0 ? 6 : 0)),
    }
  }
  return { point, unit }
}

function NodeLabel({ node, r, hashes, input }: { node: HashNode, r: number, hashes: boolean, input?: string }) {
  if (hashes) {
    return <text className="hex" fontSize={Math.min(r * 0.69, 13)} y="0.34em">{prefix(node.digest)}</text>
  }
  if (node.level === HEIGHT) return <text className="root-label" fontSize={r * 0.71} y="0.32em">Root</text>
  const size = r * (node.level === 0 ? 0.98 : 0.82)
  return (
    <text className="notation" fontSize={size} y={size * 0.28}>
      <tspan fontStyle="italic">{node.level ? 'H' : input?.length === 1 ? input : 'L'}</tspan>
      <tspan dy={size * 0.19} dx="0.03em" className="index" fontSize={Math.max(10, size * 0.59)}>{spanOf(node)}</tspan>
    </text>
  )
}

type Inspection = { node: HashNode, mode: 'hover' | 'focus' | 'pinned' }

export function TreeFigure({ tree, inputs, proof, step, hashes, playing, onSelect, onPause }: FigureProps) {
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 960, height: 356 })
  const [inspection, setInspection] = useState<Inspection | null>(null)
  const [focused, setFocused] = useState<HashNode | null>(null)
  const hoverTimer = useRef<number | undefined>(undefined)
  const { point, unit } = geometry(size.width, size.height)
  const { leaf, siblings } = proof
  const linked = !inputs

  useLayoutEffect(() => {
    const el = frame.current!
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  function leave() {
    window.clearTimeout(hoverTimer.current)
    // Give the pointer time to cross the gap between a node and its tooltip.
    hoverTimer.current = window.setTimeout(() => {
      setInspection(current => current?.mode === 'hover' ? null : current)
    }, 200)
  }

  function dismiss() {
    window.clearTimeout(hoverTimer.current)
    setInspection(null)
  }

  useEffect(() => { if (playing) dismiss() }, [playing])

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!frame.current?.contains(e.target as Node)) dismiss()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      window.clearTimeout(hoverTimer.current)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  const inspected = inspection?.node
  const pinned = inspection?.mode === 'pinned'

  function activate(node: HashNode) {
    window.clearTimeout(hoverTimer.current)
    if (node.level === 0 && node.index !== leaf.index) {
      dismiss()
      onSelect(node.index)
    } else if (pinned && inspected === node) {
      dismiss()
    } else {
      onPause()
      setInspection({ node, mode: 'pinned' })
    }
  }

  const location = inspected && point(inspected)
  const nodes = tree.flat()

  return (
    <div className="diagram" ref={frame} onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setFocused(null)
        dismiss()
      }
    }}>
      <p className="sr-only" id="tree-help">
        Arrow keys move between nodes. Enter or Space selects a leaf or inspects a node.
        Escape closes the hash. Siblings for leaf {leaf.index}, bottom to top, are {siblings.map(describe).join(', ')}.
      </p>
      <div className="sr-only" role="status" aria-atomic="true">
        {pinned && inspected && `${describe(inspected)}. Hash ${inspected.digest}`}
      </div>
      <svg width="100%" height="100%" role="group" aria-label="Merkle tree with eight leaves"
        aria-describedby="tree-help" onPointerDown={e => { if (e.target === e.currentTarget) dismiss() }}>
        <defs>
          <pattern id="hatching" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <rect width="5" height="5" fill="var(--paper)" />
            <path d="M 2.5 0 V 5" stroke="var(--branch-faint)" strokeWidth="1.3" />
          </pattern>
        </defs>
        <g key={leaf.index} aria-hidden="true" className="branches">
          {nodes.filter(node => node.level < HEIGHT).map(node => {
            const child = point(node)
            const parent = point({ level: node.level + 1, index: node.index >> 1 })
            const route = (leaf.index >> node.level) === node.index
            const sibling = siblings[node.level] === node
            const line = `M${child.x} ${child.y} L${parent.x} ${parent.y}`
            return <g key={id(node)}>
              <path d={line} className={route ? 'route' : sibling ? 'supply' : 'unused'} />
              {(route || sibling) &&
                <path d={line} pathLength="1" className={`trace ${step > node.level ? 'drawn' : ''}`} />}
            </g>
          })}
        </g>
        {nodes.map(node => {
          const { x, y, r } = point(node)
          const isRoot = node.level === HEIGHT
          const selected = node === leaf
          const onPath = (leaf.index >> node.level) === node.index
          const computed = onPath && node.level > 0 && step >= node.level
          const sibling = node === siblings[node.level]
          const role = selected ? 'selected' : sibling ? 'sibling' : computed ? 'computed'
            : isRoot ? 'expected' : onPath ? 'ancestor' : 'other'
          const info = selected ? 'selected leaf' : sibling ? 'sibling hash' : computed ? 'reconstructed'
            : isRoot ? 'expected hash' : onPath ? 'on the path to the root' : 'not needed for this proof'
          return (
            <g id={id(node)} key={id(node)} role="button"
              aria-label={`${describe(node)}, ${!node.level && inputs ? inputs[node.index] + ', ' : ''}${info}. ${hashes ? `Hash prefix ${prefix(node.digest)}. ` : ''}${!node.level && !selected ? 'Select leaf' : 'Inspect hash'}`}
              aria-pressed={node.level === 0 ? selected : undefined}
              tabIndex={node === (focused ?? leaf) ? 0 : -1}
              className={`node ${role}`}
              transform={`translate(${x} ${y})`}
              onPointerEnter={e => {
                if (e.pointerType !== 'mouse' || pinned || playing) return
                window.clearTimeout(hoverTimer.current)
                hoverTimer.current = window.setTimeout(() => setInspection({ node, mode: 'hover' }), 350)
              }}
              onPointerLeave={leave}
              onFocus={e => {
                setFocused(node)
                if (e.currentTarget.matches(':focus-visible')) {
                  onPause()
                  window.clearTimeout(hoverTimer.current)
                  setInspection({ node, mode: 'focus' })
                }
              }}
              onClick={() => activate(node)}
              onKeyDown={e => {
                if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
                const target = neighbor(node, e.key)
                if (target) {
                  e.preventDefault()
                  e.stopPropagation()
                  window.clearTimeout(hoverTimer.current)
                  setInspection({ node: tree[target.level][target.index], mode: 'focus' })
                  document.getElementById(id(target))?.focus()
                } else if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  e.stopPropagation()
                  if (!e.repeat) activate(node)
                }
              }}>
              <rect className="hit" width={Math.min(unit * 2 ** node.level, Math.max(44, 2 * r + 8))}
                height={Math.max(44, 2 * r + 8)} y={-Math.max(22, r + 4)}
                x={-Math.min(unit * 2 ** node.level / 2, Math.max(22, r + 4))} />
              <circle className="focus-ring" r={r + 6} />
              {(isRoot || selected) && <circle className="outer-ring" r={r + (selected ? 4 : 3.5)} />}
              <circle className="disc" r={r} />
              <NodeLabel node={node} r={r} hashes={hashes} input={inputs?.[node.index]} />
            </g>
          )
        })}
      </svg>
      {inspected && location && (
        <div className="inspector" role="tooltip" tabIndex={-1}
          onPointerEnter={() => window.clearTimeout(hoverTimer.current)}
          onPointerLeave={leave}
          style={{
            left: `clamp(0px, ${location.x}px - var(--tip-width) / 2, 100% - var(--tip-width))`,
            ...(location.y > 135
              ? { bottom: size.height - location.y + location.r + 12 }
              : { top: location.y + location.r + 12 }),
          }}>
          <strong>{describe(inspected)}</strong>
          <span>{inspected.level === 0
            ? linked ? 'WOTS+C public key' : `SHA-256(“${inputs[inspected.index]}”)`
            : `${linked ? 'H' : 'SHA-256'}(${prefix(tree[inspected.level - 1][inspected.index * 2].digest)}… ∥ ${prefix(tree[inspected.level - 1][inspected.index * 2 + 1].digest)}…)`}</span>
          <code>{inspected.digest}</code>
        </div>
      )}
    </div>
  )
}
