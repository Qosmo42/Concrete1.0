import { mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { chunkText, ftsQuery, rrf, splitSubqueries } from './chunk.mjs'
import { embedOne, embedTexts, embedderReady, warmEmbedder, vectorEnabled } from './embed.mjs'

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

const DEFAULT_DB = join(ROOT, 'data', 'rag.db')
const DEFAULT_SEED = join(ROOT, 'data', 'seed')
const DEFAULT_CACHE = join(ROOT, 'data', 'model-cache')

const SCHEMA = `
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding BLOB,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chunks_document ON chunks(document_id);
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(content, content='chunks', content_rowid='id', tokenize='trigram');
CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
  INSERT INTO chunks_fts(rowid, content) VALUES (new.id, new.content);
END;
CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
  INSERT INTO chunks_fts(chunks_fts, rowid, content) VALUES ('delete', old.id, old.content);
END;
CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE OF content ON chunks BEGIN
  INSERT INTO chunks_fts(chunks_fts, rowid, content) VALUES ('delete', old.id, old.content);
  INSERT INTO chunks_fts(rowid, content) VALUES (new.id, new.content);
END;
`

function now() {
  return new Date().toISOString()
}

function cleanName(name) {
  return String(name ?? '').replace(/[\\/]/g, '_').replace(/^\.+/, '').trim().slice(0, 200)
}

function toBlob(vector) {
  return new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength)
}

function fromBlob(blob) {
  const bytes = new Uint8Array(blob)
  const copy = bytes.slice()
  return new Float32Array(copy.buffer)
}

function dot(a, b) {
  let sum = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) sum += a[i] * b[i]
  return sum
}

function llmConfig() {
  const apiKey = process.env.LLM_API_KEY || process.env.DEEPSEEK_API_KEY || ''
  const baseUrl = (process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '')
  const model = process.env.LLM_MODEL || 'deepseek-chat'
  return { apiKey, baseUrl, model }
}

export class RagStore {
  constructor(options = {}) {
    this.root = options.root ?? ROOT
    this.seedDir = options.seedDir ?? DEFAULT_SEED
    this.dbPath = options.dbPath ?? process.env.RAG_DB ?? DEFAULT_DB
    this.chunkSize = Number(options.chunkSize ?? process.env.CHUNK_SIZE ?? 420)
    this.chunkOverlap = Number(options.chunkOverlap ?? process.env.CHUNK_OVERLAP ?? 80)
    if (this.dbPath !== ':memory:') mkdirSync(dirname(this.dbPath), { recursive: true })
    this.db = new DatabaseSync(this.dbPath)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;')
    this.db.exec(SCHEMA)
    this.vectorMap = null
    this.vectorReady = false
  }

  async warmup({ seed = true } = {}) {
    const cacheDir = process.env.EMBED_CACHE || DEFAULT_CACHE
    const remoteHost = process.env.HF_ENDPOINT || 'https://hf-mirror.com/'
    this.vectorReady = await warmEmbedder(cacheDir, remoteHost)
    if (seed) await this.seedIfEmpty()
    return this.vectorReady
  }

  async seedIfEmpty() {
    const { n } = this.db.prepare('SELECT COUNT(*) AS n FROM documents').get()
    if (n > 0 || !existsSync(this.seedDir)) return 0
    const files = readdirSync(this.seedDir).filter((f) => /\.(md|txt)$/i.test(f)).sort()
    for (const file of files) {
      await this.ingestText(file, readFileSync(join(this.seedDir, file), 'utf8'))
    }
    return files.length
  }

