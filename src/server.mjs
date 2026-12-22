import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { PDFParse } from 'pdf-parse'
import { loadEnv, ROOT } from './env.mjs'
import { createStore } from './rag.mjs'
import { embedderReady } from './embed.mjs'

loadEnv()
const store = createStore()
const vectorReady = await store.warmup()
const PORT = Number(process.env.PORT || 8787)
const PUBLIC_DIR = join(ROOT, 'public')
const MAX_BODY = 20 * 1024 * 1024

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
}

function json(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(body)
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const parts = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('请求体过大（最大 20MB）'))
        req.destroy()
        return
      }
      parts.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(parts).toString('utf8') || '{}'
        resolve(JSON.parse(raw))
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

async function extractPdf(buffer) {
  const parser = new PDFParse({ data: buffer })
  const result = await parser.getText()
  await parser.destroy()
  return result.text ?? ''
}

function state() {
  return {
    documents: store.listDocuments(),
    stats: store.stats(),
    vectorReady: vectorReady && embedderReady(),
    vectorDisabled: process.env.RAG_DISABLE_EMBED === '1',
    llm: {
      model: process.env.LLM_MODEL || 'deepseek-chat',
      configured: Boolean(process.env.LLM_API_KEY || process.env.DEEPSEEK_API_KEY),
    },
    chunking: { size: store.chunkSize, overlap: store.chunkOverlap },
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  try {
    if (url.pathname === '/api/state' && req.method === 'GET') {
      return json(res, 200, state())
    }
    if (url.pathname === '/api/ask' && req.method === 'POST') {
      const body = await readJson(req)
      const question = String(body.question ?? '').trim()
      if (!question) return json(res, 400, { error: '问题不能为空' })
      if (question.length > 1000) return json(res, 400, { error: '问题过长（最多 1000 字）' })
      const result = await store.answer(question)
      return json(res, 200, result)
    }
    if (url.pathname === '/api/docs' && req.method === 'POST') {
      const body = await readJson(req)
      const name = String(body.name ?? '').trim()
      if (!name) return json(res, 400, { error: '缺少文件名' })
      let text = String(body.text ?? '')
      if (body.base64) {
        const buffer = Buffer.from(String(body.base64), 'base64')
        if (/\.pdf$/i.test(name)) text = await extractPdf(buffer)
        else text = buffer.toString('utf8')
      }
      if (!text.trim()) return json(res, 400, { error: '没有解析到文本内容' })
      const document = await store.ingestText(name, text)
      return json(res, 200, { document, ...state() })
    }
    const deleteMatch = /^\/api\/docs\/(\d+)$/.exec(url.pathname)
    if (deleteMatch && req.method === 'DELETE') {
      const deleted = store.deleteDocument(Number(deleteMatch[1]))
      return json(res, deleted ? 200 : 404, deleted ? state() : { error: '文档不存在' })
    }
    if (url.pathname === '/api/reset' && req.method === 'POST') {
      await store.resetToSeed()
      return json(res, 200, state())
    }
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: '接口不存在' })
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: '方法不支持' })

    const relative = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '')
    const file = join(PUBLIC_DIR, relative === '' ? 'index.html' : relative)
    if (!file.startsWith(PUBLIC_DIR) || !existsSync(file) || statSync(file).isDirectory()) {
      return json(res, 404, { error: '页面不存在' })
    }
    const data = readFileSync(file)
    res.writeHead(200, {
      'content-type': MIME[extname(file)] || 'application/octet-stream',
      'cache-control': 'no-store',
    })
    res.end(data)
  } catch (error) {
    console.error('[server]', error)
    return json(res, 500, { error: error.message ?? String(error) })
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MiniRAG 已启动: http://127.0.0.1:${PORT}`)
  console.log(`文档 ${store.stats().documents} 篇，片段 ${store.stats().chunks} 个；本地向量模型 ${vectorReady ? '就绪' : '不可用'}`)
  console.log(`模型 ${process.env.LLM_MODEL || 'deepseek-chat'} · ${process.env.LLM_API_KEY || process.env.DEEPSEEK_API_KEY ? '已配置 API Key' : '未配置 API Key（仅检索模式）'}`)
})
