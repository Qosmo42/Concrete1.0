import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

function inspect(i) {
  const { mount, kinds, tab, all, newScoreXml, press, setup, save } = qa
  const kind = kinds[i]
  mount(i, newScoreXml(kind))
  tab('音符')
  const inputs = all('.sfb-icons button').map((b) => b.title)
  const drawer = document.querySelector('.studio-drawer')
  const available = all('.editor-toolbar .tool-text').map((n) => n.textContent.trim())
  const rhythm = available.includes('节奏音符')
  const hasTab = !!drawer.querySelector('.tab-settings')
  const tuning = drawer.textContent.includes('调弦')
  const noOp = ['五线谱（高8度）', '六线谱拍号置于谱号后', '时值线', '大括号', '和弦谱独立拍号'].filter((name) =>
    drawer.textContent.includes(name),
  )
  const advanced = drawer.querySelector('.advanced-panel').textContent
  const skip = advanced.includes('切换当前小节和弦谱跳过')
  const groups = []
  let trill = false
  if (kind !== 'chord') {
    tab('记号')
    groups.push(...all('.studio-mark-group-tab').map((b) => b.innerText))
    press('.studio-mark-group-tab', '通用')
    trill = all('.studio-mark-items button').some((b) => b.title === '颤音')
  }
  let rhythmRoundTrip = null
  if (rhythm) {
    setup(i, 'tuple')
    qa.tool('节奏音符')
    const note = save().allNotes()[0]
    rhythmRoundTrip =
      note.kind === 'rhythm' && all('.note-degree')[0].textContent === 'X' && !all('.rhythm-panel').length
    qa.undo()
    rhythmRoundTrip &&= save().allNotes()[0].kind === 'note'
  }
  return { kind, trill, inputs, hasTab, tuning, noOp, skip, rhythm, rhythmRoundTrip, groups }
}
await withEditor(async ({ folder, evaluate, send }) => {
  const rows = []
  const generic = ['通用', '动态', '钢琴', '古筝', '二胡', '琵琶', '竹笛']
  const family = ['', '', '', '吉他', '吉他', '电吉他', '尤克里里', '贝斯', '', '钢琴', '鼓', '', '', '鼓', '手碟']
  for (let i = 0; i < 15; i++) {
    const row = await evaluate('(' + inspect + ')(' + i + ')')
    rows.push(row)
    writeFileSync(folder + '/availability.json', JSON.stringify(rows, null, 2))
    const expected = i === 2 ? [] : [0, 1, 8].includes(i) ? generic : ['通用', '动态', family[i]].filter(Boolean)
    assert.deepEqual(row.groups, expected, row.kind)
    assert.equal(row.hasTab, i >= 3 && i <= 7, row.kind)
    assert.equal(row.tuning, row.hasTab, row.kind)
    assert.equal(
      row.inputs.some((t) => t.startsWith('电脑键盘')),
      i < 10,
      row.kind,
    )
    assert.equal(row.trill, i !== 2 && (i < 10 || i === 14), row.kind)
    assert.equal(row.skip, false, row.kind)
    assert.equal(row.rhythm, i < 2, row.kind)
    if (row.rhythm) assert.ok(row.rhythmRoundTrip, row.kind)
    assert.deepEqual(row.noOp, [])
    if ([3, 9, 10, 13, 14].includes(i)) {
      await evaluate('document.fonts.ready.then(()=>true)')
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(folder + '/' + row.kind + '.png', Buffer.from(data, 'base64'))
    }
  }
  const legacy = await evaluate(`(()=>{
 const {mount,newScoreXml,ScoreDocument,save}=qa
 const doc=ScoreDocument.fromXML(newScoreXml('drum-kit'))
 const m=doc.measuresList()[0]
 const cmd=doc.insertNote(m.id,undefined,{step:'C',alter:0,octave:2,type:'quarter'})
 cmd.execute()
 doc.toggleOrnament(cmd.resultId,'pn6').execute()
 mount(10,doc.toXML())
 return save().allNotes()[0].ornaments
 })()`)
  assert.deepEqual(legacy, ['pn6'])
  const partViews = await evaluate(`(()=>{
    const {mount,newScoreXml,tab,press,all}=qa
    mount(4,newScoreXml("guitar-song"))
    const isTab=()=>!!document.querySelector(".tab-settings")
    press('.studio-topbar button','设置')
    document.querySelector('.part-panel').closest('details').open=true
    const before=isTab()
    press(".part-panel .part-tabs:first-child button",2)
    const melody=isTab()
    press(".part-panel .part-tabs:first-child button",0)
    return [before,melody,isTab()]
  })()`)
  assert.deepEqual(partViews, [true, false, true])
  const changes = await evaluate(`(()=>{
 const {mount,newScoreXml,tab,press,all,flushSync}=qa
 mount(0,newScoreXml('jianpu'))
 const select=(s,v)=>flushSync(()=>{const el=document.querySelector(s);el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))})
 const groups=()=>{tab('记号');return all('.studio-mark-group-tab').map(b=>b.innerText)}
 press('.studio-topbar button','设置')
 document.querySelector('.score-convert').closest('details').open=true
 select('.score-convert select','guitar-finger')
 press('.score-convert button')
 const guitar=groups()
 select('.tab-settings select','bass')
 const bass=groups()
 qa.undo()
 const restored=groups()
 qa.undo()
 return [guitar,bass,restored,groups()]
 })()`)
  assert.deepEqual(changes, [
    ['通用', '动态', '吉他'],
    ['通用', '动态', '贝斯'],
    ['通用', '动态', '吉他'],
    generic,
  ])
})
