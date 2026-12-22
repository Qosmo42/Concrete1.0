import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ScoreDocument } from '@voxsplit/score-core'
import { Studio, type StudioProps } from './index.js'
import { serializeScoreSvg } from './io.js'

/** Imperative adapter for browser hosts. Mount into an empty, dedicated element. */
export function mountStudio(target: HTMLElement, props: StudioProps) {
  if (!target.isConnected || target.childNodes.length) throw Error('Expected an empty, connected container')
  ScoreDocument.fromXML(props.initialXml)
  const root = createRoot(target)
  let active = true
  const destroy = () => {
    if (!active) return
    active = false
    root.unmount()
  }
  try {
    flushSync(() => root.render(createElement(Studio, props)))
    if (!target.querySelector('.score-canvas > svg')) throw Error('Missing score canvas')
  } catch (error) {
    destroy()
    throw error
  }
  return {
    destroy,
    async snapshot() {
      await document.fonts.ready
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      const svg = target.querySelector<SVGSVGElement>('.score-canvas > svg')
      if (!active || !svg) throw Error('Studio is no longer mounted')
      return serializeScoreSvg(svg)
    },
  }
}

/** Uses Studio's preview renderer and the same export pipeline as PNG/PDF. */
export async function renderScoreSvg(
  initialXml: string,
  options: Pick<StudioProps, 'initialPartId' | 'initialNotation' | 'productId' | 'onUsage'> = {},
) {
  const target = document.createElement('div')
  target.inert = true
  target.style.cssText = 'position:fixed;left:-10000px;top:0;width:1140px;height:900px;pointer-events:none'
  document.body.appendChild(target)
  let editor
  try {
    editor = mountStudio(target, { ...options, initialXml, readOnly: true, onClose: () => {} })
    return await editor.snapshot()
  } finally {
    editor?.destroy()
    target.remove()
  }
}
