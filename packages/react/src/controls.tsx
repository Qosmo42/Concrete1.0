import { useState } from 'react'
import type { Accidental, BarlineStyle, Command, EditorMeasure, EditorNote, ScoreDocument } from '@voxsplit/score-core'
import { heldBeats } from '@voxsplit/score-core'

export const ratios = [
  [3, 2],
  [5, 4],
  [6, 4],
  [7, 4],
  [9, 8],
  [10, 8],
  [11, 8],
  [2, 3],
  [4, 3],
  [5, 6],
  [7, 6],
] as const
export const marks = {
  staccato: ['•', '断音'],
  accent: ['›', '重音'],
  tenuto: ['−', '保持音'],
  trill: ['tr', '颤音'],
}
export const accidentalSymbols: Record<Accidental, string> = {
  '': '',
  '#': '♯',
  b: '♭',
  natural: '♮',
  '##': '𝄪',
  bb: '𝄫',
}
const barlines: [BarlineStyle, string][] = [
  ['single', '小节线'],
  ['double', '段落线'],
  ['final', '结束线'],
  ['repeat-left', '重复开始'],
  ['repeat-right', '重复结束'],
  ['repeat-both', '双向重复'],
]
const presets = ['2/4', '3/4', '4/4', '3/8', '6/8', '9/8', '12/8', '2/2', '3/2']
type Tools = { doc: ScoreDocument; run: (c: Command) => void; notify: (s: string) => void }
export function MarkControls({ doc, run, note }: Tools & { note?: EditorNote }) {
  const [index, setIndex] = useState(0)
  if (!note || note.kind !== 'note') return <p>请点选谱面上的音符，添加或修改记号。</p>
  const list = note.ornaments
  const at = Math.min(index, list.length - 1)
  const key = list[at]
  const style = note.ornamentStyles?.[key] ?? {}
  return (
    <>
      <h3>添加或取消</h3>
      <section>
        {Object.entries(marks).map(([id, [symbol, label]]) => (
          <button
            className="sf-mark"
            key={id}
            aria-pressed={list.includes(id)}
            onClick={() => {
              setIndex(list.includes(id) ? 0 : list.length)
              run(doc.toggleOrnament(note.id, id))
            }}
          >
            <b>{symbol}</b>
            {label}
          </button>
        ))}
      </section>
      {key && (
        <>
          <h3>叠放顺序 · 从下到上</h3>
          <section>
            {list.map((id, i) => (
              <button aria-pressed={i === at} key={i} onClick={() => setIndex(i)}>
                {marks[id as keyof typeof marks][1]}
              </button>
            ))}
          </section>
          <section className="sf-extra">
            {[1, -1].map((d) => (
              <button
                key={d}
                disabled={!list[at + d]}
                onClick={() => {
                  run(doc.moveOrnament(note.id, at, at + d))
                  setIndex(at + d)
                }}
              >
                {d > 0 ? '上移' : '下移'}
              </button>
            ))}
            <button onClick={() => run(doc.removeOrnament(note.id, at))}>删除记号</button>
          </section>
          <h3>记号样式</h3>
          <section className="sf-style">
            <input
              type="color"
              aria-label="记号颜色"
              value={style.color || '#172326'}
              onChange={(e) => run(doc.setOrnamentStyle(note.id, at, { ...style, color: e.target.value }))}
            />
            <input
              type="range"
              aria-label="记号大小"
              min=".7"
              max="1.6"
              step=".1"
              value={style.size ?? 1}
              onChange={(e) => run(doc.setOrnamentStyle(note.id, at, { ...style, size: Number(e.target.value) }))}
            />
            <output>{Math.round((style.size ?? 1) * 100)}%</output>
          </section>
          <button className="sf-end" onClick={() => run(doc.setOrnamentStyle(note.id, at, null))}>
            重置样式
          </button>
        </>
      )}
    </>
  )
}

