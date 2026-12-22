import { compare } from './baseline.mjs'
import { withEditor } from './browser.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const plan = JSON.parse(readFileSync(new URL('tools.json', import.meta.url))).filter(
  (entry) => entry[3] !== '节奏音符',
)
function probe(i, entries, blank) {
  const { ScoreDocument, newScoreXml, kinds, all, save, setup, tab, press, mount, flushSync } = qa
  const result = []
  for (const [, id, section, name, rank] of entries) {
    const row = { i, id, section, name, blank }
    result.push(row)
    try {
      if (blank) mount(i, newScoreXml(kinds[i]))
      else if (section === '和弦' || section === '着色') {
        const d = ScoreDocument.fromXML(newScoreXml(kinds[i]))
        let n = d.allNotes()[0]
        if (i !== 2) {
          const c = d.insertNote(
            d.measuresList()[0].id,
            undefined,
            { step: 'C', octave: 4, alter: 0, type: 'quarter' },
            false,
            'note',
            1,
            i >= 3 && i <= 7 ? { fret: 0, string: 1 } : null,
          )
          c.execute()
          n = d.getNote(c.resultId)
        }
        d.setChordMark(n.id, { root: 'C', quality: '', bass: '' }).execute()
        if (section === '着色')
          d.setChordColor(d.measuresList()[0].id, name === '蓝色' ? '#ffb5ad' : '#a5cdff').execute()
        mount(i, d.toXML())
        press(i === 2 ? '.chord-cell-hit' : '.score-note')
      } else setup(i, name === '连线' ? 'connection' : i === 2 && section === '音符' ? 'tuple' : 'plain')
      tab(section)
      const matches = all('.editor-toolbar .tool-text').filter((e) => e.textContent.trim() === name)
      const button =
        section === '着色'
          ? all('.chord-color-tools button').find((e) => e.ariaLabel === name)
          : matches[+rank - 1]?.closest('button')
      if (!button) {
        row.state = '无同名按钮'
        continue
      }
      if (button.disabled) {
        row.state = '禁用'
        continue
      }
      if (name === '当前和弦') {
        row.state = '显示当前和弦'
        continue
      }
      row.activeBefore = button.classList.contains('active')
      const before = save().toXML()
      const ui = () => [
        document.body.innerText,
        [...document.querySelectorAll('button.active')].map((e) => e.innerText).join(','),
        all('input,textarea,select').length,
        document.querySelector('.score-canvas > svg')?.innerHTML.length,
      ]
      const a = ui()
      flushSync(() => button.click())
      const b = ui()
      row.message = document.querySelector('.studio-status-toast')?.innerText
      const after = save().toXML()
      row.state =
        before !== after ? '已写入' : JSON.stringify(a) !== JSON.stringify(b) ? '界面响应' : '未观测到变化'
      row.open = all('[role=dialog],.studio-popup,.popup-panel,.quick-input,.popup-body')
        .map((e) => e.textContent.slice(0, 55))
        .slice(0, 1)
    } catch (e) {
      row.state = '执行异常'
      row.error = e.message.slice(0, 85)
    }
  }
  return result
}
await withEditor(async ({ evaluate, folder }) => {
  const rows = []
  for (const i of [2, 0, 3, 8, 9, 10, 1, 4, 5, 6, 7, 11, 12, 13, 14]) {
    for (const blank of [false, true]) {
      const list = plan.filter((r) => r[0] === i)
      const a = await evaluate('(' + probe + ')(' + i + ',' + JSON.stringify(list) + ',' + blank + ')')
      rows.push(...a)
      writeFileSync(folder + '/tool-results.json', JSON.stringify(rows))
      console.log(i, blank, a.length, a.filter((x) => x.state === '执行异常').length)
    }
  }
  compare('tools', rows)
  if (rows.length !== 2 * plan.length || rows.some((x) => x.state === '执行异常')) throw Error('toolbar coverage')
})
