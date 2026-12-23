import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CodeScope } from './CodeScope.tsx'
import { Icon } from './Icons.tsx'
import './calculation.css'

type OpenCalculation = { close: () => void }
type Place = {
  slot: HTMLElement | null
  choices: Map<string, unknown>
  diagramChoices: Map<string, unknown>
  dismiss: () => void
  select: (item: OpenCalculation) => () => void
}
const PlaceContext = createContext<Place | null>(null)
const Covered = createContext(false)

// A diagram can supply a standing equation. A more specific inspection
// temporarily takes its place until the reader picks another node.
export function useDiagramEquation() {
  const place = useContext(PlaceContext)
  return (focus = false) => {
    place?.dismiss()
    if (!focus) return
    requestAnimationFrame(() => {
      const section = place?.slot?.querySelector<HTMLElement>('.diagram-equation')
      if (!section) return
      section.querySelector('h2')?.focus({preventScroll:true})
      revealCalculation(section)
    })
  }
}
export const CalculationTools = createContext<{ toolbar: HTMLElement | null, columns: HTMLElement | null, choices: Place['choices'] } | null>(null)

// Different nodes may be rendered by different components. Keep the selected
// term and optional source in view until the calculation is collapsed.
export function useCalculationChoice<T>(key: string, initial: T) {
  const choices = useContext(CalculationTools)?.choices
  const [value, set] = useState<T>(() => choices?.has(key) ? choices.get(key) as T : initial)
  function choose(next: T) {
    choices?.set(key, next)
    set(next)
  }
  return [value, choose] as const
}

// Reveal just the first lines. Scrolling the entire breakdown into view would
// push the diagram off screen as soon as an address or source view is open.
function revealCalculation(element: HTMLElement) {
  const { top, height } = element.getBoundingClientRect()
  const viewport = window.innerHeight
  const formula = element.querySelector('.hf-result')
  const lines = formula ? formula.getBoundingClientRect().bottom - top : 245
  const minimum = element.classList.contains('diagram-equation') ? 0 : 220
  const end = top + Math.min(height, Math.max(minimum, lines + 12), viewport * .46) + 14
  const distance = top < 0 ? top - 14 : Math.max(0, end - viewport)
  if (Math.abs(distance) > 2) window.scrollBy({
    top: distance, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}

// A tree, its embedded chains and its proof may all offer calculations.
// They share one place on the page, while each owns its own selection.
export function CalculationProvider({ children, lesson }: { children: ReactNode, lesson: string }) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const active = useRef<OpenCalculation | null>(null)
  const [covered,setCovered] = useState(false)
  const place = useMemo<Place>(() => ({
    slot,
    choices: new Map(),
    // A leaf and its parent can be different React subtrees. Keep the
    // learner’s input and source choices until they leave this lesson.
    diagramChoices: new Map(),
    dismiss() { active.current?.close() },
    select(item) {
      active.current?.close()
      active.current = item
      setCovered(true)
      return () => {
        if (active.current !== item) return
        active.current = null
        setCovered(false)
        // A replacement registers in this same commit.
        queueMicrotask(() => { if (!active.current) this.choices.clear() })
      }
    },
  }), [slot,lesson])
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (!active.current || e.key !== 'Escape' || e.defaultPrevented || e.repeat ||
          document.querySelector('dialog[open], .block-menu') || slot?.contains(e.target as Node)) return
      e.preventDefault()
      active.current.close()
    }
    // The panel can stay mounted between two clicks. Bring its heading back
    // into view if the reader scrolled up to choose another diagram node.
    function onPick(e: MouseEvent) {
      const hit = e.target instanceof Element && e.target.closest('[aria-controls="calculation-panel"], .chain-map')
      if (!hit || !slot || slot.contains(hit)) return
      requestAnimationFrame(() => {
        if (slot.firstElementChild instanceof HTMLElement) revealCalculation(slot.firstElementChild)
      })
    }
    document.addEventListener('click', onPick, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('click', onPick, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [slot])
  return <PlaceContext.Provider value={place}>
    <Covered.Provider value={covered}>{children}</Covered.Provider>
    <div id="calculation-panel" className="calculation-slot" ref={setSlot} />
  </PlaceContext.Provider>
}

// The small path doubles as a height picker when the tree is above the fold.
export function HashSteps({ height, levels, choose }: {
  height: number, levels: readonly number[], choose: (n: number) => void,
}) {
  const label = levels[0] === 0 ? 'Hash ' : 'Height '
  return <div data-diagram role="group" className="calc-steps" aria-label="Hash height" onKeyDown={e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
    const index = levels.indexOf(height)
    const next = e.key === 'ArrowLeft' ? index-1 : e.key === 'ArrowRight' ? index+1
      : e.key === 'Home' ? 0 : e.key === 'End' ? levels.length-1 : undefined
    if (next === undefined) return
    e.preventDefault()
    if (next < 0 || next >= levels.length) return
    choose(levels[next])
    e.currentTarget.querySelectorAll('button')[next]?.focus({ preventScroll: true })
  }}>
    {levels.map(n => <button key={n} type="button" aria-label={n ? label + n : 'Leaf hash'}
      tabIndex={height === n ? 0 : -1} aria-pressed={height === n} onClick={() => choose(n)}>
      <span>{n || 'F'}</span>
    </button>)}
  </div>
}

