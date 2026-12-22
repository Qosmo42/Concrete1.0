import { useLayoutEffect, useRef, useState } from 'react'
import { degreeToStep } from './KeyboardInput.js'

interface VirtualKeyboardProps {
  octave: number
  tonic: string

  onNote: (step: string, alter: number, octave: number, multi?: boolean) => void
  onOctaveChange: (octave: number) => void
  visible: boolean
  fullWidth?: boolean

  labelMode?: 'degree' | 'name'

  mode?: 'piano' | 'keyboard'

  onSettings?: () => void
}

const WHITE_KEYS: { step: string; alter: number; key: string }[] = [
  { step: 'C', alter: 0, key: 'a' }, { step: 'D', alter: 0, key: 's' },
  { step: 'E', alter: 0, key: 'd' }, { step: 'F', alter: 0, key: 'f' },
  { step: 'G', alter: 0, key: 'g' }, { step: 'A', alter: 0, key: 'h' },
  { step: 'B', alter: 0, key: 'j' },
]

const BLACK_KEYS: { step: string; alter: number; key: string; afterWhite: number }[] = [
  { step: 'C', alter: 1, key: 'w', afterWhite: 0 },
  { step: 'D', alter: 1, key: 'e', afterWhite: 1 },
  { step: 'F', alter: 1, key: 't', afterWhite: 3 },
  { step: 'G', alter: 1, key: 'y', afterWhite: 4 },
  { step: 'A', alter: 1, key: 'u', afterWhite: 5 },
]

const MIN_MIDI = 21
const MAX_MIDI = 108
const KEY_STEP = 54

const MIDDLE_LOW_MIDI = 60
const MIDDLE_HIGH_MIDI = 71
const STEP_SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const WHITE_DEGREE: Record<number, string> = { 0: '1', 2: '2', 4: '3', 5: '4', 7: '5', 9: '6', 11: '7' }
const BLACK_DEGREE: Record<number, string> = { 1: '♯1', 3: '♯2', 6: '♯4', 8: '♯5', 10: '♯6' }
const pitchClass = (midi: number) => ((midi % 12) + 12) % 12
const isBlackKey = (midi: number) => BLACK_DEGREE[pitchClass(midi)] !== undefined
const reverseGroup = (midi: number) => Math.max(0, Math.min(8, Math.floor((midi - 24) / 12) + 1))
const dotCount = (midi: number) => Math.abs(reverseGroup(midi) - 4)
const dotsBelow = (midi: number) => reverseGroup(midi) < 4

