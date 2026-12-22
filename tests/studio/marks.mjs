import { compare } from './baseline.mjs'
import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

function checkGroup(i, group) {
  const { kinds, newScoreXml, ScoreDocument, mount, press, tab, all, save } = qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  let last
  for (const fret of [5, 7]) {
    const cmd = doc.insertNote(
      doc.measuresList()[0].id,
      last,
      { step: 'D', alter: 0, octave: i === 10 ? 2 : 4, type: 'quarter' },
      true,
      'note',
      1,
      i >= 3 && i <= 7 ? { string: 1, fret } : null,
    )
    cmd.execute()
    last = cmd.resultId
  }
  mount(i, doc.toXML())
  press('.score-note')
  tab('记号')
  const groups = '.studio-mark-group-tab'
  if (group === -1) return all(groups).map((e) => e.innerText)
  press(groups, group)
  const buttons = '.studio-mark-items button'
  const results = []
  for (const [index, button] of all(buttons).entries()) {
    const label = button.title
    const base = all('.score-note')[0].innerHTML
    press(buttons, index)
    const active = all(buttons)[index].classList.contains('active')
    const changed = all('.score-note')[0].innerHTML !== base
    const ids = save().allNotes()[0].ornaments
    const selector = '.note-ornament-wrap,[data-mark="' + ids[0] + '"]'
    const target = all(selector)[0]
    let styled = false
    if (target) {
      press(selector)
      const input = all('.ornament-menu input[type=color]')[0]
      if (input) {
        qa.flushSync(() => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '#176562')
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
        styled = save().allNotes()[0].ornamentStyles[ids[0]]?.color === '#176562'
      }
    }
    if (all('.ornament-menu-actions button').length) press('.ornament-menu-actions button', 2)
    else {
      press('.score-note')
      press(buttons, index)
    }
    const removed = save().allNotes()[0].ornaments.length === 0
    results.push({ label, index, ids, active, changed, styled, removed })
    if (!removed) break
    press('.score-note')
  }
  return results
}
await withEditor(async ({ folder, evaluate }) => {
  const kinds = await evaluate('qa.kinds')
  const result = []
  const groupFilter = process.argv[2]
  const check = (i, g) => evaluate('(' + checkGroup + ')(' + i + ',' + g + ')')
  for (const [i, kind] of kinds.entries()) {
    if (i === 2) continue
    const groups = await check(i, -1)
    for (const [g, group] of groups.entries()) {
      if (groupFilter && group !== groupFilter) continue
      const tests = await check(i, g)
      result.push(...tests.map((t) => ({ i, kind, group, ...t })))
      writeFileSync(join(folder, 'marks.json'), JSON.stringify(result))
    }
    console.log(kind, result.length, result.filter((t) => !t.active || !t.removed || t.ids.length !== 1).length)
  }
  if (groupFilter) assert.equal(new Set(result.map((t) => t.kind)).size, 14)
  else {
    assert.equal(result.length, 976)
    assert.equal(new Set(result.flatMap((t) => t.ids)).size, 232)
  }
  if (!groupFilter) compare('marks', result)
  assert.ok(result.every((t) => t.active && t.changed && t.styled && t.ids.length === 1 && t.removed))
})
