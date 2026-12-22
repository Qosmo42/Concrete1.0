import assert from 'node:assert/strict'
import { withEditor } from './browser.mjs'

function selection(i) {
  const { mount, newScoreXml, kinds, setup, save, press, all, undo } = qa
  const top = (name) => press('.studio-topbar button', name)
  mount(i, newScoreXml(kinds[i]))
  const disabled = ['复制', '粘贴', '删除'].every(
    (name) => document.querySelector('.studio-topbar [title="' + name + '"]').disabled,
  )
  setup(i, 'plain')
  top('复制')
  top('粘贴')
  const pasted = save().allNotes().length
  press('.score-note', 0)
  top('多选')
  press('.score-note', 1)
  const count = all('.score-note.multi-selected').length
  press('.score-note', 0)
  const reduced = all('.score-note.multi-selected').length
  press('.score-note', 0)
  top('删除')
  const deleted = save().allNotes().length
  undo()
  return { disabled, pasted, count, reduced, deleted, restored: save().allNotes().length }
}

function chords() {
  const { mount, setup, save, press, all, undo, tab, tool } = qa
  const top = (name) => press('.studio-topbar button', name)
  setup(0, 'plain')
  const doc = save()
  doc.setKey(1).execute()
  mount(0, doc.toXML())
  press('.score-note')
  top('设置')
  press('.sf-settings summary', '和弦与级数')
  const total = all('.chord-knowledge-list button').length
  const read = () => save().allNotes()[0].chordSymbol
  press('.chord-knowledge-list button', 'V7')
  const fifth = read()
  const rendered = all('.score-note .note-chord')[0]?.textContent
  press('.advanced-panel button', '和弦升半音')
  const shifted = read()
  undo()
  const restored = read()
  press('.sf-degrees button', 6)
  const seventh = read()
  top('设置')
  tab('和弦')
  press('button', '关闭和弦面板')
  tool('当前和弦')
  const reopened = all('.chord-panel-shell').length
  top('预览')
  const toggle = all('[title="和弦切换"]').length
  press('button', '和弦切换')
  const degree = all('.score-note .note-chord')[0]?.textContent
  setup(0, 'plain')
  top('预览')
  const useless = all('[title="和弦切换"],[title^="排列方式"]').length
  return { total, fifth, rendered, shifted, restored, seventh, reopened, toggle, degree, useless }
}

await withEditor(async ({ evaluate }) => {
  for (const i of [0, 3, 8, 10]) {
    const result = await evaluate('(' + selection + ')(' + i + ')')
    console.log(i, result)
    assert.deepEqual(result, { disabled: true, pasted: 2, count: 2, reduced: 1, deleted: 0, restored: 2 })
  }
  const result = await evaluate('(' + chords + ')()')
  console.log(result)
  assert.deepEqual(result, {
    total: 112,
    fifth: 'D7',
    rendered: 'D7',
    shifted: 'D#7',
    restored: 'D7',
    seventh: 'F#',
    reopened: 1,
    toggle: 1,
    degree: '7',
    useless: 0,
  })
})

function settings() {
  const { mount, newScoreXml, kinds, press, save, setup, all, flushSync, undo } = qa
  const open = (name) => {
    press('.studio-topbar button', '设置')
    press('.sf-settings summary', name)
  }
  const button = (name) => press('.advanced-panel button', name)
  mount(0, newScoreXml(kinds[0]))
  open('歌词行与分合')
  button('+ 添加一行')
  const added = save().score.lyricLineCount
  button('- 删除末行')
  const removed = save().score.lyricLineCount
  setup(0, 'plain')
  open('校对与量化')
  button('标黄选中音')
  const marked = save().allNotes()[0].uncertain && all('.score-note.uncertain').length === 1
  button('清除标黄')
  const clear = !save().allNotes()[0].uncertain
  const change = (selector, value) =>
    flushSync(() => {
      const el = document.querySelector(selector)
      el.value = value
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })
  change('#quant-grid', '0.5')
  button('应用量化')
  const quantized = save().allNotes()[0].type
  undo()
  const restored = save().allNotes()[0].type
  mount(4, newScoreXml(kinds[4]))
  open('旋律声部与定位')
  const source = document.querySelector('#melody-source')
  document.querySelector('#free-x').value = '136'
  button('应用自由旋律位置')
  const moved = save().partsList()[1].freePosition.x
  change('#melody-source', source.options[0].value)
  const switched = document.querySelector('#free-x').value
  const noSelf = all('.advanced-panel button').find((b) => b.textContent === '设为拓展旋律').disabled
  return { added, removed, marked, clear, quantized, restored, moved, switched, noSelf }
}
await withEditor(async ({ evaluate }) => {
  const result = await evaluate('(' + settings + ')()')
  console.log(result)
  assert.deepEqual(result, {
    added: 1,
    removed: 0,
    marked: true,
    clear: true,
    quantized: 'eighth',
    restored: '16th',
    moved: 136,
    switched: '40',
    noSelf: true,
  })
})

function chordCells() {
  const { mount, newScoreXml, kinds, press, save, all, tab } = qa
  const top = (name) => press('.studio-topbar button', name)
  mount(2, newScoreXml(kinds[2]))
  tab('和弦')
  press('.chord-cell-hit', 1)
  top('设置')
  press('.sf-settings summary', '和弦与级数')
  press('.chord-knowledge-list button', 'IIm')
  const written = save()
    .allNotes()
    .findIndex((note) => note.chordMark?.quality === 'm')
  top('设置')
  top('多选')
  press('.chord-cell-hit', 0)
  press('.chord-cell-hit', 1)
  return { written, selected: all('.chord-cell-selected').length }
}
await withEditor(async ({ evaluate }) => {
  const result = await evaluate('(' + chordCells + ')()')
  console.log(result)
  assert.deepEqual(result, { written: 1, selected: 2 })
})