export function MeasureControls({
  doc,
  run,
  notify,
  bar,
  index,
  meter,
  go,
}: Tools & { bar: EditorMeasure; index: number; meter: string; go: (i: number) => void }) {
  const [target, setTarget] = useState(meter)
  const [toEnd, setToEnd] = useState(false)
  const [length, setLength] = useState(bar.ending?.length ?? 1)
  const [closed, setClosed] = useState(bar.ending?.closed ?? true)
  const [label, setLabel] = useState(bar.ending?.label ?? '1.')
  const bars = doc.measuresList()
  const limit = Math.min(64, bars.length - index)
  function apply() {
    const [beats, unit] = target.split('/').map(Number)
    const offending = bars
      .slice(index, toEnd ? undefined : index + 1)
      .find((m) => m.notes.reduce((t, n) => t + heldBeats(n), 0) > (beats * 4) / unit + 1e-6)
    if (offending) return notify('第 ' + offending.number + ' 小节超出目标拍号，请先调整时值')
    run(doc.changeMeterRange(bar.id, beats, unit, toEnd))
  }
  return (
    <>
      <h3>
        第 {index + 1} 小节 · 当前 {meter}
      </h3>
      <section>
        <button
          onClick={() => {
            run(doc.insertMeasure(bar.id))
            go(index + 1)
          }}
        >
          插入小节
        </button>
        <button
          disabled={bars.length === 1}
          onClick={() => {
            if (bar.notes.length && !confirm('删除本小节及其中的内容？')) return
            run(doc.deleteMeasure(bar.id))
            go(Math.min(index, bars.length - 2))
          }}
        >
          删除小节
        </button>
      </section>
      <h3>变拍</h3>
      <section className="sf-options">
        {presets.map((m) => (
          <button key={m} aria-pressed={target === m} onClick={() => setTarget(m)}>
            {m}
          </button>
        ))}
      </section>
      <section className="sf-extra">
        <button aria-pressed={!toEnd} onClick={() => setToEnd(false)}>
          只变一小节
        </button>
        <button aria-pressed={toEnd} onClick={() => setToEnd(true)}>
          持续到结尾
        </button>
      </section>
      <button className="sf-end" onClick={apply}>
        应用拍号
      </button>
      <h3>小节线</h3>
      <section className="sf-options">
        {barlines.map(([value, title]) => (
          <button
            key={value}
            aria-pressed={
              (bar.barline?.style === 'light-heavy' ? 'final' : bar.barline?.style || 'single') === value
            }
            onClick={() => run(doc.setBarline(bar.id, value))}
          >
            {title}
          </button>
        ))}
      </section>
      <h3>重复房子</h3>
      <section className="sf-ending-form">
        <input aria-label="房号" maxLength={8} value={label} onChange={(e) => setLabel(e.target.value)} />
        <input
          aria-label="房号长度"
          type="number"
          min={1}
          max={limit}
          value={length}
          onChange={(e) => setLength(e.target.valueAsNumber || 1)}
        />{' '}
        小节
        <label>
          <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />
          封口
        </label>
      </section>
      <section className="sf-extra">
        <button
          onClick={() => {
            if (length < 1 || length > limit || !Number.isInteger(length))
              return notify('长度应在 1 到 ' + limit + ' 小节之间')
            run(doc.setEnding(bar.id, { label, length, closed }))
          }}
        >
          应用房号
        </button>
        {bar.ending && <button onClick={() => run(doc.setEnding(bar.id, null))}>删除房号</button>}
      </section>
    </>
  )
}

export function groupNotes(notes: EditorNote[]) {
  const groups: EditorNote[][] = []
  for (const n of notes) {
    const last = groups.at(-1)
    const t = n.tuplet
    if (
      last &&
      t &&
      last[0].tuplet?.actual === t.actual &&
      last[0].tuplet.normal === t.normal &&
      last.length < t.actual
    )
      last.push(n)
    else groups.push([n])
  }
  return groups
}

const roots = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B']
const qualities = [
  '',
  'm',
  '7',
  'maj7',
  'm7',
  'dim',
  'aug',
  'sus2',
  'sus4',
  '6',
  'm6',
  'add9',
  '9',
  'm9',
  'maj9',
  'm7b5',
  'dim7',
  '11',
  '13',
]
export function HarmonyControls({ doc, note, run }: Tools & { note?: EditorNote }) {
  const mark = note?.chordMark
  const functional = doc.score.scoreType === 'functional'
  function changeKind(degree: boolean) {
    if (degree === functional) return
    const kind = doc.setScoreType(degree ? 'functional' : 'jianpu')
    const display = doc.setScoreInfo({ chordDisplay: degree ? 'degree' : 'named' })
    run({
      label: '修改简谱和弦显示',
      execute() {
        kind.execute()
        display.execute()
      },
      undo() {
        display.undo()
        kind.undo()
      },
    })
  }
  return (
    <>
      <h3>谱种与和弦显示</h3>
      <section>
        <button aria-pressed={!functional} onClick={() => changeKind(false)}>
          简谱 · 音名
        </button>
        <button aria-pressed={functional} onClick={() => changeKind(true)}>
          功能简谱 · 级数
        </button>
      </section>
      {note ? (
        <form
          className="sf-harmony"
          key={note.id + note.chordSymbol + doc.score.chordDisplay}
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            run(
              doc.setChordMark(note.id, {
                root: String(data.get('root')),
                quality: String(data.get('quality')),
                bass: String(data.get('bass')),
              }),
            )
          }}
        >
          <h3>当前和弦　{note.chordSymbol || '未设置'}</h3>
          <label>
            根音
            <select name="root" defaultValue={mark?.root || 'C'}>
              {roots.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            和弦类型
            <select name="quality" defaultValue={mark?.quality || ''}>
              {qualities.map((q) => (
                <option key={q} value={q}>
                  {q || '大三和弦'}
                </option>
              ))}
            </select>
          </label>
          <label>
            低音
            <select name="bass" defaultValue={mark?.bass || ''}>
              <option value="">无指定低音</option>
              {roots.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="sf-end">
            写入和弦
          </button>
          <section className="sf-extra">
            <button type="button" onClick={() => run(doc.setChordMark(note.id, { mark: 'sustain' }))}>
              延音
            </button>
            <button type="button" onClick={() => run(doc.setChordMark(note.id, { mark: 'rest' }))}>
              空和弦
            </button>
            <button
              type="button"
              disabled={!note.chordSymbol}
              onClick={() => run(doc.setChordSymbol(note.id, ''))}
            >
              清空和弦
            </button>
          </section>
        </form>
      ) : (
        <p>点选一个音符或休止符，再输入和弦。</p>
      )}
    </>
  )
}
