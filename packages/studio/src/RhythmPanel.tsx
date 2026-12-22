import { useState } from 'react'
import {
  GUITAR_RHYTHM_HINTS, GUITAR_RHYTHM_TEMPLATES, loadCustomRhythms, RHYTHM_HINTS, RHYTHM_TEMPLATES,
  saveCustomRhythms, type RhythmTemplate,
} from './rhythmTemplates.js'

interface RhythmPanelProps {
  meter: string
  onApply: (template: RhythmTemplate) => void
  onClose: () => void

  onSaveCurrent?: (name: string, category: 'strum' | 'arpeggio') => void

  instrument?: 'guitar' | 'ukulele' | 'bass'

  missingChordBeat?: number | null
}

const TAB_LEFT = 47
const TAB_RIGHT = 250

const STRING_Y_4 = [25, 32, 39, 46]
const STRING_Y_6 = [18, 25, 32, 39, 46, 53]
const BEAT_W = 44.5
const NOTE_X0 = 65
const STEM_BOTTOM = 75
const BEAM_Y = 74
const BEAM_SUB_Y = 69

function RhythmPreview({ template }: { template: RhythmTemplate }) {
  const stringYs = template.lines === 6 ? STRING_Y_6 : STRING_Y_4
  const yOf = (string: number) => stringYs[Math.min(stringYs.length, Math.max(1, string)) - 1]

  const STEM_TOP = stringYs[stringYs.length - 1] + 5
  const xOf = (beat: number) => NOTE_X0 + beat * BEAT_W

  const beatGroups = new Map<number, number[]>()
  template.hits.forEach((hit, index) => {
    const key = Math.floor(hit.beat + 1e-6)
    const list = beatGroups.get(key) || []
    list.push(index)
    beatGroups.set(key, list)
  })
  const beams: [number, number, number][] = []
  beatGroups.forEach(list => {
    const xs = list.map(i => xOf(template.hits[i].beat))
    if (xs.length >= 2) beams.push([Math.min(...xs), Math.max(...xs), BEAM_Y])

    let runStart = 0
    for (let i = 1; i <= list.length; i++) {
      const gap = i < list.length ? template.hits[list[i]].beat - template.hits[list[i - 1]].beat : 999
      if (gap > 0.25 + 1e-6) {
        if (i - runStart >= 2) beams.push([xOf(template.hits[list[runStart]].beat), xOf(template.hits[list[i - 1]].beat), BEAM_SUB_Y])
        runStart = i
      }
    }
  })

  const stemXs = [...new Set(template.hits.map(hit => xOf(hit.beat)))]
  return (
    <svg className="rhythm-preview" viewBox="0 0 260 82" role="img"
      aria-label={`${template.name}，${template.meter} 拍${stringYs.length === 6 ? '六线' : '四线'}谱`}>
      <g className="rhythm-preview-letters">

        <text x={13} y={27}>T</text>
        <text x={13} y={39}>A</text>
        <text x={13} y={51}>B</text>
        {template.meter.split('/').map((part, index) => <text key={part + index} x={34} y={32 + index * 14} className="rhythm-preview-meter">{part}</text>)}
      </g>
      <g className="rhythm-preview-lines">
        {stringYs.map(y => <line key={y} x1={TAB_LEFT} x2={TAB_RIGHT} y1={y} y2={y} />)}
        <line x1={TAB_LEFT} x2={TAB_LEFT} y1={stringYs[0]} y2={stringYs[stringYs.length - 1]} />
        <line x1={TAB_RIGHT} x2={TAB_RIGHT} y1={stringYs[0]} y2={stringYs[stringYs.length - 1]} />
      </g>
      <g className="rhythm-preview-hits">
        {template.hits.map((hit, index) => {
          const x = xOf(hit.beat)

          const strum = !!hit.span || hit.strings.length >= 4
          const lastY = stringYs[stringYs.length - 1]

          const spanStart = hit.span ? yOf(hit.span.from) : 0
          const spanEnd = hit.span ? yOf(hit.span.to) : 0
          const yStart = hit.span
            ? spanStart + (spanStart < spanEnd ? -2 : 2)
            : (hit.direction === 'down' ? lastY + 2 : stringYs[0] - 2)
          const yEnd = hit.span
            ? spanEnd + (spanEnd < spanStart ? -2 : 2)
            : (hit.direction === 'down' ? stringYs[0] - 2 : lastY + 2)
          return (
            <g key={`${hit.beat}-${index}`}>
              {strum
                ? <path className="rhythm-preview-arrow"
                  d={`M${x},${yStart} L${x},${yEnd} M${x - 3.33},${yEnd + (yEnd > yStart ? -5 : 5)} L${x},${yEnd} L${x + 3.33},${yEnd + (yEnd > yStart ? -5 : 5)}`} />
                : hit.strings.map(string => (
                  <path key={`s${string}`} className="rhythm-preview-pluck" transform={`translate(${x},${yOf(string)})`}
                    d="M -3 -3 L 3 3 M -3 3 L 3 -3" />
                ))}

              {hit.label === '低音' && <text className="rhythm-preview-bass" x={x} y={10}>{'低音'}</text>}
            </g>
          )
        })}
        {stemXs.map(x => <line key={`stem-${x}`} className="rhythm-preview-stem" x1={x} x2={x} y1={STEM_TOP} y2={STEM_BOTTOM} />)}
        {beams.map(([x1, x2, y], index) => <line key={`b${index}`} className="rhythm-preview-beam" x1={x1} x2={x2} y1={y} y2={y} />)}
      </g>
    </svg>
  )
}

