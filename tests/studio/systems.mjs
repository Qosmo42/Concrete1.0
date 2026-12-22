import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'

async function inspect() {
  const { newScoreXml, ScoreDocument, mount, all } = qa
  const d = ScoreDocument.fromXML(newScoreXml('jianpu').replace('<fifths>0</fifths>', '<fifths>-3</fifths>'))
  d.addPart('Lower', 'jianpu').execute()
  const [top, bottom] = d.partsList()
  const rule = { measureNumber: '1', measuresPerLine: 5, layout: 'follow', lyricMode: 'follow' }
  d.setStyle({ measuresPerLine: 3, lineOverrides: [rule] }).execute()
  d.setPartLocalHidden(bottom.id, [1, 2, 3, 4, 5]).execute()
  mount(0, d.toXML())
  await document.fonts.ready
  const bars = all('g[data-measure-id]').map(el => el.dataset.measureId)
  const topYs = top.measures.slice(0, 6).map(m =>
    document.querySelector('[data-measure-id="' + m.id + '"]').getBoundingClientRect().y)
  const hidden = bottom.measures.slice(0, 5).every(m => !bars.includes(m.id))
  const visible = bars.includes(bottom.measures[5].id)
  const titles = [60,65,67].map(midi => document.querySelector('[data-midi="' + midi + '"]').title)
  return { hidden, visible, topYs, titles }
}
await withEditor(async ({ evaluate }) => {
  const result = await evaluate('(' + inspect + ')()')
  const { hidden, visible, topYs, titles } = result
  assert.ok(hidden && visible, JSON.stringify(result))
  assert.ok(topYs[5] > Math.max(...topYs.slice(0,5)) + 30, JSON.stringify(result))
  assert.ok(Math.max(...topYs.slice(0,5)) - Math.min(...topYs.slice(0,5)) < 30, JSON.stringify(result))
  assert.deepEqual(titles.map(t => t.split('（')[0]), ['Eb4','Ab4','Bb4'])
})
function inspectModulation() {
  const { newScoreXml, ScoreDocument, mount, press } = qa
  const d = ScoreDocument.fromXML(newScoreXml('functional'))
  const bars = d.partsList()[0].measures
  const insert = d.insertNote(bars[2].id, undefined, { step: 'E', alter: 1, octave: 5, type: 'quarter' })
  insert.execute()
  const id = insert.resultId
  d.setScoreInfo({ chordDisplay: 'degree' }).execute()
  d.setChordMark(id, { root: 'F#', quality: 'm', bass: '' }).execute()
  const change = d.setMeasureKey(bars[1].id, 6)
  const initial = d.getNote(id).chordSymbol
  change.execute()
  const local = d.getNote(id).chordSymbol
  change.undo()
  const undo = d.getNote(id).chordSymbol
  change.execute()
  d.setPitch(id, 'E', 1, 5).execute()
  const accidental = d.getNote(id).accidentalDisplay
  d.setChordMark(id, { root: 'F#', quality: 'm' }).execute()
  const edited = d.getNote(id).chordSymbol
  d.toggleChordDegree(id, 7).execute()
  const copy = ScoreDocument.fromXML(d.toXML())
  const n = copy.partsList()[0].measures[2].notes[0]
  mount(1, copy.toXML())
  press('.score-note')
  return [accidental, edited, initial !== local, initial === undo, local, n.chordSymbol,
    n.chord[0].step, n.chord[0].alter, document.querySelector('[data-midi="71"]').title]
}
await withEditor(async ({ evaluate }) => {
  const result = await evaluate('(' + inspectModulation + ')()')
  assert.deepEqual(result, ['', '1m', true, true, '1m', '1m', 'E', 1, 'E#5（1=F#）'])
})
function inspectMeters() {
  const { newScoreXml, ScoreDocument, mount, all } = qa
  const d = ScoreDocument.fromXML(newScoreXml('jianpu'))
  const bars = d.partsList()[0].measures
  d.setMeasureTime(bars[1].id, 2, 4).execute()
  d.setMeasureTime(bars[3].id, 4, 4).execute()
  for (const bar of bars.slice(0, 4)) {
    d.insertNote(bar.id, undefined, {step:'C',alter:0,octave:4,type:'quarter'}).execute()
  }
  mount(0,d.toXML())
  return all('.measure-meter-mark').map(mark => {
    const head = mark.closest('[data-measure-id]').querySelector('.note-degree')
    return head.getBoundingClientRect().left > mark.getBoundingClientRect().right
  })
}
await withEditor(async ({ evaluate }) => {
  assert.deepEqual(await evaluate('(' + inspectMeters + ')()'), [true, true])
})

function crossRowTie(i) {
  const { newScoreXml, kinds, ScoreDocument, mount, all } = qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  doc.setStyle({ measuresPerLine: 2 }).execute()
  for (const m of doc.measuresList().slice(0, 4)) {
    doc.insertNote(m.id, undefined, { step: 'C', alter: 0, octave: 4, type: 'whole' }).execute()
  }
  doc.toggleConnection(doc.allNotes()[1].id, 'tie').execute()
  mount(i, doc.toXML())
  return all('.note-tie').map(el => el.getBoundingClientRect().width)
}
await withEditor(async ({ evaluate }) => {
  for (const i of [0, 8]) {
    const widths = await evaluate('(' + crossRowTie + ')(' + i + ')')
    assert.equal(widths.length, 2, JSON.stringify({ i, widths }))
    assert.ok(widths.every(w => w > 3 && w < 550))
  }
})

