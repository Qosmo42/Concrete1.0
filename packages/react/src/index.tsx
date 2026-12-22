import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  History,
  ScoreDocument,
  heldBeats,
  durationBeats,
  newScoreXml,
  type Command,
  type Accidental,
  type EditorNote,
} from '@voxsplit/score-core'
import { LyricText, lyricStep } from './layout.js'
import { Icon } from './icons.js'

const steps = 'CDEFGAB'
const values = {
  whole: '全',
  half: '二分',
  quarter: '四分',
  eighth: '八分',
  '16th': '十六分',
  '32nd': '三十二分',
  '64th': '六十四分',
}
import {
  HarmonyControls,
  marks,
  ratios,
  accidentalSymbols,
  MeasureControls,
  MarkControls,
  groupNotes,
} from './controls.js'
const epsilon = 1e-6
const total = (notes: EditorNote[]) => notes.reduce((sum, n) => sum + heldBeats(n), 0)

function read(xml: string) {
  const doc = ScoreDocument.fromXML(xml)
  const s = doc.score
  if (
    !['jianpu', 'functional'].includes(s.scoreType) ||
    s.parts.length !== 1 ||
    s.parts[0].notation !== 'jianpu' ||
    s.fifths !== 0 ||
    s.beats < 1 ||
    s.beats > 16 ||
    ![2, 4, 8, 16].includes(s.beatType) ||
    !s.parts[0].measures.length ||
    doc
      .measuresList()
      .some(
        (m) =>
          m.keyChange ||
          (m.timeChange &&
            (m.timeChange.beats < 1 || m.timeChange.beats > 16 || ![2, 4, 8, 16].includes(m.timeChange.beatType))),
      ) ||
    doc
      .allNotes()
      .some(
        (n) =>
          n.voice !== 1 ||
          n.chord.length ||
          (n.tuplet && !ratios.some(([a, b]) => a === n.tuplet?.actual && b === n.tuplet.normal)) ||
          n.grace.length ||
          n.kind === 'rhythm' ||
          n.octave < 3 ||
          n.octave > 5 ||
          Math.abs(n.alter) > 2 ||
          !Object.hasOwn(values, n.type) ||
          n.dots > 1 ||
          n.extraLines ||
          n.ornaments.some((id) => !Object.hasOwn(marks, id)),
      )
  )
    throw Error('当前界面只支持 C 调单声部简谱，请检查谱种、音区和记号')
  return doc
}

export interface ScoreEditorProps {
  initialXml?: string
  onChange?: (xml: string) => void
  onSave?: (xml: string) => Promise<void> | void
}