const HIDDEN_KEY = 'scorefold-hidden-rhythms'

function loadHidden(): string[] {
  try { return JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]') as string[] } catch { return [] }
}

export default function RhythmPanel({ meter, onApply, onClose, onSaveCurrent, instrument = 'ukulele', missingChordBeat = null }: RhythmPanelProps) {

  const isGuitar = instrument === 'guitar'
  const templates = isGuitar ? GUITAR_RHYTHM_TEMPLATES : RHYTHM_TEMPLATES
  const tabs: ('strum' | 'arpeggio')[] = isGuitar ? ['arpeggio', 'strum'] : ['strum', 'arpeggio']

  const [tab, setTab] = useState<'strum' | 'arpeggio'>(() => {
    const hiddenIds = loadHidden()
    const preferred = tabs[0]
    return templates.some(t => t.category === preferred && !hiddenIds.includes(t.id)) ? preferred : tabs[1]
  })
  const [custom, setCustom] = useState<RhythmTemplate[]>(() => loadCustomRhythms())
  const [hidden, setHidden] = useState<string[]>(() => loadHidden())
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const builtIn = templates.filter(t => !hidden.includes(t.id))
  const list = [...builtIn, ...custom.filter(t => t.meter === meter)].filter(t => t.category === tab)

  const save = () => {
    const trimmed = name.trim()
    if (!trimmed || !onSaveCurrent) { setSaving(false); return }
    onSaveCurrent(trimmed, tab)
    setCustom(loadCustomRhythms())
    setSaving(false)
    setName('')
  }

  const remove = (id: string) => {
    if (id.startsWith('custom-')) {
      const next = custom.filter(t => t.id !== id)
      setCustom(next)
      saveCustomRhythms(next)
      return
    }
    const next = [...hidden, id]
    setHidden(next)
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(next)) } catch {  }
  }

  return (
    <div className="rhythm-panel">
      <div className="rhythm-panel-head">
        <span className="rhythm-title">节奏型</span>
        <span className="rhythm-meter">{meter}</span>
        <button className="rhythm-back" onClick={onClose}>返回指板</button>
        <div className="rhythm-tabs">

          {tabs.map(key => (
            <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
              {key === 'strum' ? '扫弦' : '分解'}
            </button>
          ))}
        </div>
        <button className="rhythm-save" onClick={() => setSaving(v => !v)}>保存模版</button>
      </div>
      {saving && (
        <div className="rhythm-save-row">
          <input value={name} placeholder="模版名称，如「我的扫弦」" onChange={e => setName(e.target.value)} />
          <button onClick={save}>保存</button>
          <button onClick={() => { setSaving(false); setName('') }}>取消</button>
        </div>
      )}
      <div className="rhythm-cards">
        {list.map(template => (
          <div key={template.id} className="rhythm-card" onClick={() => onApply(template)}>
            <div className="rhythm-card-head">
              <span>{template.name}</span>
              <button className="rhythm-card-remove" title="删除模版"
                onClick={e => { e.stopPropagation(); remove(template.id) }}>
                <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                  <path d="M3 4.5h10M6.2 4.5V3.4h3.6v1.1M4.4 4.5l.6 8.1h6l.6-8.1M6.6 6.4v4.6M9.4 6.4v4.6"
                    fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <RhythmPreview template={template} />
          </div>
        ))}
        {list.length === 0 && <p className="rhythm-empty">这个拍号下还没有{tab === 'strum' ? '扫弦' : '分解'}模版</p>}
      </div>
      {missingChordBeat
        ? <p className="rhythm-hint rhythm-hint-warn">第 {missingChordBeat} 拍缺少和弦，请先填写和弦。</p>
        : <p className="rhythm-hint">{isGuitar ? GUITAR_RHYTHM_HINTS[tab] : RHYTHM_HINTS[tab]}</p>}
    </div>
  )
}
