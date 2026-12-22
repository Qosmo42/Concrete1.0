/**
 * World Tree · 私有知识库 — 纯逻辑核心（无 DSH 依赖，可被 node 单测直接 import）。
 *
 * 真值永远是 ~/.dsh/knowledge/store/<kb>/ 下的 .md 文件；
 * SQLite 索引（FTS5 + 中文 bigram）随时可以重建。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

// ── 统计 ──────────────────────────────────────────────────────────────────

export const LIMITS = Object.freeze({
  chunkChars: 500,
  chunkOverlap: 80,
  snippetChars: 160,
  searchDefault: 5,
  searchMax: 10,
  readDefault: 4000,
  readMax: 60000,
  writeMaxChars: 200000,
})

// ── front-matter ─────────────────────────────────────────────────────────

function unquote(value) {
  const text = String(value ?? '').trim()
  if (text.length >= 2) {
    if (text.startsWith('"') && text.endsWith('"')) {
      try { return JSON.parse(text) } catch { return text.slice(1, -1) }
    }
  }
  return text
}

function parseScalar(raw) {
  const text = String(raw ?? '').trim()
  if (text === '') return ''
  if (text === 'true') return true
  if (text === 'false') return false
  return unquote(text)
}

function splitInlineList(inner) {
  const out = []
  let buffer = ''
  let quoted = false
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]
    if (ch === '"') { quoted = !quoted; buffer += ch; continue }
    if (ch === ',' && !quoted) { out.push(unquote(buffer)); buffer = ''; continue }
    buffer += ch
  }
  if (buffer.trim() !== '') out.push(unquote(buffer))
  return out.filter((entry) => entry !== '')
}

/**
 * 解析 YAML front-matter（只支持我们写的那一小撮：标量、行内数组、块数组）。
 * 解析失败不报错：当普通正文，title 用文件名。
 * @returns {{ data: Record<string, unknown>, body: string }}
 */
export function parseFrontmatter(text) {
  const source = String(text ?? '')
  const normalized = source.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n') && normalized !== '---') return { data: {}, body: source }
  const lines = normalized.split('\n')
  if (lines[0].trim() !== '---') return { data: {}, body: source }
  let end = -1
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') { end = i; break }
  }
  if (end < 0) return { data: {}, body: source }
  const data = {}
  let key = null
  for (let i = 1; i < end; i += 1) {
    const line = lines[i]
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    if (line.trimStart().startsWith('- ')) {
      if (key !== null) {
        if (!Array.isArray(data[key])) data[key] = []
        data[key].push(unquote(line.trimStart().slice(2)))
      }
      continue
    }
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
    if (match === null) continue
    key = match[1]
    const raw = match[2].trim()
    if (raw === '') data[key] = []
    else if (raw.startsWith('[') && raw.endsWith(']')) data[key] = splitInlineList(raw.slice(1, -1))
    else data[key] = parseScalar(raw)
  }
  for (const k of Object.keys(data)) {
    if (Array.isArray(data[k]) && data[k].length === 0) data[k] = ''
  }
  return { data, body: lines.slice(end + 1).join('\n').replace(/^\n+/, '') }
}

function yamlString(value) {
  const text = String(value ?? '')
  if (text === '') return '""'
  if (/^(true|false|null|\d+(\.\d+)?)$/i.test(text)) return JSON.stringify(text)
  if (/^[^\s:#\[\]{},&*!|>'"%@`-][^:#\n]*$/.test(text) && text.trim() === text) return text
  return JSON.stringify(text)
}

function yamlValue(value) {
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return `[${value.map((item) => JSON.stringify(String(item))).join(', ')}]`
  }
  if (typeof value === 'number') return String(value)
  return yamlString(value)
}

const FRONT_ORDER = ['title', 'kind', 'aliases', 'tags', 'summary', 'blocked', 'source', 'userNote', 'aiNote', 'updated']

/** @returns {string} 完整文档文本（front-matter + 正文） */
export function serializeFrontmatter(data, body) {
  const keys = FRONT_ORDER.filter((key) => data[key] !== undefined)
  const extra = Object.keys(data).filter((key) => !FRONT_ORDER.includes(key) && data[key] !== undefined)
  const lines = ['---']
  for (const key of [...keys, ...extra]) lines.push(`${key}: ${yamlValue(data[key])}`)
  lines.push('---', '')
  return `${lines.join('\n')}\n${String(body ?? '')}`
}

export function toList(value) {
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean)
  if (typeof value === 'string' && value.trim() !== '') return value.split(/[,，]/).map((entry) => entry.trim()).filter(Boolean)
  return []
}

export function toText(value) {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  if (Array.isArray(value)) return value.join(', ')
  return String(value)
}

// ── 中文 bigram ──────────────────────────────────────────────────────────

