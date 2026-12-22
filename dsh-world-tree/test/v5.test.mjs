/**
 * v5 回归：kind 兜底 / 章节 LIKE 转义 / 批量删除 / 会话状态回收 / 引用拼块 / readMax。
 * 运行：node test/v5.test.mjs
 */
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as core from '../lib/core.js'
import { buildCitationText } from '../index.js'

let failures = 0
function ok(label, cond, detail) {
  if (cond) console.log('  ok   ' + label)
  else { failures += 1; console.log('  FAIL ' + label + (detail === undefined ? '' : ' — ' + detail)) }
}

const root = mkdtempSync(join(tmpdir(), 'world-tree-v5-'))
try {
  core.ensureRoot(root)

  console.log('\n[v5-1] kind 兜底：原文/ 下没写 kind 也当 source')
  let w = core.writeDoc(root, 'default', { path: '原文/第一章.md', title: '第一章', content: '原文第一段。\n\n原文第二段。' })
  ok('write ok', w.ok === true, JSON.stringify(w))
  ok('默认 source', core.readDoc(root, 'default', '原文/第一章.md').front.kind === 'source')
  ok('listDocs kind source', core.listDocs(root, 'default').find((d) => d.path === '原文/第一章.md').kind === 'source')
  const srcHits = core.searchCards(root, 'default', '原文第一段')
  ok('source 块 crumb 原文', srcHits.length > 0 && srcHits[0].crumb === '原文')
  core.writeDoc(root, 'default', { path: '人物/甲.md', title: '甲', content: '甲虫嗡鸣。' })
  ok('普通路径仍 entry', core.readDoc(root, 'default', '人物/甲.md').front.kind === 'entry')
  core.writeDoc(root, 'default', { path: '人物/乙.md', title: '乙', content: '乙。', kind: 'source' })
  ok('显式 source 生效', core.readDoc(root, 'default', '人物/乙.md').front.kind === 'source')
  core.writeDoc(root, 'default', { path: '人物/乙.md', title: '乙', content: '乙改。' })
  ok('更新省略 kind 保持 source', core.readDoc(root, 'default', '人物/乙.md').front.kind === 'source')

  console.log('\n[v5-2] getCardsByDoc 的 LIKE 通配符')
  core.writeDoc(root, 'default', { path: '测试/转义.md', title: '转义', content: '# 甲章\n\nAAA\n\n# 乙章\n\nBBB' })
  const all = core.getCardsByDoc(root, 'default', '测试/转义.md')
  ok('两张卡', all.length === 2, String(all.length))
  ok('% 不通配', core.getCardsByDoc(root, 'default', '测试/转义.md', '%').length === 0)
  ok('_ 不通配', core.getCardsByDoc(root, 'default', '测试/转义.md', '_').length === 0)
  ok('正常 section 仍可用', core.getCardsByDoc(root, 'default', '测试/转义.md', '甲章').length === 1)

  console.log('\n[v5-3] deleteDocs 批量删除')
  core.writeDoc(root, 'default', { path: '批量/a.md', title: 'a', content: '云雀归巢。' })
  core.writeDoc(root, 'default', { path: '批量/b.md', title: 'b', content: '铁马冰河。' })
  core.writeDoc(root, 'default', { path: '批量/c.md', title: 'c', content: '橘子汽水。' })
  core.writeDoc(root, 'default', { path: '批量/a.md', title: 'a', content: '云雀归巢（更新）。' })
  const hist = join(root, 'history', 'default', '批量', 'a')
  ok('history exists before', existsSync(hist))
  ok('删除前搜得到', core.searchCards(root, 'default', '云雀归巢').length > 0)
  const res = core.deleteDocs(root, 'default', ['批量/a.md', '批量/b.md', '批量/b.md', '批量/nope.md', '../evil'])
  ok('deleted=2', res.deleted === 2, JSON.stringify(res))
  ok('failed=2', res.failed === 2, JSON.stringify(res))
  const names = core.listDocs(root, 'default').map((d) => d.path)
  ok('c 还在', names.includes('批量/c.md'))
  ok('a/b 不在了', !names.includes('批量/a.md') && !names.includes('批量/b.md'))
  ok('history 一起删', !existsSync(hist))
  ok('索引里也没了', core.searchCards(root, 'default', '云雀归巢').length === 0)
  ok('空数组合法', core.deleteDocs(root, 'default', []).deleted === 0)

  console.log('\n[v5-4] 会话状态：清空后不再占 sessions.json')
  core.writeSessionState(root, 's-x', { enabled: true })
  ok('enabled 记下', Object.prototype.hasOwnProperty.call(core.readSessionStates(root), 's-x'))
  core.writeSessionState(root, 's-x', { enabled: false })
  ok('关掉后删记录', !Object.prototype.hasOwnProperty.call(core.readSessionStates(root), 's-x'))
  core.writeSessionState(root, 's-y', { citations: [{ kind: 'doc', kb: 'default', path: '人物/甲.md' }] })
  ok('有引用时保留', Object.prototype.hasOwnProperty.call(core.readSessionStates(root), 's-y'))
  core.writeSessionState(root, 's-y', { citations: [] })
  ok('引用清空后删记录', !Object.prototype.hasOwnProperty.call(core.readSessionStates(root), 's-y'))

  console.log('\n[v5-5] buildCitationText')
  const citeDoc = buildCitationText(root, [{ kind: 'doc', kb: 'default', path: '人物/甲.md' }])
  ok('条目引用含正文', citeDoc.includes('甲虫嗡鸣。') && citeDoc.includes('人物/甲.md'))
  const citeKb = buildCitationText(root, [{ kind: 'kb', kb: 'default' }])
  ok('整库引用含条目', citeKb.includes('甲虫嗡鸣。'))
  ok('整库引用含原文', citeKb.includes('原文第一段'))
  ok('缺的条目提示', buildCitationText(root, [{ kind: 'doc', kb: 'default', path: '不存在.md' }]).includes('已不存在'))
  ok('空的返回空串', buildCitationText(root, []) === '')

  console.log('\n[v5-6] blocked 的也照给引用 / 搜索不到')
  core.setBlocked(root, 'default', '人物/甲.md', true)
  ok('blocked 引用仍在', buildCitationText(root, [{ kind: 'doc', kb: 'default', path: '人物/甲.md' }]).includes('甲虫嗡鸣。'))
  ok('blocked 搜不到', core.searchCards(root, 'default', '甲虫嗡鸣').length === 0)
  core.setBlocked(root, 'default', '人物/甲.md', false)

  console.log('\n[v5-7] readMax 对齐 60000')
  ok('readMax 60000', core.LIMITS.readMax === 60000)
} finally {
  rmSync(root, { recursive: true, force: true })
}

console.log(failures === 0 ? '\n全部通过\n' : `\n${failures} 项失败\n`)
if (failures > 0) process.exitCode = 1
