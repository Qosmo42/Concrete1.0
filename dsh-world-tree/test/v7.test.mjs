/**
 * v7 回归：标签进 FTS（tags 也参与 kb_search）+ schema 2→3 自动重建索引。
 * 运行：node test/v7.test.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import * as core from '../lib/core.js'

let failures = 0
function ok(label, cond, detail) {
  if (cond) console.log('  ok   ' + label)
  else { failures += 1; console.log('  FAIL ' + label + (detail === undefined ? '' : ' — ' + detail)) }
}

const root = mkdtempSync(join(tmpdir(), 'world-tree-v7-'))
try {
  core.ensureRoot(root)

  console.log('\n[v7-1] 标签进 FTS')
  core.writeDoc(root, 'default', { path: '人物/甲.md', title: '甲', content: '正文里没有那个词。', tags: ['后记', '人物'] })
  const hits = core.searchCards(root, 'default', '后记')
  ok('纯标签词也能搜到', hits.length > 0 && hits.some((h) => h.title === '甲'), JSON.stringify(hits.map((h) => h.title)))
  const miss = core.searchCards(root, 'default', '不存在的标签词')
  ok('无关词仍搜不到', miss.length === 0)
  core.writeDoc(root, 'default', { path: '人物/乙.md', title: '乙', content: '正文里也没有那个词。', tags: ['人物'] })
  ok('没带该标签的不会被拉进来', core.searchCards(root, 'default', '后记').every((h) => h.title === '甲'))

  console.log('\n[v7-2] schema 版本 3；旧索引（user_version=2）自动重建')
  const file = core.kbIndexFile(root, 'default')
  let db = new DatabaseSync(file)
  const version = Number(db.prepare('PRAGMA user_version').get().user_version)
  ok('user_version = 3', version === 3, String(version))
  db.exec('PRAGMA user_version = 2')
  db.close()
  const after = core.searchCards(root, 'default', '后记')
  ok('旧版本库自动重建后仍能按标签搜到', after.some((h) => h.title === '甲'), JSON.stringify(after.map((h) => h.title)))
  db = new DatabaseSync(file)
  ok('重建后版本回到 3', Number(db.prepare('PRAGMA user_version').get().user_version) === 3)
  db.close()
} finally {
  rmSync(root, { recursive: true, force: true })
}

console.log(failures === 0 ? '\n全部通过\n' : `\n${failures} 项失败\n`)
if (failures > 0) process.exitCode = 1