export default function VirtualKeyboard({ octave, tonic, onNote, onOctaveChange, visible, fullWidth = false, labelMode = 'degree', mode = 'piano', onSettings }: VirtualKeyboardProps) {
  const innerRef = useRef<HTMLDivElement | null>(null)

  const [flat, setFlat] = useState(false)
  const [multi, setMulti] = useState(false)
  useLayoutEffect(() => {
    if (!visible || !fullWidth) return
    let frame = 0
    let tries = 0
    const centerMiddle = () => {
      const el = innerRef.current
      if (!el?.clientWidth) return false
      const first = el.querySelector<HTMLElement>(`[data-midi="${MIDDLE_LOW_MIDI}"]`)
      const last = el.querySelector<HTMLElement>(`[data-midi="${MIDDLE_HIGH_MIDI}"]`)
      if (!first || !last) return false
      const center = (first.offsetLeft + last.offsetLeft + last.offsetWidth) / 2
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
      el.scrollLeft = Math.max(0, Math.min(maxScroll, center - el.clientWidth / 2))
      return true
    }

    const retry = () => {
      if (centerMiddle()) return
      if (++tries <= 10) frame = requestAnimationFrame(retry)
    }
    retry()
    if (!tries) frame = requestAnimationFrame(centerMiddle)
    return () => cancelAnimationFrame(frame)
  }, [visible, fullWidth])
  if (!visible) return null
  const emit = (step: string, alter: number, keyOctave?: number) => onNote(step, alter, keyOctave ?? octave)

  if (mode === 'keyboard') {
    const flatDegree: Record<number, string> = { 1: '♭2', 3: '♭3', 6: '♭5', 8: '♭6', 10: '♭7' }


    const sharpSlots: ({ step: string; alter: number; key: string } | null)[] = [
      BLACK_KEYS[0], BLACK_KEYS[1], null, BLACK_KEYS[2], BLACK_KEYS[3], BLACK_KEYS[4],
    ]
    return (
      <div className="virtual-keyboard ck" aria-label="电脑键盘输入">
        <div className="ck-panel">
          <div className="ck-rows">
            <div className="ck-row ck-sharps">
              {sharpSlots.map((slot, index) => {
                if (!slot) return <span key={`gap-${index}`} className="ck-key ck-spacer" aria-hidden="true" />
                const semi = (STEP_SEMI[slot.step] + slot.alter) % 12


                const mark = flat ? '♭' : '#'
                const degree = flat ? flatDegree[semi] : BLACK_DEGREE[semi]
                return (
                  <button key={slot.key} className="ck-key" title={`${mark}${degree.replace(/[♯♭]/, '')}（${slot.key.toUpperCase()}）`}
                    onClick={() => {
                      const index = Number(degree.slice(-1))
                      const tone = degreeToStep(index, tonic)
                      const crossedC = 'CDEFGAB'.indexOf(tonic[0]) + index - 1 >= 7
                      onNote(tone.step, tone.alter + (flat ? -1 : 1), octave + (crossedC ? 1 : 0), multi)
                    }}>
                    <span className="ck-num">{flat ? degree : `${mark}${degree.replace('♯', '')}`}</span>
                    <span className="ck-letter">{slot.key.toUpperCase()}</span>
                  </button>
                )
              })}
            </div>
            <div className="ck-row ck-naturals">
              {WHITE_KEYS.map(note => (
                <button key={note.key} className="ck-key" title={`${WHITE_DEGREE[STEP_SEMI[note.step]]}（${note.key.toUpperCase()}）`}
                  onClick={() => {
                    const degree = Number(WHITE_DEGREE[STEP_SEMI[note.step]])
                    const tone = degreeToStep(degree, tonic)
                    const crossedC = 'CDEFGAB'.indexOf(tonic[0]) + degree - 1 >= 7
                    onNote(tone.step, tone.alter, octave + (crossedC ? 1 : 0), multi)
                  }}>
                  <span className="ck-num">{WHITE_DEGREE[STEP_SEMI[note.step]]}</span>
                  <span className="ck-letter">{note.key.toUpperCase()}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="ck-func">
            <button className="ck-key ck-fkey" title={`低八度（当前第 ${octave} 八度）`}
              onClick={() => onOctaveChange(Math.max(0, octave - 1))}>
              <span className="ck-label">-8va</span><span className="ck-char">[</span>
            </button>
            <button className="ck-key ck-fkey" title={`高八度（当前第 ${octave} 八度）`}
              onClick={() => onOctaveChange(Math.min(8, octave + 1))}>
              <span className="ck-label">+8va</span><span className="ck-char">]</span>
            </button>
            <button className={`ck-key ck-fkey ${flat ? 'on' : ''}`}
              title={flat ? '黑键发降号（点一下切回升号）' : '黑键发升号（点一下切到降号）'}
              onClick={() => setFlat(value => !value)}>
              <span className="ck-label">#/b</span><span className="ck-char">\</span>
            </button>
            <button className={`ck-key ck-fkey ck-white ${multi ? 'on' : ''}`}
              title="多音：连续弹的音叠在同一拍（再点关闭）"
              onClick={() => setMulti(value => !value)}>
              <span className="ck-label">多音</span><span className="ck-char">Shift</span>
            </button>
          </div>
         <div className="ck-gear-slot">
            <button className="ck-gear" onClick={onSettings} title="键盘设置">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.14.6.63 1.05 1.24 1.1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" fill="none" stroke="currentColor" strokeWidth="1.4"/></svg>
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (fullWidth) {
    const midis = Array.from({ length: MAX_MIDI - MIN_MIDI + 1 }, (_, i) => MIN_MIDI + i)
    const whites: number[] = []
    const blacks: { midi: number; left: number }[] = []
    midis.forEach(midi => {

      if (isBlackKey(midi)) blacks.push({ midi, left: whites.length * KEY_STEP })
      else whites.push(midi)
    })
    const dots = (midi: number) => Array.from({ length: dotCount(midi) }, (_, i) => <i key={i} className="vk-pitch" />)
    const labelClass = (base: string, midi: number) =>
      `${base} ${dotCount(midi) === 0 ? '' : dotsBelow(midi) ? 'low' : 'high'}`

    const tonicNote = degreeToStep(1, tonic)
    const tonicOffset = (STEP_SEMI[tonicNote.step] || 0) + tonicNote.alter
    const mappedPitch = (midi: number) => {
      // The white keys are scale degrees. Preserve the key spelling (Eb, not D#).
      const pc = pitchClass(midi)
      const degree = WHITE_DEGREE[pc] ?? BLACK_DEGREE[pc].slice(-1)
      const tone = degreeToStep(Number(degree), tonic)
      if (isBlackKey(midi)) tone.alter++
      const octave = Math.floor((midi + tonicOffset - STEP_SEMI[tone.step] - tone.alter) / 12) - 1
      return { ...tone, octave }
    }
    const emitMidi = (midi: number) => {
      const pitch = mappedPitch(midi)
      onNote(pitch.step, pitch.alter, pitch.octave)
    }
    const pitchTitle = (midi: number) => {
      const pitch = mappedPitch(midi)
      const alter = pitch.alter > 0 ? '#'.repeat(pitch.alter) : 'b'.repeat(-pitch.alter)
      return `${pitch.step}${alter}${pitch.octave}（1=${tonic}）`
    }

    const nameLabel = (midi: number) => {
      const pitch = mappedPitch(midi)
      return `${pitch.step}${pitch.alter > 0 ? '♯'.repeat(pitch.alter) : '♭'.repeat(-pitch.alter)}${pitch.octave}`
    }
    return (
      <div className="virtual-keyboard vk-full" aria-label="虚拟钢琴键盘">
        <div className="vk-full-inner" ref={innerRef}>
          {whites.map(midi => {
            const label = labelMode === 'name' ? nameLabel(midi) : WHITE_DEGREE[pitchClass(midi)]
            return (
              <button key={`w-${midi}`} data-midi={midi} className="vk-full-white" onClick={() => emitMidi(midi)}
                title={pitchTitle(midi)}>
                <span className={labelClass('vk-full-num', midi)}>
                  <span className="vk-num-text">{label}</span>
                  {labelMode === 'degree' && <span className="vk-dots">{dots(midi)}</span>}
                </span>
              </button>
            )
          })}
          {blacks.map(({ midi, left }) => {
            return <button key={`b-${midi}`} data-midi={midi} className="vk-full-black" style={{ left: `${left}px` }}
              onClick={() => emitMidi(midi)} title={pitchTitle(midi)}>
              <span className={labelClass('vk-full-black-name', midi)}>
                <span className="vk-num-text">{labelMode === 'name' ? '' : BLACK_DEGREE[pitchClass(midi)]}</span>
                {labelMode === 'degree' && <span className="vk-dots">{dots(midi)}</span>}
              </span>
            </button>
          })}
        </div>
        <div className="vk-full-foot">
          <button onClick={() => onOctaveChange(Math.max(0, octave - 1))}>− 低八度</button>
          <span>88 键 · 基准第 {octave} 八度</span>
          <button onClick={() => onOctaveChange(Math.min(8, octave + 1))}>高八度 +</button>
        </div>
      </div>
    )
  }

  return (
    <div className="virtual-keyboard" aria-label="虚拟钢琴键盘">
      <div className="vk-white-row">
        {WHITE_KEYS.map(note => (
          <button key={note.step} className="vk-white" onClick={() => emit(note.step, note.alter)} title={`${note.step}（${note.key}）`}>
            <span>{note.step}</span><small>{note.key.toUpperCase()}</small>
          </button>
        ))}
      </div>
      <div className="vk-black-row">
        {BLACK_KEYS.map((note, index) => (
          <button
            key={`${note.step}#${index}`}
            className="vk-black"
            style={{ left: `${((note.afterWhite + 1) / 7) * 100}%` }}
            onClick={() => emit(note.step, note.alter)}
            title={`${note.step}#（${note.key}）`}
          >{note.key.toUpperCase()}</button>
        ))}
      </div>
      <div className="vk-octave">
        <button onClick={() => onOctaveChange(Math.max(0, octave - 1))}>− 低八度</button>
        <span>第 {octave} 八度</span>
        <button onClick={() => onOctaveChange(Math.min(8, octave + 1))}>高八度 +</button>
      </div>
    </div>
  )
}