/**
 * 中文连续汉字切成相邻两字的 bigram；其他字母数字按词。
 * 已探针：FTS5 的 unicode61 把整串汉字当一个 token、trigram 又搜不了 2 字词 —— 所以必须自己切。
 */
export function bigramTokens(text) {
  const normalized = String(text ?? '').normalize('NFKC').toLowerCase()
  const out = []
  const re = /\p{Script=Han}+|[a-z0-9_]+/gu
  let match
  while ((match = re.exec(normalized)) !== null) {
    const run = match[0]
    if (/^\p{Script=Han}+$/u.test(run)) {
      if (run.length === 1) out.push(run)
      for (let i = 0; i < run.length - 1; i += 1) out.push(run.slice(i, i + 2))
    } else {
      out.push(run)
    }
  }
  return out
}

export function bigramText(text) {
  return bigramTokens(text).join(' ')
}

export function ftsQuery(tokens) {
  const unique = [...new Set(tokens)].slice(0, 48)
  if (unique.length === 0) return ''
  return unique.map((token) => `"${String(token).replace(/"/g, '""')}"`).join(' OR ')
}

// ── 切块 ─────────────────────────────────────────────────────────────────

function splitOversized(paragraph, max, overlap) {
  const out = []
  const step = Math.max(1, max - overlap)
  for (let start = 0; start < paragraph.length; start += step) {
    out.push(paragraph.slice(start, start + max))
    if (start + max >= paragraph.length) break
  }
  return out
}

function splitSectionText(text, max, overlap) {
  const paragraphs = String(text).split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
  if (paragraphs.length === 0) return []
  const chunks = []
  let buffer = ''
  for (const paragraph of paragraphs) {
    if (paragraph.length > max) {
      if (buffer !== '') { chunks.push(buffer); buffer = '' }
      for (const piece of splitOversized(paragraph, max, overlap)) chunks.push(piece)
      continue
    }
    const candidate = buffer === '' ? paragraph : `${buffer}\n\n${paragraph}`
    if (candidate.length <= max) { buffer = candidate; continue }
    if (buffer !== '') chunks.push(buffer)
    buffer = paragraph
  }
  if (buffer !== '') chunks.push(buffer)
  return chunks
}

/**
 * 把 markdown 正文切成「卡片」：按 # / ## / ### 标题分节，短节一张卡，长节按段落贪心拼到 ≤ max。
 * @returns {{ ord: number, crumb: string, heading: string, body: string }[]}
 */
export function chunkMarkdown(body, docTitle, options = {}) {
  const max = options.max ?? LIMITS.chunkChars
  const overlap = options.overlap ?? LIMITS.chunkOverlap
  const text = String(body ?? '').replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  const stack = []
  const sections = []
  let current = { crumb: '', heading: '', lines: [] }

  for (const line of lines) {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (match !== null) {
      sections.push(current)
      const level = match[1].length
      while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop()
      stack.push({ level, text: match[2].trim() })
      current = { crumb: stack.map((entry) => entry.text).join(' > '), heading: match[2].trim(), lines: [] }
    } else {
      current.lines.push(line)
    }
  }
  sections.push(current)

  const cards = []
  let ord = 0
  for (const section of sections) {
    const textOfSection = section.lines.join('\n').trim()
    if (textOfSection === '') continue
    const crumb = section.crumb === '' ? String(docTitle ?? '') : section.crumb
    const pieces = textOfSection.length <= max ? [textOfSection] : splitSectionText(textOfSection, max, overlap)
    for (const piece of pieces) {
      cards.push({
        ord,
        crumb,
        heading: section.heading === '' ? String(docTitle ?? '') : section.heading,
        body: piece,
      })
      ord += 1
    }
  }
  return cards
}

/**
 * 原文（kind: source）的切块：不看标题，按段落/长度切，只为检索而存在。
 * 读原文不走这些块 —— kb_read(doc) 会返回整篇连续原文。
 */
export function chunkSource(body, title, options = {}) {
  const max = options.max ?? LIMITS.chunkChars
  const overlap = options.overlap ?? LIMITS.chunkOverlap
  const text = String(body ?? '').replace(/\r\n/g, '\n').trim()
  if (text === '') return []
  const pieces = text.length <= max ? [text] : splitSectionText(text, max, overlap)
  return pieces.map((piece, ord) => ({ ord, crumb: '原文', heading: String(title ?? ''), body: piece }))
}

// ── 路径与目录 ────────────────────────────────────────────────────────────

export function knowledgePaths(root) {
  return {
    base: root,
    registry: join(root, 'kbs.json'),
    store: join(root, 'store'),
    index: join(root, 'index'),
    history: join(root, 'history'),
  }
}

export function kbStoreDir(root, kbId) {
  return join(root, 'store', kbId)
}

