import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { ScoreDocument } from './bridge.js'

export type PreviewRepeatMode = 'off' | 'all' | 'ab'
export interface PreviewAbRange { start: number; end: number }

const KEY_NAMES = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
const OCTAVE_OPTIONS = [-2, -1, 0, 1, 2]

interface PreviewToolbarProps {
  document: ScoreDocument
  playing: boolean
  metronome: boolean
  zoom: number
  repeatMode: PreviewRepeatMode
  abRange: PreviewAbRange
  measureCount: number
  measureStarts: number[]
  totalBeats: number
  startBeat: number
  getPositionBeat: () => number
  onPlayPause: () => void
  onRestart: () => void
  onMetronome: () => void
  onClose: () => void
  onEdit?: () => void
  onShare: () => void
  onExport: (kind: 'musicxml' | 'midi' | 'png' | 'pdf' | 'wav' | 'print') => void
  onZoomIn: () => void
  onZoomOut: () => void
  onFullscreen: () => void
  onChordDisplay?: () => void
  onSeek: (beat: number) => void
  onToggleRepeat: (mode: 'all' | 'ab') => void
  onAbRangeChange: (range: PreviewAbRange) => void
  onPartVisible: (partId: string, visible: boolean) => void
  onPartVolume: (partId: string, volume: number) => void
  onSetKey: (fifths: number) => void
  onNotationOctave: (deltaSemitones: number) => void
  playTranspose: number
  onPlayOctave: (octaves: number) => void
}

type PopoverName = 'parts' | 'transpose' | 'export' | null

function SvgIcon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  )
}
const PartsIcon = () => <SvgIcon size={17}><path d="M5 7h14M5 12h9M5 17h11" /><circle cx="17" cy="12" r="1.3" fill="currentColor" stroke="none" /></SvgIcon>
const ChevronIcon = () => <SvgIcon size={13}><path d="M6 9l6 6 6-6" /></SvgIcon>
const RestartIcon = () => <SvgIcon size={20}><path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5" /><path d="M4 4v4.5h4.5" /><path d="M10.5 9.5L15 12l-4.5 2.5z" fill="currentColor" stroke="none" /></SvgIcon>
const PlayIcon = () => <SvgIcon size={20}><path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" /></SvgIcon>
const PauseIcon = () => <SvgIcon size={20}><rect x="6.5" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" stroke="none" /></SvgIcon>
const MetronomeIcon = () => <SvgIcon size={19}><path d="M9 4h6l3 16H6L9 4z" /><path d="M12 6l3 10" /><circle cx="15" cy="16" r="1.2" fill="currentColor" stroke="none" /></SvgIcon>
const SlidersIcon = () => <SvgIcon size={19}><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></SvgIcon>
const ChordSwitchIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <text x="3" y="17" fontSize="13" fontWeight="700" fill="currentColor" fontFamily="Roboto, Arial, sans-serif">C</text>
    <path d="M17 5v14M14 8l3-3 3 3M14 16l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
const ZoomInIcon = () => <SvgIcon size={19}><circle cx="10.5" cy="10.5" r="6.2" /><path d="M15.2 15.2L20.5 20.5M10.5 7.8v5.4M7.8 10.5h5.4" /></SvgIcon>
const ZoomOutIcon = () => <SvgIcon size={19}><circle cx="10.5" cy="10.5" r="6.2" /><path d="M15.2 15.2L20.5 20.5M7.8 10.5h5.4" /></SvgIcon>
const FullscreenIcon = () => <SvgIcon size={19}><path d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4" /></SvgIcon>
const ShareIcon = () => <SvgIcon size={17}><circle cx="17" cy="6" r="2.2" /><circle cx="6.5" cy="12" r="2.2" /><circle cx="17" cy="18" r="2.2" /><path d="M8.4 10.9l6.3-3.7M8.4 13.1l6.3 3.7" /></SvgIcon>
const ExportIcon = () => <SvgIcon size={17}><path d="M12 4v10M8.5 10.5L12 14l3.5-3.5M5 16v3h14v-3" /></SvgIcon>
const EditIcon = () => <SvgIcon size={16}><path d="M4 20l1-4L16 5l3 3L8 19l-4 1z" /><path d="M14.5 6.5l3 3" /></SvgIcon>
const RepeatOneIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8h11l-2.2-2.2M18 8l-2.2 2.2M18 16H7l2.2 2.2M6 16l2.2-2.2" />
    <path d="M12 10.5v3.5" strokeWidth="1.8" />
  </svg>
)
const AbRepeatIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="18" aria-hidden="true">
    <text x="3" y="16" fontSize="11" fontWeight="700" fill="currentColor" fontFamily="Roboto, Arial, sans-serif">AB</text>
  </svg>
)