type Props = {
  title: ReactNode, close?: () => void, children: ReactNode, className?: string,
  steps?: ReactNode, quiet?:boolean, pause?:()=>void, onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void,
}
export function Calculation({ title, close, children, className = 'kg-detail', steps, onKeyDown, quiet, pause }: Props) {
  const place = useContext(PlaceContext)
  const id = useId()
  const persistent = !close
  const covered = useContext(Covered)
  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLElement | SVGSVGElement | null>(null)
  const lastControl = useRef<HTMLElement | null>(null)
  const latest = useRef(close)
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  const [columns, setColumns] = useState<HTMLDivElement | null>(null)
  const tools = useMemo(() => place && ({toolbar,columns,choices:persistent ? place.diagramChoices : place.choices}),
    [toolbar,columns,place,persistent])
  useLayoutEffect(() => { latest.current = close })
  useLayoutEffect(() => {
    const section = panel.current
    if (persistent || !section || !place?.slot) return
    const unregister = place.select({ close: () => latest.current?.() })
    // Opening a compact preview replaces its button with this panel. Return
    // to the selected node on the graph when the preview is no longer there.
    const fromPreview = document.activeElement === document.body
    const trigger = !fromPreview ? document.activeElement
      : document.querySelector<HTMLElement>('main [aria-controls="calculation-panel"][aria-current="step"]')
    if ((trigger instanceof HTMLElement || trigger instanceof SVGSVGElement) && trigger !== document.body && !section.contains(trigger)) {
      opener.current = trigger
      if (fromPreview || trigger.matches(':focus-visible'))
        section.querySelector('h2')?.focus({ preventScroll: true })
    }
    const frame = requestAnimationFrame(() => revealCalculation(section))
    return () => { cancelAnimationFrame(frame); unregister() }
  }, [place,persistent])
  useLayoutEffect(() => {
    const target = document.activeElement
    // Keep keyboard navigation in the panel when the step replaces a control.
    if (target === document.body && lastControl.current && !lastControl.current.isConnected) {
      panel.current?.querySelector('h2')?.focus({ preventScroll: true })
    }
    if (target instanceof HTMLElement && !panel.current?.contains(target) && target.getAttribute('aria-controls') === 'calculation-panel') {
      opener.current = target
    }
  })
  function collapse() {
    close?.()
    if (opener.current?.isConnected) {
      opener.current.focus({ preventScroll: true })
      if (opener.current.matches(':focus-visible')) opener.current.scrollIntoView({ block:'nearest' })
    }
  }
  function handleKey(e: KeyboardEvent<HTMLElement>) {
    onKeyDown?.(e)
    if (e.key === 'Escape' && !e.defaultPrevented && !e.repeat) {
      e.preventDefault()
      collapse()
    }
    // Local arrows and shortcuts must never advance the main diagram.
    e.stopPropagation()
  }
  if (!place?.slot || (persistent && covered)) return null
  return createPortal(
    <section ref={panel} className={'calculation ' + className + (persistent ? ' diagram-equation' : '')} aria-labelledby={id}
      onFocusCapture={e => { lastControl.current = e.target }}
      onClick={e => { pause?.(); e.stopPropagation() }} onKeyDown={handleKey}>
      <div className="calc-heading">
        <h2 tabIndex={-1} id={id} aria-live={quiet ? 'off' : 'polite'}>{title}</h2>
        {steps}
        <div className="calc-actions">
          <div ref={setToolbar} className="calc-toolbar" />
          {close && <button type="button" className="calc-collapse" aria-label="Collapse calculation" onClick={collapse}>
            <span>Collapse</span><Icon name="down" size={15}/>
          </button>}
        </div>
      </div>
      <div className="calc-columns" ref={setColumns}>
        <CalculationTools.Provider value={tools}>
          <CodeScope><div className="calculation-body">{children}</div></CodeScope>
        </CalculationTools.Provider>
      </div>
    </section>, place.slot)
}