export function kbIndexFile(root, kbId) {
  return join(root, 'index', `${kbId}.sqlite`)
}

/** 把用户/模型给的相对路径规范化；拒绝绝对路径与 `..`。 */
export function normalizeRelPath(input) {
  let rel = String(input ?? '').trim().replace(/\\/g, '/')
  if (rel === '') return null
  if (rel.startsWith('/') || /^[A-Za-z]:/.test(rel)) return null
  rel = rel.replace(/^\.\//, '')
  const parts = rel.split('/').filter((part) => part !== '' && part !== '.')
  if (parts.length === 0) return null
  if (parts.some((part) => part === '..')) return null
  if (parts.some((part) => /[<>:"|?*\u0000-\u001f]/.test(part))) return null
  if (!/\.md$/i.test(parts[parts.length - 1])) parts[parts.length - 1] += '.md'
  return parts.join('/')
}

export function docFile(root, kbId, relPath) {
  return join(root, 'store', kbId, ...relPath.split('/'))
}

function walkMd(dir, prefix = '') {
  const out = []
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) out.push(...walkMd(join(dir, entry.name), rel))
    else if (entry.isFile() && /\.md$/i.test(entry.name)) out.push(rel)
  }
  return out
}

export function scanMarkdownFiles(root, kbId) {
  return walkMd(kbStoreDir(root, kbId)).sort()
}

// ── 库清单 ────────────────────────────────────────────────────────────────

function defaultRegistry() {
  return { schema: 1, kbs: [] }
}

export function readRegistry(root) {
  ensureDir(root)
  const paths = knowledgePaths(root)
  if (!existsSync(paths.registry)) return defaultRegistry()
  try {
    const parsed = JSON.parse(readFileSync(paths.registry, 'utf8'))
    if (parsed !== null && typeof parsed === 'object' && Array.isArray(parsed.kbs)) return parsed
  } catch {
    /* 坏了就当空 */
  }
  return defaultRegistry()
}

export function writeRegistry(root, registry) {
  ensureDir(root)
  const file = knowledgePaths(root).registry
  const tmp = `${file}.tmp`
  writeFileSync(tmp, `${JSON.stringify(registry, null, 2)}\n`, 'utf8')
  renameSync(tmp, file)
}

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true })
}

/** 第一次用：建默认库并把必需目录都建起来。 */
export function ensureRoot(root) {
  const paths = knowledgePaths(root)
  ensureDir(root)
  ensureDir(paths.store)
  ensureDir(paths.index)
  ensureDir(paths.history)
  let registry = readRegistry(root)
  if (registry.kbs.length === 0) {
    registry = { schema: 1, kbs: [{ id: 'default', name: '知识库', description: '默认知识库', createdAt: new Date().toISOString() }] }
    writeRegistry(root, registry)
  }
  for (const kb of registry.kbs) ensureDir(kbStoreDir(root, kb.id))
  return registry
}

export function newKbId() {
  return `kb-${randomUUID().slice(0, 8)}`
}

export function addKb(root, name, description = '') {
  const registry = ensureRoot(root)
  const id = newKbId()
  const record = { id, name: String(name).trim() || id, description: String(description ?? '').trim(), createdAt: new Date().toISOString() }
  registry.kbs.push(record)
  writeRegistry(root, registry)
  ensureDir(kbStoreDir(root, id))
  return record
}

export function findKb(root, requested) {
  const registry = ensureRoot(root)
  if (requested === undefined || requested === null || String(requested).trim() === '') {
    return registry.kbs.find((kb) => kb.id === 'default') ?? registry.kbs[0]
  }
  const key = String(requested).trim().toLowerCase()
  return registry.kbs.find((kb) => kb.id.toLowerCase() === key || kb.name.toLowerCase() === key)
}

/** 重命名 / 改说明。 */
export function renameKb(root, kbId, patch = {}) {
  const registry = ensureRoot(root)
  const record = registry.kbs.find((entry) => entry.id === kbId)
  if (record === undefined) return { ok: false, code: 'no_such_kb' }
  if (patch.name !== undefined) {
    const name = String(patch.name).trim()
    if (name === '') return { ok: false, code: 'bad_name' }
    record.name = name
  }
  if (patch.description !== undefined) record.description = String(patch.description ?? '')
  writeRegistry(root, registry)
  return { ok: true, kb: record }
}

/**
 * 删除一个库：从清单里去掉，并彻底删掉 store / history / index（不可恢复）。
 * 最后一个库不允许删。
 */