  async ingestText(name, text) {
    const safeName = cleanName(name)
    const content = String(text ?? '').trim()
    if (!safeName) throw new Error('文档名不能为空')
    if (!content) throw new Error('文档内容不能为空')
    const chunks = chunkText(content, { size: this.chunkSize, overlap: this.chunkOverlap })
    if (!chunks.length) throw new Error('文档解析后没有文本')

    let embeddings = chunks.map(() => null)
    if (embedderReady()) {
      for (let i = 0; i < chunks.length; i += 16) {
        const batch = chunks.slice(i, i + 16)
        const vectors = await embedTexts(batch)
        if (vectors) vectors.forEach((v, j) => { embeddings[i + j] = v })
      }
    }

    const stamp = now()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const existing = this.db.prepare('SELECT id FROM documents WHERE name = ?').get(safeName)
      if (existing) {
        this.db.prepare('DELETE FROM chunks WHERE document_id = ?').run(existing.id)
        this.db.prepare('DELETE FROM documents WHERE id = ?').run(existing.id)
      }
      const inserted = this.db
        .prepare('INSERT INTO documents(name, content, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .run(safeName, content, stamp, stamp)
      const docId = Number(inserted.lastInsertRowid)
      const insertChunk = this.db.prepare(
        'INSERT INTO chunks(document_id, chunk_index, content, embedding, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      chunks.forEach((chunk, index) => {
        const vector = embeddings[index]
        insertChunk.run(docId, index, chunk, vector ? toBlob(vector) : null, stamp)
      })
      this.db.exec('COMMIT')
      this.vectorMap = null
      return {
        id: docId,
        name: safeName,
        chunks: chunks.length,
        embedded: embeddings.filter(Boolean).length,
        replaced: Boolean(existing),
      }
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  listDocuments() {
    return this.db
      .prepare(
        `SELECT d.id, d.name, d.created_at AS createdAt, d.updated_at AS updatedAt, COUNT(c.id) AS chunks
         FROM documents d LEFT JOIN chunks c ON c.document_id = d.id
         GROUP BY d.id ORDER BY d.name`,
      )
      .all()
  }

  stats() {
    const docs = this.db.prepare('SELECT COUNT(*) AS n FROM documents').get().n
    const chunks = this.db.prepare('SELECT COUNT(*) AS n FROM chunks').get().n
    const embedded = this.db.prepare('SELECT COUNT(*) AS n FROM chunks WHERE embedding IS NOT NULL').get().n
    return { documents: docs, chunks, embedded }
  }

  deleteDocument(id) {
    const existing = this.db.prepare('SELECT id FROM documents WHERE id = ?').get(Number(id))
    if (!existing) return false
    this.db.prepare('DELETE FROM chunks WHERE document_id = ?').run(existing.id)
    this.db.prepare('DELETE FROM documents WHERE id = ?').run(existing.id)
    this.vectorMap = null
    return true
  }

  clearDocuments() {
    this.db.exec('DELETE FROM chunks; DELETE FROM documents;')
    this.vectorMap = null
  }

  async resetToSeed() {
    this.clearDocuments()
    return this.seedIfEmpty()
  }

  getVectorMap() {
    if (this.vectorMap) return this.vectorMap
    const rows = this.db.prepare('SELECT id, embedding FROM chunks WHERE embedding IS NOT NULL').all()
    this.vectorMap = new Map(rows.map((row) => [row.id, fromBlob(row.embedding)]))
    return this.vectorMap
  }

  keywordSearch(query, limit = 20) {
    const fts = ftsQuery(query)
    let rows = []
    if (fts) {
      try {
        rows = this.db
          .prepare(
            `SELECT c.id, c.document_id AS documentId, c.chunk_index AS chunkIndex, c.content,
                    d.name AS documentName, bm25(chunks_fts) AS score
             FROM chunks_fts
             JOIN chunks c ON c.id = chunks_fts.rowid
             JOIN documents d ON d.id = c.document_id
             WHERE chunks_fts MATCH ?
             ORDER BY score LIMIT ?`,
          )
          .all(fts, limit)
      } catch (error) {
        console.warn('[rag] FTS query failed, falling back to LIKE:', error.message)
      }
    }
    if (!rows.length) {
      const needle = String(query ?? '').trim().slice(0, 80)
      if (needle) {
        rows = this.db
          .prepare(
            `SELECT c.id, c.document_id AS documentId, c.chunk_index AS chunkIndex, c.content,
                    d.name AS documentName, 0 AS score
             FROM chunks c JOIN documents d ON d.id = c.document_id
             WHERE c.content LIKE ? OR d.name LIKE ?
             ORDER BY c.id LIMIT ?`,
          )
          .all(`%${needle}%`, `%${needle}%`, limit)
      }
    }
    return rows.map((row, index) => ({ ...row, keywordRank: index + 1 }))
  }

  async vectorSearch(query, limit = 20) {
    if (!vectorEnabled() || !embedderReady()) return []
    const q = await embedOne(query)
    if (!q) return []
    const vectors = this.getVectorMap()
    if (!vectors.size) return []
    const rows = this.db
      .prepare(
        `SELECT c.id, c.document_id AS documentId, c.chunk_index AS chunkIndex, c.content,
                d.name AS documentName
         FROM chunks c JOIN documents d ON d.id = c.document_id`,
      )
      .all()
    const min = Number(process.env.RAG_MIN_SIM || 0.38)
    const scored = []
    for (const row of rows) {
      const vector = vectors.get(row.id)
      if (!vector) continue
      const score = dot(vector, q)
      if (score >= min) scored.push({ ...row, vectorScore: score })
    }
    scored.sort((a, b) => b.vectorScore - a.vectorScore)
    return scored.slice(0, limit).map((row, index) => ({ ...row, vectorRank: index + 1 }))
  }

  async retrieve(query, { limit = 5 } = {}) {
    const subQuestions = splitSubqueries(query)
    const keywordLists = []
    const vectorLists = []
    const keywordById = new Map()
    const vectorById = new Map()
    const perQuery = []
    for (const sub of subQuestions) {
      const keyword = this.keywordSearch(sub, 20)
      const vector = await this.vectorSearch(sub, 20)
      keywordLists.push(keyword.map((row) => row.id))
      vectorLists.push(vector.map((row) => row.id))
      keyword.forEach((row, index) => {
        const prior = keywordById.get(row.id)
        if (!prior || index + 1 < prior.keywordRank) {
          keywordById.set(row.id, { ...row, keywordRank: index + 1, subQuery: sub })
        }
      })
      vector.forEach((row, index) => {
        const prior = vectorById.get(row.id)
        if (!prior || row.vectorScore > prior.vectorScore) {
          vectorById.set(row.id, { ...row, vectorRank: index + 1, subQuery: sub })
        }
      })
      // Fuse the two channels for this part first, then fuse the parts.
      // This keeps a strong result for clause A from being drowned out by many
      // results for clause B in a multi-part question.
      perQuery.push(rrf([keyword.map((row) => row.id), vector.map((row) => row.id)]).map(([id]) => id))
    }

    const keywordRanked = [...keywordById.values()]
      .sort((a, b) => a.keywordRank - b.keywordRank)
      .map((row, index) => ({ ...row, keywordRank: index + 1 }))
    const vectorRanked = [...vectorById.values()]
      .sort((a, b) => b.vectorScore - a.vectorScore)
      .map((row, index) => ({ ...row, vectorRank: index + 1 }))
    const keywordDisplay = new Map(keywordRanked.map((row) => [row.id, row]))
    const vectorDisplay = new Map(vectorRanked.map((row) => [row.id, row]))
    const fused = rrf(perQuery)
    const fusedOrder = fused.map(([id]) => id)
    const fusedScores = new Map(fused)

    // For a multi-part question, keep the best results of every part; otherwise
    // a clause that matches many chunks can push the other clause's best chunk out.
    const reserve = subQuestions.length > 1 ? (subQuestions.length <= 2 ? 2 : 1) : 0
    const ordered = []
    const seen = new Set()
    for (const list of perQuery) {
      for (const id of list.slice(0, reserve)) {
        if (!seen.has(id)) {
          seen.add(id)
          ordered.push(id)
        }
      }
    }
    for (const id of fusedOrder) {
      if (!seen.has(id)) {
        seen.add(id)
        ordered.push(id)
      }
    }
    const matches = ordered.slice(0, limit).map((id) => {
      const row = keywordById.get(id) ?? vectorById.get(id)
      return {
        id: row.id,
        documentId: row.documentId,
        documentName: row.documentName,
        chunkIndex: row.chunkIndex,
        content: row.content,
        rrf: fusedScores.get(id) ?? 0,
        keywordRank: keywordDisplay.get(id)?.keywordRank ?? null,
        keywordScore: keywordDisplay.get(id)?.score ?? null,
        vectorRank: vectorDisplay.get(id)?.vectorRank ?? null,
        vectorScore: vectorDisplay.get(id)?.vectorScore ?? null,
      }
    })
    return {
      matches,
      keywordCount: keywordRanked.length,
      vectorCount: vectorRanked.length,
      keywordCandidates: keywordRanked.slice(0, limit),
      vectorCandidates: vectorRanked.slice(0, limit),
      vectorEnabled: vectorEnabled() && embedderReady(),
      subQuestions,
    }
  }

  async complete(question, citations, retrieval) {
    const { apiKey, baseUrl, model } = llmConfig()
    if (!apiKey) {
      const lines = citations.map((c) => `[${c.index}] ${c.documentName}（片段 ${c.chunkIndex + 1}）：${c.content.slice(0, 260)}${c.content.length > 260 ? '…' : ''}`)
      return {
        answer: `未配置模型 API Key，当前以“仅检索”模式返回相关资料：\n\n${lines.join('\n\n')}`,
        mode: 'retrieval-only',
        warning: '在 .env 中配置 LLM_API_KEY 后即可生成带引用的自然语言回答。',
      }
    }
    const context = citations
      .map((c) => `[${c.index}] 来源：${c.documentName}（片段 ${c.chunkIndex + 1}）\n${c.content}`)
      .join('\n\n')
    const messages = [
      {
        role: 'system',
        content:
          '你是企业知识库问答助手。只能依据“参考资料”回答，不得使用资料之外的知识。资料不足时直接说“资料中没有提到”，不要编造金额、日期或承诺。用中文简洁作答，关键结论后用 [1]、[2] 标注引用编号。',
      },
      {
        role: 'user',
        content: `参考资料：\n${context}\n\n问题：${question}\n\n请只根据参考资料回答，并保留引用编号。`,
      },
    ]
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: 700, stream: false }),
        signal: AbortSignal.timeout(60000),
      })
      if (!response.ok) {
        const body = await response.text()
        throw new Error(`LLM HTTP ${response.status}: ${body.slice(0, 300)}`)
      }
      const data = await response.json()
      const answer = data?.choices?.[0]?.message?.content?.trim()
      if (!answer) throw new Error('LLM returned an empty answer')
      return {
        answer,
        mode: 'llm',
        model,
        usage: data.usage ?? null,
        warning: null,
      }
    } catch (error) {
      const lines = citations.map((c) => `[${c.index}] ${c.documentName}（片段 ${c.chunkIndex + 1}）：${c.content.slice(0, 260)}${c.content.length > 260 ? '…' : ''}`)
      return {
        answer: `模型调用失败，以下为检索到的资料片段：\n\n${lines.join('\n\n')}`,
        mode: 'retrieval-only',
        warning: `模型调用失败：${error.message}`,
      }
    }
  }

  async answer(question, { limit = 5 } = {}) {
    const q = String(question ?? '').trim()
    if (!q) throw new Error('问题不能为空')
    const retrieval = await this.retrieve(q, { limit })
    const citations = retrieval.matches.map((m, i) => ({
      index: i + 1,
      id: m.id,
      documentName: m.documentName,
      chunkIndex: m.chunkIndex,
      content: m.content,
      rrf: m.rrf,
      keywordRank: m.keywordRank,
      keywordScore: m.keywordScore,
      vectorRank: m.vectorRank,
      vectorScore: m.vectorScore,
    }))
    if (!citations.length) {
      return {
        answer: '知识库中没有找到与这个问题相关的内容。可以换一种说法，或者先上传相关文档。',
        citations: [],
        retrieval,
        mode: 'no-match',
        warning: null,
      }
    }
    const completion = await this.complete(q, citations, retrieval)
    return {
      answer: completion.answer,
      citations,
      retrieval,
      mode: completion.mode,
      model: completion.model ?? llmConfig().model,
      usage: completion.usage ?? null,
      warning: completion.warning ?? null,
    }
  }

  close() {
    this.db.close()
  }
}

export function createStore(options) {
  return new RagStore(options)
}