export default function PreviewToolbar({
  document, playing, metronome, zoom, repeatMode, abRange, measureCount, measureStarts, totalBeats, startBeat,
  getPositionBeat, onPlayPause, onRestart, onMetronome, onClose, onEdit, onShare, onExport, onZoomIn, onZoomOut,
  onFullscreen, onChordDisplay, onSeek, onToggleRepeat, onAbRangeChange, onPartVisible, onPartVolume, onSetKey,
  onNotationOctave, playTranspose, onPlayOctave,
}: PreviewToolbarProps) {
  const [pop, setPop] = useState<PopoverName>(null)
  const [draggingPin, setDraggingPin] = useState<'a' | 'b' | null>(null)
  const [notationOctave, setNotationOctave] = useState(0)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const fillRef = useRef<HTMLDivElement | null>(null)
  const tickPlayingRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ pointerId: number; beat: number } | null>(null)
  const startBeatRef = useRef(startBeat)
  startBeatRef.current = startBeat
  const totalBeatsRef = useRef(totalBeats)
  totalBeatsRef.current = totalBeats

  useEffect(() => {
    if (!pop) return
    const onDown = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('.pv-pop-anchor')) return
      setPop(null)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [pop])

  const beatFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return 0
    const fraction = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    return fraction * totalBeatsRef.current
  }
  const measureIndexAtBeat = (beat: number) => {
    if (measureCount <= 0) return 0
    let index = 0
    for (let i = 0; i < measureCount; i++) {
      if ((measureStarts[i] ?? 0) <= beat + 1e-6) index = i
      else break
    }
    return Math.min(measureCount - 1, index)
  }
  const paint = (beat: number, showMeasure: boolean) => {
    const pct = totalBeatsRef.current > 0 ? Math.max(0, Math.min(1, beat / totalBeatsRef.current)) * 100 : 0
    if (fillRef.current) fillRef.current.style.width = `${pct.toFixed(2)}%`
    const tp = tickPlayingRef.current
    if (!tp) return
    if (showMeasure && measureCount > 0) {
      const index = measureIndexAtBeat(beat)
      tp.style.display = 'block'
      tp.style.left = `${((index / measureCount) * 100).toFixed(3)}%`
      tp.style.width = `${(100 / measureCount).toFixed(3)}%`
    } else {
      tp.style.display = 'none'
    }
  }

  useEffect(() => {
    let raf = 0
    if (playing) {
      const step = () => {
        paint(getPositionBeat(), true)
        raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    } else {
      paint(startBeat, startBeat > 0)
    }
    return () => cancelAnimationFrame(raf)

  }, [playing, startBeat, totalBeats, measureCount, measureStarts])

  useEffect(() => {
    if (!draggingPin) return
    const snap = (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect || rect.width <= 0 || measureCount <= 0) return null
      const boundary = Math.round(((clientX - rect.left) / rect.width) * measureCount)
      return Math.max(0, Math.min(measureCount, boundary))
    }
    const move = (event: PointerEvent) => {
      const pos = snap(event.clientX)
      if (pos === null) return
      if (draggingPin === 'a') {
        const start = Math.max(1, Math.min(abRange.end, pos + 1))
        if (start !== abRange.start) onAbRangeChange({ start, end: abRange.end })
      } else {
        const end = Math.max(abRange.start, Math.min(measureCount, pos))
        if (end !== abRange.end) onAbRangeChange({ start: abRange.start, end })
      }
    }
    const up = () => setDraggingPin(null)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [draggingPin, abRange, measureCount, onAbRangeChange])

  const onTrackPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const beat = beatFromClientX(event.clientX)
    dragRef.current = { pointerId: event.pointerId, beat }
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch {  }
    if (!playing) paint(beat, true)
  }
  const onTrackPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    drag.beat = beatFromClientX(event.clientX)
    if (!playing) paint(drag.beat, true)
  }
  const onTrackPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    try { event.currentTarget.releasePointerCapture(event.pointerId) } catch {  }
    const beat = beatFromClientX(event.clientX)
    onSeek(beat)
    if (!playing) paint(beat, true)
  }

  const measurePct = 100 / Math.max(1, measureCount)
  const pinLeft = (ratio: number) => `${(Math.max(0, Math.min(1, ratio)) * 100).toFixed(3)}%`
  const keyFifths = Math.max(-7, Math.min(7, document.score.fifths))
  const playOctave = Math.round(playTranspose / 12)
  const parts = document.partsList()

  return (
    <>
      <header className="preview-topbar">
        <div className="pv-logo">
          <button className="pv-back" title="返回" aria-label="返回" onClick={onClose}><SvgIcon size={18}><path d="M15 5l-7 7 7 7" /></SvgIcon></button>
          <span className="pv-brand">VoxSplit Score</span>
        </div>
        <div className="pv-left">
          <div className="pv-pop-anchor">
            <button className={`pv-pill pv-parts ${pop === 'parts' ? 'active' : ''}`} title="播放声部控制"
              onClick={() => setPop(p => p === 'parts' ? null : 'parts')}>
              <PartsIcon /><ChevronIcon />
            </button>
            {pop === 'parts' && (
              <div className="pv-popover pv-popover-parts">
                <div className="pv-popover-head">播放声部控制</div>
                <div className="pv-parts-table">
                  <div className="pv-parts-head">
                    <span className="pv-part-col-name">声部</span>
                    <span className="pv-part-col-show">展示</span>
                    <span className="pv-part-col-vol">音量</span>
                  </div>
                  {parts.map(part => {
                    const db = Math.round(-50 + (part.volume / 100) * 40)
                    return (
                      <div key={part.id} className="pv-part-row">
                        <span className="pv-part-col-name">{part.name}</span>
                        <span className="pv-part-col-show">
                          <button role="switch" aria-checked={part.visible} aria-label={`${part.name} 展示`}
                            className={`pv-switch ${part.visible ? 'on' : ''}`}
                            onClick={() => onPartVisible(part.id, !part.visible)}><i /></button>
                        </span>
                        <span className="pv-part-col-vol">
                          <input type="range" min={-50} max={-10} step={1} value={db}
                            title={`${db} dB`} aria-label={`${part.name} 音量`}
                            onChange={event => {
                              const nextDb = Number(event.target.value)
                              onPartVolume(part.id, Math.max(0, Math.min(100, Math.round(((nextDb + 50) / 40) * 100))))
                            }} />
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="pv-pill pv-play-pill">
            <button className="pv-icon-btn" title="从头播放" aria-label="从头播放" onClick={onRestart}><RestartIcon /></button>
            <button className={`pv-icon-btn ${playing ? 'playing' : ''}`} title={playing ? '停止' : '播放'} aria-label={playing ? '停止' : '播放'} onClick={onPlayPause}>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button className={`pv-icon-btn ${metronome ? 'active' : ''}`} title={metronome ? '关闭节拍器' : '打开节拍器'} onClick={onMetronome}>
              <MetronomeIcon />
            </button>
          </div>
        </div>
        <div className="pv-pill pv-center">
          <div className="pv-pop-anchor">
            <button className={`pv-icon-btn ${pop === 'transpose' ? 'active' : ''}`} title="移调/变调"
              onClick={() => setPop(p => p === 'transpose' ? null : 'transpose')}><SlidersIcon /></button>
            {pop === 'transpose' && (
              <div className="pv-popover pv-popover-transpose">
                <div className="pv-popover-head">移调/变调</div>
                <div className="pv-transpose-row">
                  <span>变调为</span>
                  <span className="pv-select-pill">
                    <select value={keyFifths} aria-label="变调为" onChange={event => onSetKey(Number(event.target.value))}>
                      {KEY_NAMES.map((name, index) => <option key={name} value={index - 7}>{name}</option>)}
                    </select>
                  </span>
                  <span>调音高；</span>
                </div>
                <div className="pv-transpose-row">
                  <span>移调记谱显示为</span>
                  <span className="pv-select-pill">
                    <select value={keyFifths} aria-label="移调记谱显示为" onChange={event => onSetKey(Number(event.target.value))}>
                      {KEY_NAMES.map((name, index) => <option key={name} value={index - 7}>{name}</option>)}
                    </select>
                  </span>
                  <span>调的音符；</span>
                </div>
                <div className="pv-transpose-row">
                  <span>谱面音符变化</span>
                  <span className="pv-select-pill">
                    <select value={notationOctave} aria-label="谱面音符变化"
                      onChange={event => {
                        const next = Number(event.target.value)
                        if (next !== notationOctave) onNotationOctave((next - notationOctave) * 12)
                        setNotationOctave(next)
                      }}>
                      {OCTAVE_OPTIONS.map(value => <option key={value} value={value}>{value > 0 ? `+${value}` : value}</option>)}
                    </select>
                  </span>
                  <span>个 8 度；</span>
                </div>
                <div className="pv-transpose-row">
                  <span>MIDI 播放音高变化</span>
                  <span className="pv-select-pill">
                    <select value={OCTAVE_OPTIONS.includes(playOctave) ? playOctave : 0} aria-label="MIDI 播放音高变化"
                      onChange={event => onPlayOctave(Number(event.target.value))}>
                      {OCTAVE_OPTIONS.map(value => <option key={value} value={value}>{value > 0 ? `+${value}` : value}</option>)}
                    </select>
                  </span>
                  <span>个 8 度；</span>
                </div>
              </div>
            )}
          </div>
          <span className="pv-divider" />
          {onChordDisplay && <button className="pv-icon-btn" title="和弦切换" onClick={onChordDisplay}><ChordSwitchIcon /></button>}
          <button className="pv-icon-btn" title="放大" disabled={zoom >= 2 - 1e-6} onClick={onZoomIn}><ZoomInIcon /></button>
          <button className="pv-icon-btn" title="缩小" disabled={zoom <= 0.5 + 1e-6} onClick={onZoomOut}><ZoomOutIcon /></button>
          <button className="pv-icon-btn" title="全屏" onClick={onFullscreen}><FullscreenIcon /></button>
        </div>
        <div className="pv-primary">
          <button className="pv-pill pv-text-btn" title="分享" onClick={onShare}><ShareIcon /><span>分享</span></button>
          <div className="pv-pop-anchor">
            <button className={`pv-pill pv-text-btn ${pop === 'export' ? 'active' : ''}`} title="导出"
              onClick={() => setPop(p => p === 'export' ? null : 'export')}><ExportIcon /><span>导出</span></button>
            {pop === 'export' && (
              <div className="pv-popover pv-popover-export">
                {([
                  ['musicxml', 'MusicXML'],
                  ['midi', 'MIDI'],
                  ['png', 'PNG 图片'],
                  ['pdf', 'PDF'],
                  ['wav', 'WAV 音频'],
                  ['print', '打印谱面'],
                ] as const).map(([kind, label]) => (
                  <button key={kind} onClick={() => { setPop(null); onExport(kind) }}>{label}</button>
                ))}
              </div>
            )}
          </div>
          {onEdit && <button className="pv-edit-btn" title="编辑" onClick={onEdit}><EditIcon /><span>编辑</span></button>}
        </div>
      </header>
      <div className="preview-progress">
        <div className="ppb-btns">
          <button type="button" className={`ppb-btn ${repeatMode === 'all' ? 'active' : ''}`} title="整曲重复"
            onClick={() => onToggleRepeat('all')}><RepeatOneIcon /></button>
          <button type="button" className={`ppb-btn ${repeatMode === 'ab' ? 'active' : ''}`} title="AB 区间重复"
            onClick={() => onToggleRepeat('ab')}><AbRepeatIcon /></button>
        </div>
        <div className="ppb-track" ref={trackRef}
          onPointerDown={onTrackPointerDown} onPointerMove={onTrackPointerMove} onPointerUp={onTrackPointerUp}>
          <div className="ppb-rail" />
          <div className="ppb-fill" ref={fillRef} style={{ left: '0%', width: '0%' }} />
          {(playing || startBeat > 0) && <div className="ppb-tick-playing" ref={tickPlayingRef} />}
          {repeatMode === 'ab' && (
            <div className="ppb-ab-region" style={{
              left: pinLeft((abRange.start - 1) / Math.max(1, measureCount)),
              width: `${(Math.max(0, abRange.end - abRange.start + 1) / Math.max(1, measureCount) * 100).toFixed(3)}%`,
            }} />
          )}
          <div className="ppb-ticks">
            {Array.from({ length: measureCount }, (_, index) => {
              const isAbMark = repeatMode === 'ab' && (index === abRange.start - 1 || index === abRange.end - 1)
              return (
                <div key={index} className="ppb-tick" style={{ width: `${measurePct}%` }}
                  onPointerDown={event => { event.stopPropagation(); if (event.button === 0) onSeek(measureStarts[index] ?? 0) }}>
                  <span className={`ppb-tick-num ${isAbMark ? 'ppb-tick-num-ab' : ''}`}>{index + 1}</span>
                </div>
              )
            })}
          </div>
          {repeatMode === 'ab' && (
            <>
              <div className="ppb-pin" style={{ left: pinLeft((abRange.start - 1) / Math.max(1, measureCount)) }}
                onPointerDown={event => { event.stopPropagation(); event.preventDefault(); setDraggingPin('a') }}>A</div>
              <div className="ppb-pin ppb-pin-b" style={{ left: pinLeft(abRange.end / Math.max(1, measureCount)) }}
                onPointerDown={event => { event.stopPropagation(); event.preventDefault(); setDraggingPin('b') }}>B</div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
