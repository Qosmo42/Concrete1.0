import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'

function check() {
  const { kinds, newScoreXml, mount, tab, tool, save } = qa
  const failures = []
  let count = 0
  for (const [i, kind] of kinds.entries()) {
    mount(i, newScoreXml(kind))
    tab('音符')
    const available = qa.all('.editor-toolbar .tool-text').map((el) => el.textContent.trim())
    for (const label of [
      '附点',
      '连线',
      '前倚音',
      '后倚音',
      '延音',
      '降半音',
      '升半音',
      '升八度',
      '降八度',
      '取消连杠',
      '升调',
      '降调',
      '还原',
      '重升',
      '重降',
      '高八度',
      '低八度',
    ]) {
      if (!available.includes(label)) continue
      mount(i, newScoreXml(kind))
      tab('音符')
      const before = save().toXML()
      tool(label)
      count++
      const message = document.querySelector('.studio-status-toast')?.textContent
      if (!message?.startsWith('请先') || before !== save().toXML()) failures.push({ kind, label, message })
    }
  }
  return { count, failures }
}

await withEditor(async ({ evaluate }) => {
  const { count, failures } = await evaluate('(' + check + ')()')
  console.log(count, 'empty-selection actions')
  assert.deepEqual(failures, [])
  assert.equal(count, 142)
})
