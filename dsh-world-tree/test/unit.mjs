/**
 * World Tree 核心单测（真文件、真 SQLite，无 DSH）。
 * 运行：node test/unit.mjs
 */
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as core from '../lib/core.js'

let failures = 0
function ok(label, cond, detail) {
  if (cond) console.log(`  ok   ${label}`)
  else { failures += 1; console.log(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`) }
}

const root = mkdtempSync(join(tmpdir(), 'world-tree-test-'))
try {
  console.log('\n[1] front-matter roundtrip')
  const fm = core.serializeFrontmatter({ title: '沈砚', aliases: ['阿砚', '小砚'], tags: ['角色/沈砚'], summary: '一句话', blocked: true, source: 'user', updated: '2026-12-20' }, '## 性格\n\n嘴硬。')
  const parsed = core.parseFrontmatter(fm)
  ok('title', parsed.data.title === '沈砚', parsed.data.title)
  ok('aliases array', Array.isArray(parsed.data.aliases) && parsed.data.aliases.length === 2)
  ok('blocked bool', parsed.data.blocked === true)
  ok('body kept', parsed.body.includes('嘴硬。'))
  const noFm = core.parseFrontmatter('只是正文')
  ok('no frontmatter → empty data', Object.keys(noFm.data).length === 0 && noFm.body === '只是正文')

  console.log('\n[2] bigram')
  const tokens = core.bigramTokens('今天天气很好')
  ok('5 bigrams', tokens.join(',') === '今天,天天,天气,气很,很好', tokens.join(','))
  ok('mixed', core.bigramTokens('DeepSeek 搜索 v2').includes('deepseek') && core.bigramTokens('DeepSeek 搜索 v2').includes('搜索'))
  ok('empty', core.bigramTokens('   ').length === 0)
  ok('single Han', core.bigramTokens('雨').includes('雨'))

  console.log('\n[3] chunking')
  const short = core.chunkMarkdown('## 定义\n\n一个短词条。', '词条')
  ok('short → 1 card', short.length === 1, String(short.length))
  ok('crumb from heading', short[0].crumb === '定义')
  const long = core.chunkMarkdown('# 章\n\n' + '段一。'.repeat(120) + '\n\n' + '段二。'.repeat(120), '长文')
  ok('long → multiple cards', long.length > 1, String(long.length))
  ok('all under max-ish', long.every((card) => card.body.length <= core.LIMITS.chunkChars))
  const deep = core.chunkMarkdown('# A\n\n## B\n\n内容B\n\n### C\n\n内容C', '文档')
  ok('crumb hierarchy', deep.some((card) => card.crumb === 'A > B > C'), JSON.stringify(deep.map((c) => c.crumb)))
  const noHeading = core.chunkMarkdown('无标题的一段话。', '我的文档')
  ok('no heading → doc title crumb', noHeading[0].crumb === '我的文档')
  const huge = core.chunkMarkdown('X'.repeat(1200), '长段落')
  ok('oversized paragraph → multiple', huge.length >= 2, String(huge.length))

  console.log('\n[4] registry + write + index')
  core.ensureRoot(root)
  const reg = core.ensureRoot(root)
  ok('default kb exists', reg.kbs.length === 1 && reg.kbs[0].id === 'default', JSON.stringify(reg.kbs))
  const w1 = core.writeDoc(root, 'default', { path: '角色/沈砚', title: '沈砚', content: '## 性格\n\n沈家二少爷，怕冷，嘴硬。\n\n## 关系\n\n与林照是旧识。', summary: '沈家二少爷', aliases: ['阿砚', '小砚'], tags: ['角色/沈砚'] })
  ok('writeDoc ok', w1.ok === true, JSON.stringify(w1))
  ok('path gets .md', w1.path === '角色/沈砚.md')
  ok('file exists', existsSync(join(root, 'store', 'default', '角色', '沈砚.md')))
  const w2 = core.writeDoc(root, 'default', { path: '角色/沈砚.md', title: '沈砚', content: '## 性格\n\n沈家二少爷，怕冷，嘴硬。\n\n## 关系\n\n与林照是旧识；更新。' })
  ok('upsert ok (not created)', w2.ok === true && w2.created === false)
  const histDir = join(root, 'history', 'default', '角色', '沈砚')
  ok('history file exists after update', existsSync(histDir) && readdirSync(histDir).length >= 1)

  console.log('\n[5] search')
  const hits = core.searchCards(root, 'default', '怕冷')
  ok('2-char query hits', hits.length > 0, JSON.stringify(hits.map((h) => h.cid)))
  const aliasHits = core.searchCards(root, 'default', '阿砚')
  ok('alias query hits', aliasHits.length > 0)
  const miss = core.searchCards(root, 'default', '完全不存在的词')
  ok('miss empty', miss.length === 0)
  const limited = core.searchCards(root, 'default', '沈', 1)
  ok('limit respected', limited.length <= 1)

  console.log('\n[6] blocked')
  const blockResult = core.setBlocked(root, 'default', '角色/沈砚.md', true)
  ok('setBlocked ok', blockResult.ok === true)
  ok('blocked → no hits', core.searchCards(root, 'default', '怕冷').length === 0)
  const listed = core.listDocs(root, 'default')
  ok('listDocs still lists it', listed.some((d) => d.path === '角色/沈砚.md' && d.blocked === true))
  core.setBlocked(root, 'default', '角色/沈砚.md', false)
  ok('unblock → hits again', core.searchCards(root, 'default', '怕冷').length > 0)

  console.log('\n[7] path safety')
  ok('.. rejected', core.writeDoc(root, 'default', { path: '../../evil', content: 'x' }).code === 'invalid_path')
  ok('absolute rejected', core.writeDoc(root, 'default', { path: '/etc/passwd', content: 'x' }).code === 'invalid_path')
  ok('drive rejected', core.normalizeRelPath('C:/x.md') === null)
  ok('too large rejected', core.writeDoc(root, 'default', { path: 'big.md', content: 'x'.repeat(core.LIMITS.writeMaxChars + 1) }).code === 'too_large')

  console.log('\n[8] save conflict + reindex idempotent')
  const docNow = core.readDoc(root, 'default', '角色/沈砚.md')
  const stale = core.saveDoc(root, 'default', '角色/沈砚.md', { title: 'X', body: 'Y', mtimeMs: docNow.mtimeMs - 5000 })
  ok('stale mtime → conflict', stale.code === 'conflict', JSON.stringify(stale))
  const freshSave = core.saveDoc(root, 'default', '角色/沈砚.md', { title: '沈砚', body: '## 性格\n\n保存后的内容。', mtimeMs: docNow.mtimeMs })
  ok('fresh save ok', freshSave.ok === true, JSON.stringify(freshSave))
  const r1 = core.reindexKb(root, 'default')
  const r2 = core.reindexKb(root, 'default')
  ok('reindex idempotent', r1.cards === r2.cards && r1.docs === r2.docs, `${JSON.stringify(r1)} ${JSON.stringify(r2)}`)
  ok('after save searchable', core.searchCards(root, 'default', '保存后').length > 0)

  console.log('\n[9] delete + newdoc')
  const nd = core.newDoc(root, 'default', '新条目', '新条目')
  ok('newDoc ok', nd.ok === true)
  const del = core.deleteDoc(root, 'default', '新条目.md')
  ok('delete ok', del.ok === true && !existsSync(join(root, 'store', 'default', '新条目.md')))
  ok('deleted not in list', !core.listDocs(root, 'default').some((d) => d.path === '新条目.md'))

  console.log('\n[10] addKb + edit alias')
  const kb2 = core.addKb(root, '林间设定集', '测试')
  ok('addKb', kb2.id.startsWith('kb-'))
  core.writeDoc(root, kb2.id, { path: '事件/雪夜.md', title: '雪夜', content: '那一夜下了很大的雪。' })
  ok('search in second kb', core.searchCards(root, kb2.id, '雪夜').length > 0)
  ok('new kb listed', core.ensureRoot(root).kbs.length === 2)
} finally {
  rmSync(root, { recursive: true, force: true })
}

console.log(failures === 0 ? '\n全部通过\n' : `\n${failures} 项失败\n`)
if (failures > 0) process.exitCode = 1