export function deleteKb(root, kbId) {
  const registry = ensureRoot(root)
  if (registry.kbs.length <= 1) return { ok: false, code: 'last_kb' }
  const index = registry.kbs.findIndex((entry) => entry.id === kbId)
  if (index < 0) return { ok: false, code: 'no_such_kb' }
  const record = registry.kbs[index]
  registry.kbs.splice(index, 1)
  writeRegistry(root, registry)
  // 彻底删除：库目录、旧版、索引都不留。
  rmSync(kbStoreDir(root, kbId), { recursive: true, force: true })
  rmSync(join(root, 'history', kbId), { recursive: true, force: true })
  rmSync(kbIndexFile(root, kbId), { force: true })
  return { ok: true, deleted: record.id }
}

// ── SQLite 索引 ───────────────────────────────────────────────────────────

const SCHEMA = `
CREATE TABLE IF NOT EXISTS docs(
  path TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  mtime TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT '',
  updated TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  aliases TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  card_count INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'entry'
);
CREATE TABLE IF NOT EXISTS cards(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cid TEXT NOT NULL UNIQUE,
  path TEXT NOT NULL,
  ord INTEGER NOT NULL,
  crumb TEXT NOT NULL DEFAULT '',
  heading TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  chars INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS cards_path ON cards(path);
CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts USING fts5(bigram, title, alias, summary);
`

const SCHEMA_VERSION = 3

function openDb(root, kbId) {
  ensureDir(knowledgePaths(root).index)
  const file = kbIndexFile(root, kbId)
  let db = new DatabaseSync(file)
  let version = 0
  try { version = Number(db.prepare('PRAGMA user_version').get().user_version ?? 0) } catch { version = 0 }
  if (version < SCHEMA_VERSION) {
    // 索引是可弃的：schema 变了就整个丢掉重建（真值永远在 md 里）。
    try {
      db.exec('DROP TABLE IF EXISTS cards_fts; DROP TABLE IF EXISTS cards; DROP TABLE IF EXISTS docs;')
      db.exec(SCHEMA)
      db.exec('PRAGMA user_version = ' + SCHEMA_VERSION)
    } finally { db.close() }
    reindexKb(root, kbId)
    db = new DatabaseSync(file)
  }
  return db
}

// 同一 db 连接内复用 prepared statement（reindex 时每个文档都要用这几条）。
const statementCache = new WeakMap()
function stmt(db, sql) {
  let map = statementCache.get(db)
  if (map === undefined) { map = new Map(); statementCache.set(db, map) }
  let statement = map.get(sql)
  if (statement === undefined) { statement = db.prepare(sql); map.set(sql, statement) }
  return statement
}

/** 包一层 BEGIN/COMMIT；失败 ROLLBACK。之前 14k 条语句全是自动提交，逐条 fsync。 */
function withTransaction(db, fn) {
  db.exec('BEGIN')
  try {
    const value = fn()
    db.exec('COMMIT')
    return value
  } catch (error) {
    try { db.exec('ROLLBACK') } catch { /* ignore */ }
    throw error
  }
}

function deleteCardsFor(db, relPath) {
  const rows = stmt(db, 'SELECT id FROM cards WHERE path = ?').all(relPath)
  const delFts = stmt(db, 'DELETE FROM cards_fts WHERE rowid = ?')
  const delCard = stmt(db, 'DELETE FROM cards WHERE id = ?')
  for (const row of rows) {
    delFts.run(row.id)
    delCard.run(row.id)
  }
}

