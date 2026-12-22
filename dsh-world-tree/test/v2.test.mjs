/**
 * v2 单测：原文 kind / 备注 / 库重命名删除 / source 读法。
 * 运行：node test/v2.test.mjs
 */
import { mkdtempSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as core from '../lib/core.js'

let failures = 0
function ok(label, cond, detail) {
  if (cond) console.log('  ok   ' + label)
  else { failures += 1; console.log('  FAIL ' + label + (detail === undefined ? '' : ' — ' + detail)) }
}

const root = mkdtempSync(join(tmpdir(), 'world-tree-v2-'))
try {
  core.ensureRoot(root)

  console.log('\n[v2-1] 原文 kind 写入 / 读取')
  const long = '第一段：这是很长的原文开头。\n\n第二段：中间有一段对话。\n\n## 标题不会切碎原文\n\n第三段：结尾。'
  const w = core.writeDoc(root, 'default', {
    path: '原文/第三十章 公主、骑士与白狼.md',
    title: '第三十章 公主、骑士与白狼',
    content: long,
    kind: 'source',
    userNote: '用户说这是原稿。',
    aiNote: '按顺序读，不要拆。',
  })
  ok('write source ok', w.ok === true, JSON.stringify(w))
  const dr = core.readDoc(root, 'default', '原文/第三十章 公主、骑士与白狼.md')
  ok('kind source', dr.front.kind === 'source')
  ok('userNote kept', dr.front.userNote === '用户说这是原稿。')
  ok('aiNote kept', dr.front.aiNote === '按顺序读，不要拆。')
  ok('body is original (byte-same)', dr.body === long)
  ok('listDocs kind', core.listDocs(root, 'default').some((d) => d.path.startsWith('原文/') && d.kind === 'source'))

  console.log('\n[v2-2] 原文检索出来是「原文」块、但整篇读是连续的')
  const hits = core.searchCards(root, 'default', '第三段')
  ok('hit found', hits.length > 0, JSON.stringify(hits.map((h) => h.cid)))
  ok('crumb 原文', hits[0].crumb === '原文', hits[0].crumb)
  const card = core.getCard(root, 'default', hits[0].cid)
  ok('getCard kind', card.kind === 'source', String(card.kind))

  console.log('\n[v2-3] 词条仍旧按标题切')
  core.writeDoc(root, 'default', { path: '角色/某人.md', title: '某人', content: '# 甲\n\n内容甲\n\n# 乙\n\n内容乙' })
  const entryLists = core.listDocs(root, 'default').filter((d) => d.path === '角色/某人.md')
  ok('entry kind default', entryLists[0].kind === 'entry')
  const entryCards = core.getCardsByDoc(root, 'default', '角色/某人.md')
  ok('entry split by headings', entryCards.length >= 2)

  console.log('\n[v2-4] saveDoc 传 kind/userNote 能保存')
  const now = core.readDoc(root, 'default', '原文/第三十章 公主、骑士与白狼.md')
  const saved = core.saveDoc(root, 'default', '原文/第三十章 公主、骑士与白狼.md', {
    title: now.front.title, body: now.body, kind: 'source', userNote: '改备注', aiNote: '改备注2', mtimeMs: now.mtimeMs,
  })
  ok('save ok', saved.ok === true, JSON.stringify(saved))
  const after = core.readDoc(root, 'default', '原文/第三十章 公主、骑士与白狼.md')
  ok('userNote updated', after.front.userNote === '改备注')
  ok('kind still source', after.front.kind === 'source')
  ok('body preserved', after.body === now.body)

  console.log('\n[v2-5] 库改名 / 删除')
  const kb2 = core.addKb(root, '旧名字', '旧说明')
  ok('renameKb', core.renameKb(root, kb2.id, { name: '新名字', description: '新说明' }).ok === true)
  ok('renamed persisted', core.findKb(root, kb2.id).name === '新名字')
  core.writeDoc(root, kb2.id, { path: 'a.md', title: 'A', content: '内容' })
  const del = core.deleteKb(root, kb2.id)
  ok('deleteKb ok', del.ok === true, JSON.stringify(del))
  ok('kb removed from registry', core.findKb(root, kb2.id) === undefined)
  ok('store deleted', !existsSync(join(root, 'store', kb2.id)))
  ok('history deleted', !existsSync(join(root, 'history', kb2.id)))
  ok('index deleted', !existsSync(core.kbIndexFile(root, kb2.id)))
  ok('no graveyard kept', !existsSync(join(root, 'history', 'deleted')))
  ok('last kb cannot be deleted', core.deleteKb(root, 'default').code === 'last_kb')
} finally {
  rmSync(root, { recursive: true, force: true })
}

console.log(failures === 0 ? '\n全部通过\n' : '\n' + failures + ' 项失败\n')
if (failures > 0) process.exitCode = 1