function inspectStackedHeads() {
  const { newScoreXml, ScoreDocument, mount } = qa
  const doc = ScoreDocument.fromXML(newScoreXml('jianpu'))
  doc.addPart('Low', 'jianpu').execute()
  const [top, low] = doc.partsList()
  doc.setStyle({ measuresPerLine: 2 }).execute()
  doc.setPartLocalHidden(low.id, [1, 2]).execute()
  for (const part of [top, low]) {
    const bar = part.measures[2]
    doc.setMeasureTime(bar.id, 2, 4).execute()
    doc.setBarline(bar.id, 'repeat-left').execute()
    doc.insertNote(bar.id, undefined, { step: 'C', alter: 0, octave: 4, type: 'half' }).execute()
  }
  doc.setEnding(top.measures[3].id, { label: '1.,2.', length: 1 }).execute()
  mount(0, doc.toXML())
  const box = el => el.getBoundingClientRect()
  const brackets = document.querySelectorAll('.jianpu-part-bracket')
  const bar = document.querySelector('[data-measure-id="' + top.measures[2].id + '"]')
  const repeat = box(bar.querySelector('.barline-thick'))
  const meter = box(bar.querySelector('.measure-meter-mark'))
  const number = box(document.querySelector('.measure-ending text'))
  const line = box(document.querySelector('.measure-ending-line'))
  return {
    soloBracket: box(brackets[0]).height < box(brackets[1]).height,
    separateRepeat: box(brackets[1]).right < repeat.left,
    meterClear: box(bar.querySelector('.repeat-dot')).right < meter.left &&
      meter.right < box(bar.querySelector('.note-degree')).left,
    labelInside: number.left > line.left && number.top >= line.top && number.right < line.right,
  }
}
await withEditor(async ({ evaluate }) => {
  const result = await evaluate(inspectStackedHeads)
  assert.ok(Object.values(result).every(Boolean), JSON.stringify(result))
})

function inspectVocalCues() {
  const { newScoreXml, ScoreDocument, mount } = qa
  const doc = ScoreDocument.fromXML(newScoreXml('jianpu'))
  doc.setStyle({ measuresPerLine: 2 }).execute()
  doc.setScoreInfo({ author: '作词 甲 / 作曲 乙', authorAlign: 'right' }).execute()
  doc.setHeaderDisplay({ expression: '优美 亲切地', showMeterChanges: true }).execute()
  for (const bar of doc.measuresList().slice(0, 4)) {
    doc.insertNote(bar.id, undefined, { step: 'F', alter: 0, octave: 4, type: 'whole' }).execute()
  }
  doc.setMeasureTime(doc.measuresList()[2].id, 2, 4).execute()
  const [first, last] = doc.allNotes()
  doc.toggleConnection(last.id, 'tie').execute()
  for (const [i, value] of ['岸', '新', '有'].entries()) doc.setLyricLine(first.id, i, value).execute()
  const cmd = doc.setLyricCue(first.id, '女领')
  cmd.execute()
  cmd.undo()
  const cleared = !doc.allNotes()[0].lyricCue
  cmd.execute()
  const read = ScoreDocument.fromXML(doc.toXML())
  mount(0, read.toXML())
  const texts = selector => [...document.querySelectorAll(selector)].map(el => el.textContent)
  return {
    cleared, lyrics: read.allNotes()[0].lyricLines, cues: texts('.lyric-cue'),
    author: texts('.studio-head-author text'), meter: texts('.studio-head-meter'),
    expression: document.querySelector('.studio-head-tempo').textContent.includes('优美 亲切地'),
    halves: [...document.querySelectorAll('.note-tie')].map(el => /Q.*H/.test(el.getAttribute('d'))),
  }
}
await withEditor(async ({ evaluate }) => {
  assert.deepEqual(await evaluate(inspectVocalCues), {
    cleared: true, lyrics: ['岸', '新', '有'], cues: ['女领', '女领', '女领'],
    author: ['作词 甲', '作曲 乙'], meter: ['4', '4', '2', '4'], expression: true, halves: [true, true],
  })
})

function inspectRangeEdits() {
  const { ScoreDocument, newScoreXml } = qa
  const d = ScoreDocument.fromXML(newScoreXml('jianpu'))
  const bars = d.measuresList()
  const last = bars.at(-1)
  const count = bars.length
  const change = d.changeMeterRange(last.id, 2, 4, false)
  change.execute()
  const values = () => ScoreDocument.fromXML(d.toXML()).measuresList().slice(-2).map(m => m.timeChange?.beats)
  const first = values()
  change.undo()
  const undo = d.measuresList().length === count && !last.timeChange
  change.execute()
  const redo = values()
  let after
  for (let i = 0; i < 4; i++) {
    const c = d.insertNote(bars[0].id, after, { step:'C', alter:0, octave:4, type:'quarter' })
    c.execute()
    after = c.resultId
  }
  const ids = d.allNotes().map(n => n.id)
  for (const [a,b] of [[0,3],[0,1],[1,2]]) d.toggleConnectionRange(ids[a],ids[b]).execute()
  const countEnds = () => ScoreDocument.fromXML(d.toXML()).allNotes().map(n => n.connections.length)
  const endpoints = countEnds()
  d.toggleConnectionRange(ids[3], ids[0]).execute()
  const removed = countEnds()
  const pickup = d.setPickup(true)
  pickup.execute()
  const implicit = ScoreDocument.fromXML(d.toXML()).measuresList()[0].pickup
  pickup.undo()
  return {first, undo, redo, endpoints, removed, implicit, restored: !d.measuresList()[0].pickup}
}
await withEditor(async ({evaluate}) => {
  assert.deepEqual(await evaluate(inspectRangeEdits), {
    first:[2,4],undo:true,redo:[2,4],endpoints:[2,2,1,1],removed:[1,2,1,0],implicit:true,restored:true,
  })
})