export function ScoreEditor({ initialXml, onChange, onSave }: ScoreEditorProps) {
  const [doc, setDoc] = useState(() => read(initialXml ?? newScoreXml('jianpu', 16)))
  const [history] = useState(() => new History())
  const [revision, redraw] = useState(0)
  const [bar, setBar] = useState(0)
  const [noteId, select] = useState('')
  const [type, setType] = useState<keyof typeof values>('quarter')
  const [octave, setOctave] = useState(4)
  const [verse, setVerse] = useState(0)
  const [panel, setPanel] = useState('录入')
  const [pending, setPending] = useState<string[]>([])
  const [preview, setPreview] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [message, notify] = useState('')
  const [busy, saving] = useState(false)
  const dirty = useRef(false)
  const [saved, setSaved] = useState(0)
  const file = useRef<HTMLInputElement>(null)
  const shell = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const { title, bpm, style } = doc.score
  const bars = doc.measuresList()
  const index = Math.min(bar, bars.length - 1)
  const current = bars[index]
  const selected = current.notes.find((n) => n.id === noteId)
  let activeTime: { beats: number; beatType: number } = doc.score
  const meters = bars.map((m) => {
    activeTime = m.timeChange ?? activeTime
    return {
      label: activeTime.beats + '/' + activeTime.beatType,
      capacity: (activeTime.beats * 4) / activeTime.beatType,
      unit: activeTime.beatType,
    }
  })
  const meter = meters[index]
  const endings = bars.map(() => null as null | { start: number; end: number; label: string; closed: boolean })
  bars.forEach((m, i) => {
    if (!m.ending) return
    const end = Math.min(bars.length - 1, i + m.ending.length - 1)
    for (let j = i; j <= end; j++) endings[j] = { start: i, end, label: m.ending.label, closed: m.ending.closed }
  })
  const lineCount = bars.reduce(
    (count, m) => m.notes.reduce((n, note) => Math.max(n, note.lyricLines.length), count),
    0,
  )
  const perLine = [2, 3, 4].includes(style.measuresPerLine) ? style.measuresPerLine : 4
  const hint = pending.length
    ? '正在填入多连音，剩余 ' + pending.length + ' 个位置 · Esc 退出'
    : selected
      ? '正在修改选中音符，按 Esc 返回录入'
      : '按 1–7 录入音符，0 录入休止符'
  function change() {
    dirty.current = true
    redraw((v) => v + 1)
    notify('')
    onChange?.(doc.toXML())
  }
  function run(command: Command) {
    history.execute(command)
    change()
  }
  function go(i: number, id = '') {
    setPending([])
    const target = Math.max(0, Math.min(i, bars.length - 1))
    setBar(target)
    shell.current
      ?.querySelector('[data-bar="' + target + '"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    select(id)
    notify('')
    shell.current?.focus({ preventScroll: true })
  }
  function travel(undo: boolean) {
    if (undo ? history.undo() : history.redo()) {
      if (!doc.getNote(noteId)) select('')
      setPending([])
      setBar(Math.min(index, doc.measuresList().length - 1))
      change()
    }
  }
  function input(digit: number) {
    if (preview) return
    const pitch = { step: steps[digit - 1] || '', alter: 0, octave, type }
    if (selected) {
      if (pending[0] === selected.id) {
        if (digit) run(doc.setPitch(selected.id, pitch.step, 0, octave))
        const rest = pending.slice(1)
        select(rest[0] || '')
        setPending(rest)
        return
      }
      if (!digit) {
        if (selected.kind !== 'rest') run(doc.toggleRest(selected.id))
        return
      }
      run(doc.setPitch(selected.id, pitch.step, selected.kind === 'note' ? selected.alter : 0, octave))
      return
    }
    let target = index
    while (target < bars.length && total(bars[target].notes) >= meters[target].capacity - epsilon) target++
    const m = bars[target]
    if (!m) return notify('已到谱尾，请先添加小节')
    if (total(m.notes) + durationBeats({ type, dots: 0 }) > meters[target].capacity + epsilon)
      return notify('剩余拍数不足，请缩短时值或选择其他小节')
    run(doc.insertNote(m.id, m.notes.at(-1)?.id, pitch, false, digit ? 'note' : 'rest'))
    go(target)
  }
  function remove() {
    const n = selected || current.notes.at(-1)
    if (!n) return notify('当前小节为空')
    if (n.tuplet) {
      if (n.kind === 'note') run(doc.toggleRest(n.id))
      else notify('整组删除请使用多连音菜单')
      return
    }
    run(doc.deleteNote(n.id))
    select('')
  }
  function tuplet(actual: number, normal: number) {
    if (selected?.tuplet) return notify('请先选中普通音符或空拍')
    const unit = durationBeats({ type: selected?.type ?? type, dots: selected?.dots ?? 0 })
    if (total(current.notes) - (selected ? heldBeats(selected) : 0) + normal * unit > meter.capacity + epsilon)
      return notify('剩余拍数不足，请缩短时值')
    const start = current.notes.length
    try {
      if (selected) run(doc.expandTuplet(selected.id, actual, normal))
      else {
        run(doc.reserveTuplet(current.id, total(current.notes), 1, type, actual, normal))
        const ids = current.notes.slice(start).map((n) => n.id)
        select(ids[0])
        setPending(ids)
      }
      shell.current?.focus({ preventScroll: true })
    } catch (error) {
      notify((error as Error).message)
    }
  }
  function duration(t: keyof typeof values) {
    if (selected) {
      if (selected.tuplet) return notify('请先退出多连音组再选择时值')
      if (
        total(current.notes) - heldBeats(selected) + durationBeats({ type: t, dots: selected.dots }) >
        meter.capacity + epsilon
      )
        return notify('本小节拍数不足')
      run(doc.setDuration(selected.id, t, selected.dots))
    }
    setType(t)
  }
  function toggleDot() {
    if (!selected) return
    const dots = selected.dots ? 0 : 1
    if (selected.tuplet) return notify('多连音组内暂不支持修改附点')
    if (
      total(current.notes) - heldBeats(selected) + durationBeats({ type: selected.type, dots }) >
      meter.capacity + epsilon
    )
      return notify('本小节拍数不足')
    run(doc.setDots(selected.id, dots))
  }
  function pitch(o: number) {
    setOctave(o)
    if (selected?.kind === 'note') run(doc.setPitch(selected.id, selected.step, selected.alter, o))
  }
  async function save() {
    if (busy) return
    saving(true)
    try {
      const xml = doc.toXML()
      dirty.current = false
      if (onSave) await onSave(xml)
      else {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }))
        link.download = title + '.musicxml'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      }
      if (dirty.current) return notify('已导出此前版本，最新编辑仍需保存')
      setSaved(revision)
      notify(onSave ? '已保存' : '已生成 MusicXML 文件')
    } catch {
      notify('保存失败，编辑内容仍在，请重试')
    } finally {
      saving(false)
    }
  }
  async function load(f: File) {
    saving(true)
    try {
      if (f.size > 8000000) throw Error('文件超过 8 MB')
      const next = read(await f.text())
      if ((saved !== revision || dirty.current) && !confirm('打开文件会替换未导出的内容，继续吗？')) return
      dirty.current = false
      setDoc(next)
      history.clear()
      go(0)
      redraw(0)
      setSaved(0)
      onChange?.(next.toXML())
    } catch (e) {
      notify(e instanceof Error ? e.message : '文件读取失败')
    } finally {
      saving(false)
    }
  }
  const columns = Math.min(perLine, bars.length)
  const markHeight = bars.reduce(
    (h, m) =>
      m.notes.reduce(
        (v, n) =>
          Math.max(
            v,
            n.ornaments.reduce((z, id) => z + Math.ceil((n.ornamentStyles?.[id]?.size ?? 1) * 17), 0),
          ),
        h,
      ),
    0,
  )
  const groupHeight = bars.some((m) => m.notes.some((n) => n.tuplet)) ? 24 : 0
  const chordHeight = bars.some((m) => m.notes.some((n) => n.chordSymbol)) ? 25 : 0
  const extra = markHeight + groupHeight + chordHeight + (bars.some((m) => m.ending) ? 25 : 0)
  const vars = {
    '--chord-height': chordHeight + 'px',
    '--mark-height': markHeight + 'px',
    '--group-height': groupHeight + 'px',
    '--top-extra': extra + 'px',
    '--cols': columns,
    '--size': Math.min(36, Math.max(18, style.fontSize)) + 'px',
    '--space': Math.max(0.8, Math.min(2, style.lineSpacing)),
  } as CSSProperties
  return (
    <div
      ref={shell}
      className="sf"
      data-modified={saved !== revision}
      tabIndex={0}
      style={vars}
      onKeyDown={(e) => {
        if (
          e.nativeEvent.isComposing ||
          dialog.current?.open ||
          /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)
        )
          return
        const key = e.key.toLowerCase()
        if (key === 'escape') {
          setPreview(false)
          go(index)
          return
        }
        if (preview || e.altKey) return
        if (e.metaKey || e.ctrlKey) {
          if (key === 'z') travel(!e.shiftKey)
          else if (key === 's') void save()
          else return
        } else if (/^[0-7]$/.test(key)) input(+key)
        else if (key === 'backspace' || key === 'delete') remove()
        else if (key === 'arrowright' || key === 'arrowleft') go(index + (key === 'arrowleft' ? -1 : 1))
        else return
        e.preventDefault()
      }}
    >
      <header>
        <strong className="sf-brand">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="9" fill="#075e55" />
            <path fill="#aeedce" d="M7 10 25 5v5L7 15zM7 18l18-5v5L7 23z" />
            <path fill="white" d="m15 24 10-3v5l-10 3z" />
          </svg>
          VoxSplit Score
        </strong>
        <button
          className="sf-title"
          onClick={() => {
            dialog.current?.querySelector('form')?.reset()
            dialog.current?.showModal()
          }}
        >
          {title}
          {saved !== revision ? ' ·' : ''}
          <Icon name="pen" />
        </button>
        <span className="sf-spacer" />
        <button title="撤销" disabled={preview || !history.canUndo} onClick={() => travel(true)}>
          <Icon name="undo" />
        </button>
        <button title="重做" disabled={preview || !history.canRedo} onClick={() => travel(false)}>
          <Icon name="redo" />
        </button>
        <input
          ref={file}
          hidden
          type="file"
          accept=".musicxml,.xml"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void load(f)
            e.target.value = ''
          }}
        />
        <button disabled={busy} title="打开 MusicXML" onClick={() => file.current?.click()}>
          <Icon name="open" />
          <span>打开</span>
        </button>
        <button onClick={() => setPreview(!preview)}>
          <Icon name={preview ? 'pen' : 'eye'} />
          {preview ? '编辑' : '预览'}
        </button>
        <button className="sf-primary" disabled={busy} onClick={() => void save()}>
          <Icon name="save" />
          {busy ? '处理中' : onSave ? '保存' : '导出'}
        </button>
      </header>
      <main>
        <div className="sf-work">
          <div className="sf-strip">
            <b>{doc.score.scoreType === 'functional' ? '功能简谱' : '简谱'} · 交互原型</b>
            <span>第 {index + 1} 小节</span>
            <span>
              {meter.label} · 已用 {Number(((total(current.notes) * meter.unit) / 4).toFixed(2))} 拍
            </span>
            <span className="sf-spacer" />
            <button title="缩小" disabled={zoom <= 70} onClick={() => setZoom(zoom - 10)}>
              <Icon name="minus" />
            </button>
            <button title="还原缩放" onClick={() => setZoom(100)}>
              {zoom}%
            </button>
            <button title="放大" disabled={zoom >= 160} onClick={() => setZoom(zoom + 10)}>
              <Icon name="plus" />
            </button>
          </div>
          <div className="sf-canvas" onClick={() => shell.current?.focus({ preventScroll: true })}>
            <article style={{ zoom: zoom / 100 }} className={preview ? 'sf-preview' : ''}>
              <h1>{title}</h1>
              <div className="sf-meta">
                <strong>1 = C</strong> <b>{meters[0].label}</b> <span>♩ = {bpm}</span>
              </div>
              <div
                className="sf-grid"
                style={{
                  rowGap: `calc(45px * var(--space) + var(--top-extra) + ${lineCount * lyricStep(14)}px)`,
                  paddingBottom: lineCount * lyricStep(14),
                }}
              >
                {bars.map((m, i) => (
                  <div
                    key={m.id}
                    className="sf-bar"
                    role="group"
                    aria-label={'第 ' + (i + 1) + ' 小节'}
                    data-bar={i}
                    data-line={m.barline?.style}
                    data-tuplet={m.notes.some((n) => n.tuplet) || undefined}
                    data-ending={!!endings[i] || undefined}
                    data-active={index === i && !preview}
                    onClick={() => go(i)}
                  >
                    <small>{i + 1}</small>
                    {['repeat-left', 'repeat-both'].includes(m.barline?.style ?? '') && (
                      <span className="sf-repeat left">:</span>
                    )}
                    {['repeat-right', 'repeat-both'].includes(m.barline?.style ?? '') && (
                      <span className="sf-repeat right">:</span>
                    )}
                    {endings[i] && (
                      <div
                        className="sf-ending"
                        data-start={endings[i].start === i}
                        data-closed={endings[i].end === i && endings[i].closed}
                      >
                        {endings[i].start === i ? endings[i].label : ''}
                      </div>
                    )}
                    {i > 0 && meters[i].label !== meters[i - 1].label && (
                      <b className="sf-meter">{meters[i].label}</b>
                    )}
                    {groupNotes(m.notes).map((group) => (
                      <div
                        key={group[0].id}
                        className={group[0].tuplet ? 'sf-group sf-tuplet' : 'sf-group'}
                        style={{ flexGrow: group.length }}
                      >
                        {group[0].tuplet && (
                          <div className="sf-bracket">
                            <strong>{group[0].tuplet.actual}</strong>
                          </div>
                        )}
                        {group.map((n) => (
                          <button
                            key={n.id}
                            className="sf-note"
                            data-chord={n.chordSymbol}
                            aria-label={n.kind === 'rest' ? '休止符' : n.step + n.octave}
                            disabled={preview}
                            aria-pressed={selected === n && !preview}
                            onClick={(e) => {
                              e.stopPropagation()
                              go(i, n.id)
                              setOctave(n.octave)
                              setType(n.type as keyof typeof values)
                            }}
                          >
                            {n.chordSymbol && <strong className="sf-chord">{n.chordSymbol}</strong>}
                            <sup>
                              {n.ornaments.map((id) => (
                                <b
                                  key={id}
                                  style={{
                                    color: n.ornamentStyles?.[id]?.color,
                                    fontSize: (n.ornamentStyles?.[id]?.size ?? 1) * 17,
                                  }}
                                >
                                  {marks[id as keyof typeof marks][0]}
                                </b>
                              ))}
                            </sup>
                            {n.kind === 'note' && n.accidentalDisplay && (
                              <b className="sf-acc">{accidentalSymbols[n.accidentalDisplay]}</b>
                            )}
                            <span data-duration={n.type}>
                              {n.kind === 'rest' ? '0' : steps.indexOf(n.step) + 1}
                              {n.dots ? '·' : ''}
                              {n.type === 'whole' ? ' – – –' : n.type === 'half' ? ' –' : ''}
                            </span>
                            <i>{n.kind === 'note' && n.octave === 5 ? '•' : ''}</i>
                            <em>{n.kind === 'note' && n.octave === 3 ? '•' : ''}</em>
                            {n.lyricLines.length > 0 && <LyricCell lines={n.lyricLines} />}
                          </button>
                        ))}
                      </div>
                    ))}
                    {!preview && total(m.notes) < meters[i].capacity - epsilon && (
                      <button className="sf-empty" aria-label={'录入到第 ' + (i + 1) + ' 小节'}>
                        {Array.from(
                          {
                            length: Math.ceil(
                              ((meters[i].capacity - total(m.notes)) * meters[i].unit) / 4 - epsilon,
                            ),
                          },
                          (_, j) => (
                            <i key={j} />
                          ),
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </article>
          </div>
          {!preview && (
            <footer>
              <div className="sf-dock">
                {Array.from(steps, (letter, i) => (
                  <button key={letter} onClick={() => input(i + 1)}>
                    {i + 1}
                    <small>{letter}</small>
                  </button>
                ))}
                <button onClick={() => input(0)}>
                  0<small>休止</small>
                </button>
                <button title="删除" onClick={remove}>
                  <Icon name="back" />
                </button>
              </div>
            </footer>
          )}
          <div className="sf-status" role="status">
            {message || (preview ? '按 Esc 返回编辑' : hint)}
          </div>
        </div>
        {!preview && (
          <aside>
            <nav>
              {['录入', '小节', '记号', '和弦', '排版'].map((label) => (
                <button key={label} aria-pressed={panel === label} onClick={() => setPanel(label)}>
                  {label}
                </button>
              ))}
            </nav>
            {panel === '小节' ? (
              <MeasureControls
                key={current.id + meter.label + JSON.stringify(current.ending)}
                doc={doc}
                bar={current}
                index={index}
                meter={meter.label}
                run={run}
                notify={notify}
                go={(i) => {
                  setBar(i)
                  select('')
                  setPending([])
                }}
              />
            ) : panel === '和弦' ? (
              <HarmonyControls doc={doc} note={selected} run={run} notify={notify} />
            ) : panel === '记号' ? (
              <MarkControls key={selected?.id} note={selected} doc={doc} run={run} notify={notify} />
            ) : panel === '排版' ? (
              <>
                <h3>每行小节数</h3>
                <section>
                  {[2, 3, 4].map((n) => (
                    <button
                      key={n}
                      aria-pressed={perLine === n}
                      onClick={() => run(doc.setStyle({ measuresPerLine: n }))}
                    >
                      {n}
                    </button>
                  ))}
                </section>
                <h3>音符字号</h3>
                <section>
                  {[20, 26, 32].map((n) => (
                    <button
                      key={n}
                      aria-pressed={style.fontSize === n}
                      onClick={() => run(doc.setStyle({ fontSize: n }))}
                    >
                      {n}
                    </button>
                  ))}
                </section>
                <h3>行距</h3>
                <section>
                  {[0.85, 1, 1.35].map((n, i) => (
                    <button
                      key={n}
                      aria-pressed={style.lineSpacing === n}
                      onClick={() => run(doc.setStyle({ lineSpacing: n }))}
                    >
                      {['紧凑', '标准', '宽松'][i]}
                    </button>
                  ))}
                </section>
              </>
            ) : (
              <>
                <h3>时值</h3>
                <section className="sf-durations">
                  {(Object.keys(values) as (keyof typeof values)[]).map((t, i) => (
                    <button
                      key={t}
                      aria-pressed={(selected?.type ?? type) === t}
                      title={values[t] + '音符'}
                      onClick={() => duration(t)}
                    >
                      1/{2 ** i}
                    </button>
                  ))}
                </section>
                <h3>音区</h3>
                <section>
                  {[3, 4, 5].map((o, i) => (
                    <button key={o} aria-pressed={(selected?.octave ?? octave) === o} onClick={() => pitch(o)}>
                      {['低音', '中音', '高音'][i]}
                    </button>
                  ))}
                </section>
                <h3>变音记号</h3>
                <section>
                  {(['#', 'b', 'natural', '##', 'bb'] as Accidental[]).map((acc, i) => (
                    <button
                      key={acc}
                      title={['升号', '降号', '还原号', '重升', '重降'][i]}
                      aria-pressed={selected?.accidentalDisplay === acc}
                      onClick={() =>
                        selected?.kind === 'note'
                          ? run(doc.setAccidental(selected.id, selected.accidentalDisplay === acc ? '' : acc))
                          : notify('请先选中音符')
                      }
                    >
                      {accidentalSymbols[acc]}
                    </button>
                  ))}
                </section>
                <details className="sf-ratios">
                  <summary>多连音</summary>
                  {selected?.tuplet ? (
                    <button
                      className="sf-end"
                      onClick={() => {
                        const group = groupNotes(current.notes).find((g) => g.includes(selected))
                        if (group) {
                          run(doc.deleteNotes(group.map((n) => n.id).reverse()))
                          go(index)
                        }
                      }}
                    >
                      删除整组
                    </button>
                  ) : (
                    <section className="sf-options">
                      {ratios.map(([a, b]) => (
                        <button key={a + '-' + b} onClick={() => tuplet(a, b)}>
                          {a}代{b}
                        </button>
                      ))}
                    </section>
                  )}
                </details>
                <h3>演奏记号</h3>
                <section>
                  {Object.entries(marks).map(([id, [symbol, label]]) => (
                    <button
                      className="sf-mark"
                      key={id}
                      aria-pressed={!!selected?.ornaments.includes(id)}
                      onClick={() =>
                        selected?.kind === 'note'
                          ? run(doc.toggleOrnament(selected.id, id))
                          : notify('请先点选谱面上的音符')
                      }
                    >
                      <b>{symbol}</b>
                      {label}
                    </button>
                  ))}
                </section>
                {selected && (
                  <section className="sf-extra">
                    <button aria-pressed={!!selected.dots} onClick={toggleDot}>
                      附点
                    </button>
                    <button onClick={() => run(doc.toggleRest(selected.id))}>
                      {selected.kind === 'rest' ? '转为音符' : '转为休止符'}
                    </button>
                  </section>
                )}
                {selected?.kind === 'note' && (
                  <form
                    key={selected.id + '-' + verse + '-' + revision}
                    className="sf-lyric-editor"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const value = String(new FormData(e.currentTarget).get('lyric') || '')
                      if (value !== (selected.lyricLines[verse] || ''))
                        run(doc.setLyricLine(selected.id, verse, value))
                      shell.current?.focus({ preventScroll: true })
                    }}
                  >
                    <select aria-label="歌词行" value={verse} onChange={(e) => setVerse(Number(e.target.value))}>
                      {[0, 1, 2, 3].map((i) => (
                        <option key={i} value={i}>
                          第 {i + 1} 行
                        </option>
                      ))}
                    </select>
                    <input
                      name="lyric"
                      aria-label="歌词"
                      placeholder="歌词"
                      maxLength={64}
                      defaultValue={selected.lyricLines[verse] || ''}
                    />
                    <button type="submit">写入</button>
                  </form>
                )}
                {selected && (
                  <button className="sf-end" onClick={() => go(index)}>
                    结束修改 · Esc
                  </button>
                )}
              </>
            )}
            <div className="sf-help">
              <b>键盘快捷键</b>
              {[
                ['录入音符', '1 – 7'],
                ['切换小节', '← →'],
                ['删除', '⌫'],
                ['结束修改', 'Esc'],
              ].map(([label, key]) => (
                <p key={key}>
                  {label}
                  <kbd>{key}</kbd>
                </p>
              ))}
            </div>
          </aside>
        )}
      </main>
      <dialog ref={dialog}>
        <form
          key={title + bpm}
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            run(
              doc.setScoreInfo({
                title: String(data.get('title')).trim() || '未命名乐谱',
                bpm: Number(data.get('bpm')),
              }),
            )
            dialog.current?.close()
          }}
        >
          <h2>乐谱信息</h2>
          <label>
            标题
            <input name="title" maxLength={60} defaultValue={title} />
          </label>
          <label>
            速度（BPM）
            <input required type="number" min="30" max="240" name="bpm" defaultValue={bpm} />
          </label>
          <section>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.form?.reset()
                dialog.current?.close()
              }}
            >
              取消
            </button>
            <button className="sf-primary">确定</button>
          </section>
        </form>
      </dialog>
    </div>
  )
}

function LyricCell({ lines }: { lines: string[] }) {
  const ref = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(24)
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  return (
    <svg ref={ref} aria-hidden className="sf-lyric-cell" height={lines.length * lyricStep(14)}>
      {lines.map((text, i) => (
        <LyricText key={i} x={width / 2} y={14 + i * lyricStep(14)} width={width} size={14} text={text} />
      ))}
    </svg>
  )
}