function indexDocInto(db, root, kbId, relPath) {
  const file = docFile(root, kbId, relPath)
  deleteCardsFor(db, relPath)
  let stats
  try { stats = statSync(file) } catch {
    stmt(db, 'DELETE FROM docs WHERE path = ?').run(relPath)
    return { cards: 0, missing: true }
  }
  const text = readFileSync(file, 'utf8')
  const { data, body } = parseFrontmatter(text)
  const title = toText(data.title).trim() || basename(relPath).replace(/\.md$/i, '')
  const aliases = toList(data.aliases)
  const tags = toList(data.tags)
  const summary = toText(data.summary)
  const blocked = data.blocked === true || data.blocked === 'true'
  const source = toText(data.source)
  const updated = toText(data.updated)
  const kind = data.kind === 'source' ? 'source' : 'entry'
  const userNote = toText(data.userNote)
  const aiNote = toText(data.aiNote)

  stmt(db, `INSERT INTO docs(path,title,mtime,size,blocked,source,updated,tags,aliases,summary,card_count,kind)
    VALUES(?,?,?,?,?,?,?,?,?,?,0,?)
    ON CONFLICT(path) DO UPDATE SET title=excluded.title, mtime=excluded.mtime, size=excluded.size,
      blocked=excluded.blocked, source=excluded.source, updated=excluded.updated, tags=excluded.tags,
      aliases=excluded.aliases, summary=excluded.summary, kind=excluded.kind`).run(
    relPath, title, String(stats.mtimeMs), stats.size, blocked ? 1 : 0, source, updated,
    tags.join(','), aliases.join(','), summary, kind,
  )

  let cards = 0
  if (!blocked) {
    const chunks = kind === 'source' ? chunkSource(body, title) : chunkMarkdown(body, title)
    const insCard = stmt(db, 'INSERT INTO cards(cid,path,ord,crumb,heading,body,chars) VALUES(?,?,?,?,?,?,?)')
    const insFts = stmt(db, 'INSERT INTO cards_fts(rowid, bigram, title, alias, summary) VALUES(?,?,?,?,?)')
    // 这些每个 chunk 都一样——以前在 4800 张卡片的循环里重复算。
    const aliasBigram = bigramText([...aliases, ...tags].join(' ')) // 别名 + 标签都进检索
    const summaryBigram = bigramText(kind === 'source' ? aiNote : summary)
    for (const chunk of chunks) {
      const cid = `${relPath}#${chunk.ord}`
      const result = insCard.run(cid, relPath, chunk.ord, chunk.crumb, chunk.heading, chunk.body, chunk.body.length)
      const rid = Number(result.lastInsertRowid)
      insFts.run(
        rid,
        bigramText(kind === 'source'
          ? `${title}\n${chunk.body}\n${userNote}\n${aiNote}`
          : `${chunk.heading}\n${chunk.body}`),
        bigramText(`${title} ${chunk.heading} ${chunk.crumb}`),
        aliasBigram,
        summaryBigram,
      )
      cards += 1
    }
  }
  stmt(db, 'UPDATE docs SET card_count = ? WHERE path = ?').run(cards, relPath)
  return { cards, blocked }
}

export function indexDoc(root, kbId, relPath) {
  const db = openDb(root, kbId)
  try { return withTransaction(db, () => indexDocInto(db, root, kbId, relPath)) } finally { db.close() }
}

/** 全量重建一个库的索引（索引可以随时丢，真值在 md 文件里）。 */
export function reindexKb(root, kbId) {
  const started = Date.now()
  const db = openDb(root, kbId)
  let docs = 0
  let cards = 0
  try {
    withTransaction(db, () => {
      db.exec('DELETE FROM cards_fts; DELETE FROM cards; DELETE FROM docs;')
      for (const rel of scanMarkdownFiles(root, kbId)) {
        const outcome = indexDocInto(db, root, kbId, rel)
        docs += 1
        cards += outcome.cards ?? 0
      }
    })
  } finally {
    db.close()
  }
  return { docs, cards, ms: Date.now() - started }
}

export function indexExists(root, kbId) {
  return existsSync(kbIndexFile(root, kbId))
}

export function ensureIndex(root, kbId) {
  if (!indexExists(root, kbId)) reindexKb(root, kbId)
}

export function listDocs(root, kbId) {
  ensureIndex(root, kbId)
  const db = openDb(root, kbId)
  try {
    return db.prepare(`SELECT path,title,blocked,source,updated,tags,aliases,summary,card_count,size,mtime,kind
      FROM docs ORDER BY path`).all().map((row) => ({
      path: row.path,
      title: row.title,
      blocked: row.blocked === 1,
      source: row.source,
      updated: row.updated,
      tags: row.tags === '' ? [] : String(row.tags).split(','),
      aliases: row.aliases === '' ? [] : String(row.aliases).split(','),
      summary: row.summary,
      cardCount: Number(row.card_count),
      size: Number(row.size),
      mtime: Number(row.mtime),
      kind: row.kind === 'source' ? 'source' : 'entry',
    }))
  } finally {
    db.close()
  }
}

export function searchCards(root, kbId, query, limit = LIMITS.searchDefault) {
  const tokens = bigramTokens(query)
  if (tokens.length === 0) return []
  ensureIndex(root, kbId)
  const db = openDb(root, kbId)
  try {
    const safeLimit = Math.max(1, Math.min(Number.isFinite(limit) ? Math.floor(limit) : LIMITS.searchDefault, LIMITS.searchMax))
    const match = ftsQuery(tokens)
    const rows = db.prepare(`SELECT c.cid, c.path, c.ord, c.crumb, c.heading, c.body, c.chars,
        d.title, d.summary, d.updated, bm25(cards_fts, 1.0, 3.0, 2.5, 2.0) AS score
      FROM cards_fts
      JOIN cards c ON c.id = cards_fts.rowid
      JOIN docs d ON d.path = c.path
      WHERE cards_fts MATCH ? AND d.blocked = 0
      ORDER BY score LIMIT ?`).all(match, safeLimit)
    return rows.map((row) => ({
      cid: row.cid, path: row.path, ord: Number(row.ord), crumb: row.crumb, heading: row.heading,
      body: row.body, chars: Number(row.chars), title: row.title, summary: row.summary,
      updated: row.updated, score: Number(row.score),
    }))
  } finally {
    db.close()
  }
}

