import { useId, useRef, useState } from 'react'
import { tempoDisplayBpm, tempoSymbolOf, type Command, type EditorNote, type ScoreDocument } from './bridge.js'
import { degreeToChordRoot, pcOfName, nameOfPc } from './chordData.js'
import { CHORD_KNOWLEDGE } from './chordKnowledge.js'
import type { scoreTools } from './scoreTools.js'
import { midiToStepAlterOctave } from './midiUtils.js'

interface AdvancedPanelProps {
  tools: ReturnType<typeof scoreTools>
  document: ScoreDocument
  run: (command: Command) => void
  selected: EditorNote | null
  chordTarget?: EditorNote | null
  setStatus: (message: string) => void

  verification: string
  onVerify: () => void
}

function shiftRoot(root: string, tonic: string, delta: number) {
  const degree = /^([1-7])([#b]?)$/.exec(root)
  const name = degree
    ? degreeToChordRoot(Number(degree[1]), tonic, degree[2] === '#' ? 1 : degree[2] === 'b' ? -1 : 0)
    : root
  if (!/^[A-G][#b]?$/.test(name)) return null
  return nameOfPc(pcOfName(name) + delta, delta < 0)
}

export default function AdvancedPanel({
  tools,
  document,
  run,
  selected,
  chordTarget,
  setStatus,
  verification,
  onVerify,
}: AdvancedPanelProps) {
  const bpmId = useId()
  const transposeId = useId()
  const [pitchCheck, setPitchCheck] = useState('')
  const [chordQuery, setChordQuery] = useState('')
  const score = document.score
  const tempoSign = tempoSymbolOf(score.beatType)
  const notes = document.allNotes()
  const lyricCount = Math.max(score.lyricLineCount, ...notes.map((note) => note.lyricLines.length))
  const lyricIndex = selected ? notes.findIndex((note) => note.id === selected.id) : -1
  const lyric = selected?.lyricLines[0] || ''
  const sameVoice = (neighbor?: EditorNote) =>
    !!selected &&
    !!neighbor &&
    selected.voice === neighbor.voice &&
    score.parts.some(
      (p) =>
        p.measures.some((m) => m.notes.some((n) => n.id === selected.id)) &&
        p.measures.some((m) => m.notes.some((n) => n.id === neighbor.id)),
    )
  const [sourceId, setSourceId] = useState('')
  const source = score.parts.find((p) => p.id === sourceId) ?? score.parts[1] ?? score.parts[0]
  const freeX = useRef<HTMLInputElement>(null)
  const freeY = useRef<HTMLInputElement>(null)
  const [strength, setStrength] = useState(100)
  const [grid, setGrid] = useState(1)
  const frequency = new Map<string, number>()
  for (const note of notes) {
    const root = note.chordMark?.root
    if (root) frequency.set(root, (frequency.get(root) || 0) + 1)
  }
  const hotChords = Array.from(frequency.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([root]) => root)
  const displayedChords = hotChords

  const applyChord = (root: string, quality = '') => {
    if (!chordTarget) return
    run(document.setChordMark(chordTarget.id, { root, quality, bass: '', rhythm: '', fingering: '' }))
    setStatus(`已应用和弦 ${root}${quality}`)
  }

  const transposeChords = (delta: number) => {
    const commands: Command[] = []
    for (const note of notes) {
      if (!note.chordMark?.root) continue
      const root = shiftRoot(note.chordMark.root, score.tonic, delta)
      const bass = note.chordMark.bass ? shiftRoot(note.chordMark.bass, score.tonic, delta) : ''
      if (!root || bass === null) continue
      commands.push(document.setChordMark(note.id, { root, bass }))
    }
    if (!commands.length) {
      setStatus('谱中没有结构化和弦可转调')
      return
    }
    run({
      label: '和弦转调',
      execute: () => commands.forEach((command) => command.execute()),
      undo: () => [...commands].reverse().forEach((command) => command.undo()),
    })
    setStatus(`已将 ${commands.length} 个和弦移调 ${delta > 0 ? '+' : ''}${delta} 半音`)
  }

  const checkOutput = () => {
    const issues: string[] = []
    const measures = document.measuresList()
    if (measures.some((measure) => !measure.notes.length)) issues.push('存在空小节')
    if (document.validate().length) issues.push('存在拍数不符的小节')
    if (document.score.parts.some((part) => !part.visible)) issues.push('有隐藏声部，导出时不会显示')
    if (document.score.parts.some((part) => part.localHiddenMeasures?.length))
      issues.push('多声部简谱仅在整行都设置隐藏时收起该声部')
    if (document.score.style.watermark) issues.push('水印已启用')
    if (document.score.parts.some((part) => part.compareNotation)) issues.push('有对照谱视图，导出需确认')
    if (document.allNotes().some((note) => note.chordMark)) issues.push('含和弦标记，导出前确认显示形式')
    setStatus(issues.length ? `输出前检查：${issues.join('；')}` : '输出前检查通过：无异常项')
  }

  return (
    <div className="advanced-panel">
      <details className="sf-section">
        <summary>{tools.pitched ? '整谱速度与移调' : '整谱速度'}</summary>
        <div className="sf-section-body">
          <div className="advanced-row sf-meter">
            <label htmlFor={bpmId}>整首速度</label>
            <input
              id={bpmId}
              key={score.bpm}
              type="number"
              min={30}
              max={300}
              defaultValue={tempoDisplayBpm(score.bpm, score.beatType)}
            />{' '}
            <span>{tempoSign.glyph} BPM</span>
            <button
              onClick={() => {
                const displayBpm = Number(
                  (window.document.getElementById(bpmId) as HTMLInputElement)?.value || 0,
                )
                if (displayBpm < 30 || displayBpm > 300) {
                  setStatus('速度需在 30~300 BPM')
                  return
                }
                const bpm = Math.round((displayBpm / tempoSign.factor) * 100) / 100
                run(document.setScoreInfo({ bpm }))
                setStatus(`已设置整首速度 ${tempoSign.glyph}=${displayBpm}（标准 MusicXML tempo 同步写入）`)
              }}
            >
              应用
            </button>
          </div>
          <div className="advanced-row sf-meter">
            {tools.pitched && (
              <>
                {' '}
                <label htmlFor={transposeId}>记谱移调</label>
                <input id={transposeId} type="number" min={-12} max={12} defaultValue={0} /> <span>半音</span>
                <button
                  onClick={() => {
                    const delta = Number(
                      (window.document.getElementById(transposeId) as HTMLInputElement)?.value || 0,
                    )
                    if (delta === 0) {
                      setStatus('移调量不能为 0')
                      return
                    }
                    run(document.transposeScore(delta))
                    setStatus(`已整谱移调 ${delta} 半音（改记谱结果，可用撤销恢复）`)
                  }}
                >
                  应用
                </button>
              </>
            )}
          </div>
        </div>
      </details>
      <details className="sf-section">
        <summary>歌词行与分合</summary>
        <div className="sf-section-body">
          <div className="advanced-row sf-thirds">
            <span>歌词行数：{lyricCount}</span>
            <button onClick={() => run(document.addLyricLine())}>+ 添加一行</button>
            <button disabled={lyricCount === 0} onClick={() => run(document.removeLyricLine(lyricCount - 1))}>
              - 删除末行
            </button>
          </div>
          <div className="advanced-row sf-pair">
            <button
              disabled={!lyric || !sameVoice(notes[lyricIndex - 1])}
              onClick={() => {
                if (selected) run(document.mergeLyricToPrev(selected.id))
              }}
            >
              合并到前一音符
            </button>
            <button
              disabled={lyric.length < 2 || !sameVoice(notes[lyricIndex + 1])}
              onClick={() => {
                if (selected) run(document.splitLyricNext(selected.id))
              }}
            >
              拆分到后一音符
            </button>
          </div>
        </div>
      </details>
      <details className="sf-section">
        <summary>和弦与级数</summary>
        <div className="sf-section-body">
          <div className="advanced-row sf-recent">
            {displayedChords.length > 0 && <span>常用根音</span>}
            {displayedChords.map((root) => (
              <button key={root} onClick={() => applyChord(root)} disabled={!chordTarget}>
                {root}
              </button>
            ))}
          </div>
          {frequency.size > 0 && (
            <div className="advanced-row sf-pair">
              <button onClick={() => transposeChords(1)}>和弦升半音</button>
              <button onClick={() => transposeChords(-1)}>和弦降半音</button>
            </div>
          )}
          {tools.chordBox && (
            <div className="advanced-row sf-colors">
              <label>
                背景色{' '}
                <input
                  type="color"
                  value={score.chordBox.background}
                  onChange={(e) => run(document.setChordBox({ background: e.target.value }))}
                />
              </label>
              <label>
                边框{' '}
                <input
                  type="color"
                  value={score.chordBox.border}
                  onChange={(e) => run(document.setChordBox({ border: e.target.value }))}
                />
              </label>
              <label>
                文字色{' '}
                <input
                  type="color"
                  value={score.chordBox.color}
                  onChange={(e) => run(document.setChordBox({ color: e.target.value }))}
                />
              </label>
              <label>
                字号{' '}
                <input
                  type="number"
                  min={8}
                  max={40}
                  value={score.chordBox.fontSize}
                  onChange={(e) => run(document.setChordBox({ fontSize: Number(e.target.value) }))}
                />
              </label>
            </div>
          )}
          <div className="advanced-row">
            {tools.chordPlaceholder && chordTarget?.chordMark?.root && (
              <button
                disabled={!chordTarget}
                onClick={() => {
                  if (chordTarget) run(document.setChordPlaceholder(chordTarget.id, !chordTarget.chordPlaceholder))
                }}
              >
                切换和弦占位：{chordTarget?.chordPlaceholder ? '空占位' : '实和弦'}
              </button>
            )}
          </div>
          <div className="advanced-row sf-degrees">
            {[1, 2, 3, 4, 5, 6, 7].map((degree) => (
              <button
                key={degree}
                disabled={!chordTarget}
                onClick={() => applyChord(degreeToChordRoot(degree, score.tonic))}
              >
                {degree} 级
              </button>
            ))}
          </div>
          <div className="advanced-row">
            <input
              value={chordQuery}
              onChange={(e) => setChordQuery(e.target.value)}
              placeholder="搜索和弦知识库，如 maj7 / 半减"
            />
          </div>
          <div className="chord-knowledge-list">
            {CHORD_KNOWLEDGE.filter(
              (item) =>
                !chordQuery ||
                `${item.degree} ${item.name} ${item.intervals}`.toLowerCase().includes(chordQuery.toLowerCase()),
            ).map((item) => (
              <button
                key={item.degree}
                disabled={!chordTarget}
                title={`${item.name} · ${item.intervals}`}
                onClick={() => applyChord(degreeToChordRoot(item.scaleDegree, score.tonic), item.quality)}
              >
                {item.degree}
              </button>
            ))}
          </div>
        </div>
      </details>
      {(tools.staff || !!selected?.grace.length) && (
        <details className="sf-section">
          <summary>倚音与符杠</summary>
          <div className="sf-section-body">
            {selected?.grace.map((grace, index) => (
              <div className="advanced-row sf-grace" key={grace.id}>
                <span>
                  {grace.position === 'before' ? '前倚音' : '后倚音'} {index + 1}
                </span>
                <select
                  value={`${grace.step}${grace.alter}`}
                  onChange={(e) => {
                    const [step, alter] = [e.target.value[0], Number(e.target.value.slice(1))]
                    run(document.updateGrace(selected.id, index, { step, alter }))
                  }}
                >
                  {['C0', 'C#1', 'D0', 'D#1', 'E0', 'F0', 'F#1', 'G0', 'G#1', 'A0', 'A#1', 'B0'].map((value) => (
                    <option key={value} value={value}>
                      {value.replace('0', '').replace('1', '#')}
                    </option>
                  ))}
                </select>
                <select
                  value={grace.type}
                  onChange={(e) =>
                    run(
                      document.updateGrace(selected.id, index, {
                        type: e.target.value as 'eighth' | '16th' | 'quarter',
                      }),
                    )
                  }
                >
                  <option value="16th">十六分</option>
                  <option value="eighth">八分</option>
                  <option value="quarter">四分</option>
                </select>
                <button
                  onClick={() =>
                    run(
                      document.updateGrace(selected.id, index, {
                        position: grace.position === 'before' ? 'after' : 'before',
                      }),
                    )
                  }
                >
                  切换前后
                </button>
              </div>
            ))}
            {tools.percussion !== 'drum-kit' && !selected?.grace.length && (
              <p className="editor-sub">选中音符后点工具栏「前倚音/后倚音」添加，再回到这里编辑音高与时值。</p>
            )}
            {tools.staff && (
              <div className="advanced-row">
                <label>
                  符杠
                  <select
                    value={selected?.beam?.type || ''}
                    disabled={!selected}
                    onChange={(e) => {
                      if (!selected) return
                      if (!e.target.value) run(document.setBeam(selected.id, null))
                      else
                        run(
                          document.setBeam(selected.id, {
                            number: selected.beam?.number || 1,
                            type: e.target.value as 'begin' | 'continue' | 'end',
                          }),
                        )
                    }}
                  >
                    <option value="">无</option>
                    <option value="begin">起始</option>
                    <option value="continue">延续</option>
                    <option value="end">结束</option>
                  </select>
                </label>
              </div>
            )}
          </div>
        </details>
      )}
      {tools.melody && score.parts.length > 1 && (
        <details className="sf-section">
          <summary>旋律声部与定位</summary>
          <div className="sf-section-body">
            <div className="advanced-row sf-apply">
              <label>
                来源声部
                <select id="melody-source" value={source.id} onChange={(e) => setSourceId(e.target.value)}>
                  {score.parts.map((part) => (
                    <option key={part.id} value={part.id}>
                      {part.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => {
                  const id = source.id
                  if (!id) return
                  run(document.convertExtensionToLayer(id, 2))
                  setStatus('已转为五线谱第 2 层')
                }}
              >
                转五线谱层
              </button>
            </div>
            <div
              className="advanced-row sf-pair"
              key={`${source.id}:${source.freePosition.x}:${source.freePosition.y}`}
            >
              <label>
                水平位置 X{' '}
                <input id="free-x" ref={freeX} type="number" defaultValue={source.freePosition.x ?? 40} />
              </label>
              <label>
                垂直位置 Y{' '}
                <input id="free-y" ref={freeY} type="number" defaultValue={source.freePosition.y ?? 40} />
              </label>
              <button
                onClick={() => {
                  const id = source.id
                  const x = freeX.current?.valueAsNumber
                  const y = freeY.current?.valueAsNumber
                  if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) {
                    setStatus('请填写水平和垂直位置')
                    return
                  }
                  if (id) {
                    run(document.setFreeMelody(id, x, y))
                    setStatus(`已设置自由旋律坐标 ${x},${y}`)
                  }
                }}
              >
                应用自由旋律位置
              </button>
              <button
                disabled={
                  source.id === score.parts[0].id ||
                  (source.melodyKind === 'extension' && source.extensionParent === score.parts[0].id)
                }
                onClick={() => {
                  const id = source.id
                  const parent = score.parts[0]?.id
                  if (id && parent && id !== parent) {
                    run(document.setExtensionParent(id, parent, 'above'))
                    setStatus('已设为拓展旋律并依附首个声部')
                  }
                }}
              >
                设为拓展旋律
              </button>
            </div>
          </div>
        </details>
      )}
      <details className="sf-section">
        <summary>校对与量化</summary>
        <div className="sf-section-body">
          <div className="advanced-row sf-quantize">
            <label>
              量化网格
              <select id="quant-grid" value={grid} onChange={(e) => setGrid(Number(e.target.value))}>
                <option value="1">四分音符</option>
                <option value="0.5">八分音符</option>
                <option value="0.25">十六分音符</option>
              </select>
            </label>
            <label>
              强度 {strength}%
              <input
                id="quant-strength"
                type="range"
                min={0}
                max={100}
                value={strength}
                onChange={(e) => setStrength(Number(e.target.value))}
              />
            </label>
            <button
              disabled={!strength || !notes.length}
              onClick={() => {
                run(document.quantizeScore(grid, strength / 100))
                setStatus(`已按 ${4 / grid} 分音符量化（强度 ${strength}%）`)
              }}
            >
              应用量化
            </button>
          </div>
          <div className="advanced-row sf-flags">
            <button
              disabled={selected?.kind !== 'note'}
              onClick={() => {
                if (!selected) return
                const wasMarked = selected.uncertain
                run(document.setNoteUncertain(selected.id, !wasMarked))
                setStatus(wasMarked ? '已取消当前音符标黄' : '已将当前音符标黄为可疑')
              }}
            >
              {selected?.uncertain ? '取消标黄' : '标黄选中音'}
            </button>
            <button
              disabled={!notes.some((note) => note.kind === 'note' && !note.uncertain)}
              onClick={() => {
                run(document.markUncertainAll(true))
                setStatus('已标黄全部音符（人工标记，非模型置信度）')
              }}
            >
              全部标黄
            </button>
            <button
              disabled={!notes.some((note) => note.kind === 'note' && note.uncertain)}
              onClick={() => {
                run(document.markUncertainAll(false))
                setStatus('已清除全部标黄')
              }}
            >
              清除标黄
            </button>
            <span className="editor-sub">标黄用于标记需要复核的音符</span>
          </div>
          <div className="advanced-row">
            <button onClick={checkOutput}>输出前检查</button>
          </div>
          {tools.pitched && (
            <div className="advanced-section">
              <h4>变音效力与键盘校对</h4>
              <div className="advanced-row sf-pitch">
                <button
                  onClick={() => {
                    run(document.applyAccidentalInheritance())
                    setStatus('已按小节内同音级同八度规则刷新变音显示')
                  }}
                >
                  应用变音效力规则
                </button>
                <span>
                  目标音：
                  {selected && selected.kind !== 'rest'
                    ? `${selected.step}${selected.alter > 0 ? '#' : selected.alter < 0 ? 'b' : ''}${selected.octave}`
                    : '请先选音符'}
                </span>
                <button
                  disabled={!selected}
                  onClick={() => {
                    if (!selected) return
                    const base = midiToStepAlterOctave(document.midiOf(selected))
                    const guess = window.prompt(
                      '输入键盘实际音名（如 C4 / F#4 / Bb3）',
                      `${base.step}${base.octave}`,
                    )
                    if (!guess) return
                    const match = guess.trim().match(/^([A-G])([#b]?)(-?\d)$/)
                    if (!match) {
                      setPitchCheck('音名格式不正确')
                      return
                    }
                    const expected = document.midiOf(selected)
                    const note = midiToStepAlterOctave(expected)
                    const target = (note.alter + 12) % 12
                    const answer = (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + 12
                    const correct = answer % 12 === target && Number(match[3]) === note.octave
                    setPitchCheck(
                      correct
                        ? '正确：键盘音高与谱面一致'
                        : `不一致：应为 ${note.step}${note.alter > 0 ? '#' : note.alter < 0 ? 'b' : ''}${note.octave}`,
                    )
                  }}
                >
                  键盘音高校对
                </button>
                <span>{pitchCheck}</span>
              </div>
            </div>
          )}
          <button onClick={onVerify}>检查 MusicXML 回读</button>
          {verification && <p role="status">{verification}</p>}
        </div>
      </details>
    </div>
  )
}
