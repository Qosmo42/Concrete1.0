import { useLayoutEffect, useRef } from 'react'
import type { FontStyle } from '@voxsplit/score-core'

export default function LyricText({
  x,
  y,
  width,
  size,
  font,
  text,
  minX,
  extra = false,
  chord = false,
}: {
  x: number
  y: number
  width: number
  size: number
  font?: FontStyle
  text: string
  minX?: number
  extra?: boolean
  chord?: boolean
}) {
  const ref = useRef<SVGTextElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let active = true
    const fit = () => {
      if (!active || !el.isConnected) return
      el.removeAttribute('textLength')
      const inset = Math.max(0, (minX ?? -Infinity) - (x - width / 2))
      const available = Math.max(1, width - 4 - inset)
      el.setAttribute(
        'x',
        String(x + Math.max(0, Math.min(available, el.getComputedTextLength()) / 2 + (minX ?? -Infinity) - x)),
      )
      if (el.getComputedTextLength() > available) el.setAttribute('textLength', String(available))
    }
    fit()
    if (document.fonts.status === 'loading') void document.fonts.ready.then(fit)
    return () => {
      active = false
    }
  }, [x, minX, text, size, width, font?.family, font?.weight, font?.italic])
  return (
    <text
      ref={ref}
      className={`note-lyric${extra ? ' note-lyric-extra' : ''}${chord ? ' chord-lyric' : ''}`}
      x={x}
      y={y}
      textAnchor="middle"
      lengthAdjust="spacingAndGlyphs"
      style={{
        fontSize: size,
        fontFamily: font?.family,
        fontWeight: font?.weight,
        fontStyle: font?.italic ? 'italic' : undefined,
        fill: font?.color,
      }}
    >
      {text}
    </text>
  )
}