export function getCard(root, kbId, cid) {
  const db = openDb(root, kbId)
  try {
    const row = db.prepare(`SELECT c.cid, c.path, c.ord, c.crumb, c.heading, c.body, c.chars,
        d.title, d.summary, d.updated, d.blocked, d.source, d.kind
      FROM cards c JOIN docs d ON d.path = c.path WHERE c.cid = ?`).get(cid)
    return row === undefined ? undefined : {
      cid: row.cid, path: row.path, ord: Number(row.ord), crumb: row.crumb, heading: row.heading,
      body: row.body, title: row.title, summary: row.summary, updated: row.updated,
      blocked: row.blocked === 1, source: row.source, kind: row.kind === 'source' ? 'source' : 'entry',
    }
  } finally {
    db.close()
  }
}

function escapeLike(text) {
  return String(text).replace(/[\\%_]/g, '\\$&')
}

export function getCardsByDoc(root, kbId, relPath, section = '') {
  const db = openDb(root, kbId)
  try {
    const needle = section.trim()
    // % 和 _ 是 LIKE 的通配符——章节名里真有「100%」这样的字时不能让它匹配所有块。
    const rows = needle === ''
      ? db.prepare('SELECT cid,ord,crumb,heading,body,chars FROM cards WHERE path = ? ORDER BY ord').all(relPath)
      : db.prepare(`SELECT cid,ord,crumb,heading,body,chars FROM cards WHERE path = ? AND (crumb LIKE ? ESCAPE '\\' OR heading LIKE ? ESCAPE '\\') ORDER BY ord`)
        .all(relPath, `%${escapeLike(needle)}%`, `%${escapeLike(needle)}%`)
    return rows.map((row) => ({ cid: row.cid, ord: Number(row.ord), crumb: row.crumb, heading: row.heading, body: row.body, chars: Number(row.chars) }))
  } finally {
    db.close()
  }
}

// ── 读 / 写文档 ───────────────────────────────────────────────────────────

export function readDoc(root, kbId, relPath) {
  const file = docFile(root, kbId, relPath)
  let stats
  try { stats = statSync(file) } catch { return undefined }
  const raw = readFileSync(file, 'utf8')
  const { data, body } = parseFrontmatter(raw)
  return {
    path: relPath,
    raw,
    body,
    front: {
      title: toText(data.title),
      aliases: toList(data.aliases),
      tags: toList(data.tags),
      summary: toText(data.summary),
      blocked: data.blocked === true || data.blocked === 'true',
      source: toText(data.source),
      updated: toText(data.updated),
      kind: data.kind === 'source' ? 'source' : 'entry',
      userNote: toText(data.userNote),
      aiNote: toText(data.aiNote),
    },
    mtimeMs: stats.mtimeMs,
    size: stats.size,
  }
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function historyDirFor(root, kbId, relPath) {
  return join(root, 'history', kbId, ...relPath.split('/').map((part, index, all) => (index === all.length - 1 ? part.replace(/\.md$/i, '') : part)))
}

function keepHistory(root, kbId, relPath, raw) {
  const dir = historyDirFor(root, kbId, relPath)
  ensureDir(dir)
  writeFileSync(join(dir, `${stamp()}.md`), raw, 'utf8')
}

export function today() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * kb_write 的落地：新建或更新一条（保留旧版）。
 * @returns {{ ok: true, path: string, created: boolean, cards: number } | { ok: false, code: string, error?: string }}
 */
export function writeDoc(root, kbId, input) {
  const rel = normalizeRelPath(input.path)
  if (rel === null) return { ok: false, code: 'invalid_path', error: 'path 必须是库内相对路径（不能以 / 开头，不能有 ..）' }
  const file = docFile(root, kbId, rel)
  const exists = existsSync(file)
  if (exists && input.mode === 'create') return { ok: false, code: 'exists', error: `已存在：${rel}` }
  const content = String(input.content ?? '')
  if (content.length > LIMITS.writeMaxChars) return { ok: false, code: 'too_large', error: 'content 太长' }

  let previous = { data: {}, body: '' }
  let previousRaw
  if (exists) {
    previousRaw = readFileSync(file, 'utf8')
    previous = parseFrontmatter(previousRaw)
  }
  const oldList = (value) => (Array.isArray(value) ? value.map(String) : typeof value === 'string' && value !== '' ? value.split(',').map((s) => s.trim()) : [])

  const front = {
    title: input.title !== undefined && String(input.title).trim() !== ''
      ? String(input.title).trim()
      : (toText(previous.data.title).trim() || basename(rel).replace(/\.md$/i, '')),
    aliases: input.aliases !== undefined ? toList(input.aliases) : oldList(previous.data.aliases),
    tags: input.tags !== undefined ? toList(input.tags) : oldList(previous.data.tags),
    summary: input.summary !== undefined ? String(input.summary) : toText(previous.data.summary),
    // 没给 kind 时：旧的 source 保持；放在 原文/ 下的也当 source（模型常常只记得放对目录）。
    kind: input.kind === 'source' || input.kind === 'entry'
      ? input.kind
      : ((previous.data.kind === 'source' || /^原文\//.test(rel)) ? 'source' : 'entry'),
    userNote: input.userNote !== undefined ? String(input.userNote) : toText(previous.data.userNote),
    aiNote: input.aiNote !== undefined ? String(input.aiNote) : toText(previous.data.aiNote),
    blocked: previous.data.blocked === true || previous.data.blocked === 'true',
    source: input.source !== undefined && String(input.source).trim() !== ''
      ? String(input.source).trim()
      : (toText(previous.data.source) || 'ai'),
    updated: today(),
  }
  const text = serializeFrontmatter(front, content)
  ensureDir(dirname(file))
  if (exists && previousRaw !== undefined) keepHistory(root, kbId, rel, previousRaw)
  writeFileSync(file, text, 'utf8')
  const outcome = indexDoc(root, kbId, rel)
  return { ok: true, path: rel, created: !exists, cards: outcome.cards ?? 0 }
}

/** 设置页编辑保存：mtimeMs 变了 → conflict，不覆盖。 */
export function saveDoc(root, kbId, relPath, input) {
  const rel = normalizeRelPath(relPath)
  if (rel === null) return { ok: false, code: 'invalid_path' }
  const file = docFile(root, kbId, rel)
  let stats
  try { stats = statSync(file) } catch { return { ok: false, code: 'missing' } }
  if (input.mtimeMs !== undefined && Math.abs(stats.mtimeMs - Number(input.mtimeMs)) > 1) {
    return { ok: false, code: 'conflict', mtimeMs: stats.mtimeMs }
  }
  const raw = readFileSync(file, 'utf8')
  const { data } = parseFrontmatter(raw)
  const front = {
    title: String(input.title ?? toText(data.title)).trim() || basename(rel).replace(/\.md$/i, ''),
    aliases: input.aliases !== undefined ? toList(input.aliases) : toList(data.aliases),
    tags: input.tags !== undefined ? toList(input.tags) : toList(data.tags),
    summary: String(input.summary ?? toText(data.summary)),
    kind: input.kind === 'source' || input.kind === 'entry'
      ? input.kind
      : (data.kind === 'source' ? 'source' : 'entry'),
    userNote: input.userNote !== undefined ? String(input.userNote) : toText(data.userNote),
    aiNote: input.aiNote !== undefined ? String(input.aiNote) : toText(data.aiNote),
    blocked: input.blocked !== undefined ? input.blocked === true : (data.blocked === true || data.blocked === 'true'),
    source: input.source !== undefined ? String(input.source) : toText(data.source),
    updated: today(),
  }
  keepHistory(root, kbId, rel, raw)
  writeFileSync(file, serializeFrontmatter(front, String(input.body ?? '')), 'utf8')
  indexDoc(root, kbId, rel)
  return { ok: true, mtimeMs: statSync(file).mtimeMs }
}

export function setBlocked(root, kbId, relPath, blocked) {
  const file = docFile(root, kbId, relPath)
  let raw
  try { raw = readFileSync(file, 'utf8') } catch { return { ok: false, code: 'missing' } }
  const { data, body } = parseFrontmatter(raw)
  data.blocked = blocked === true
  if (toText(data.updated) === '') data.updated = today()
  writeFileSync(file, serializeFrontmatter(data, body), 'utf8')
  indexDoc(root, kbId, relPath)
  return { ok: true }
}

export function deleteDoc(root, kbId, relPath) {
  const file = docFile(root, kbId, relPath)
  if (!existsSync(file)) return { ok: false, code: 'missing' }
  // 彻底删除：当前文件、它的旧版、索引里的行，一样不留。
  rmSync(file, { force: true })
  rmSync(historyDirFor(root, kbId, relPath), { recursive: true, force: true })
  const db = openDb(root, kbId)
  try {
    withTransaction(db, () => {
      deleteCardsFor(db, relPath)
      stmt(db, 'DELETE FROM docs WHERE path = ?').run(relPath)
    })
  } finally { db.close() }
  return { ok: true }
}

/**
 * 批量删除（设置页多选）。语义同 deleteDoc：文件 + 旧版 + 索引行一起删。
 * 差别只是整个过程共用一次 db 连接，不再每条 deleteDoc 各开一次库。
 * @returns {{ deleted: number, failed: number }}
 */
export function deleteDocs(root, kbId, relPaths) {
  const raw = Array.isArray(relPaths) ? relPaths : []
  const rels = []
  let failed = 0
  for (const item of raw) {
    const rel = normalizeRelPath(item)
    if (rel === null) { failed += 1; continue }
    rels.push(rel)
  }
  let deleted = 0
  if (rels.length === 0) return { deleted, failed }

  let db
  try { db = openDb(root, kbId) } catch { return { deleted, failed: failed + rels.length } }
  try {
    const delDoc = stmt(db, 'DELETE FROM docs WHERE path = ?')
    withTransaction(db, () => {
      for (const rel of new Set(rels)) {
        const file = docFile(root, kbId, rel)
        if (!existsSync(file)) { failed += 1; continue }
        rmSync(file, { force: true })
        rmSync(historyDirFor(root, kbId, rel), { recursive: true, force: true })
        deleteCardsFor(db, rel)
        delDoc.run(rel)
        deleted += 1
      }
    })
  } finally { db.close() }
  return { deleted, failed }
}

export function newDoc(root, kbId, relPath, title, kind = 'entry') {
  const rel = normalizeRelPath(relPath)
  if (rel === null) return { ok: false, code: 'invalid_path' }
  const file = docFile(root, kbId, rel)
  if (existsSync(file)) return { ok: false, code: 'exists' }
  const text = serializeFrontmatter({
    title: String(title ?? '').trim() || basename(rel).replace(/\.md$/i, ''),
    kind: kind === 'source' ? 'source' : 'entry',
    aliases: [], tags: [], summary: '', blocked: false, source: 'user', updated: today(),
    userNote: '', aiNote: '',
  }, '')
  ensureDir(dirname(file))
  writeFileSync(file, text, 'utf8')
  indexDoc(root, kbId, rel)
  return { ok: true, path: rel }
}

// ── 小工具 ────────────────────────────────────────────────────────────────

/** 在正文里取一段含命中词的片段（给 kb_search 的返回用）。 */
export function makeSnippet(body, tokens, maxChars = LIMITS.snippetChars) {
  const text = String(body ?? '').replace(/\s+/g, ' ').trim()
  if (text.length <= maxChars) return text
  const lower = text.toLowerCase()
  let at = -1
  for (const token of tokens) {
    if (token.length < 2) continue
    const index = lower.indexOf(String(token).toLowerCase())
    if (index >= 0) { at = index; break }
  }
  if (at < 0) return `${text.slice(0, maxChars)}…`
  const start = Math.max(0, at - Math.floor(maxChars / 3))
  const end = Math.min(text.length, start + maxChars)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

export function stats(root, kbId) {
  ensureIndex(root, kbId)
  const db = openDb(root, kbId)
  try {
    const row = stmt(db, `SELECT (SELECT count(*) FROM docs) AS docs,
      (SELECT count(*) FROM cards) AS cards,
      (SELECT count(*) FROM docs WHERE blocked = 1) AS blocked`).get()
    return { docs: Number(row.docs), cards: Number(row.cards), blocked: Number(row.blocked) }
  } finally { db.close() }
}


// ── 会话级状态：本对话开关 / 下一答搜索 / 引用 ───────────────────────────

export function sessionStatesFile(root) {
  return join(root, 'sessions.json')
}

export function readSessionStates(root) {
  try {
    const parsed = JSON.parse(readFileSync(sessionStatesFile(root), 'utf8'))
    if (parsed !== null && typeof parsed === 'object') return parsed
  } catch { /* 没有就空 */ }
  return {}
}

export function writeSessionStates(root, all) {
  const file = sessionStatesFile(root)
  writeFileSync(file + '.tmp', JSON.stringify(all, null, 2), 'utf8')
  renameSync(file + '.tmp', file)
}

export function readSessionState(root, sessionId) {
  const raw = readSessionStates(root)[sessionId]
  return {
    enabled: raw?.enabled === true,
    pending: raw?.pending === true,
    citations: Array.isArray(raw?.citations) ? raw.citations : [],
    // 本对话的搜索范围：库 id 列表；空 = 所有库。
    kbScope: Array.isArray(raw?.kbScope) ? raw.kbScope.filter((id) => typeof id === 'string' && id !== '') : [],
  }
}

export function writeSessionState(root, sessionId, patch) {
  const all = readSessionStates(root)
  const current = readSessionState(root, sessionId)
  const next = { ...current, ...patch }
  // 空状态不留记录：sessions.json 以前只增不减，关掉的对话会永远躺在里面。
  const empty = next.enabled !== true && next.pending !== true && (!Array.isArray(next.citations) || next.citations.length === 0)
    && (!Array.isArray(next.kbScope) || next.kbScope.length === 0)
  if (empty) delete all[sessionId]
  else all[sessionId] = next
  writeSessionStates(root, all)
  return next
}
