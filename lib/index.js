/**
 * dsh-auto-rag — host half.
 *
 * Long-term conversation memory backed by a Python BGE-M3 retrieval service.
 * The Python backend is NOT bundled: install it from the settings page (see
 * /api/auto-rag/install-backend) or point `serviceUrl` at your own service.
 *
 * Everything configurable lives in the bundle row's `config`, editable from
 * Settings > 自动记忆检索 (or the plugin's config card):
 *   serviceUrl, sessionIds, topK, searchTimeoutMs, writeTimeoutMs,
 *   injectMaxChars, minScore, contextWindowMs, backendRepo, backendDir.
 */

import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'

export const name = 'dsh-auto-rag'
export const inject = ['agents']

const cfg = {
  serviceUrl: 'http://127.0.0.1:5000',
  sessionIds: [],
  topK: 3,
  searchTimeoutMs: 8000,
  writeTimeoutMs: 5000,
  injectMaxChars: 600,
  minScore: 0.012,
  contextWindowMs: 1800000,
  backendRepo: '',
  backendDir: '',
}
let TARGET_SESSION_IDS = new Set(cfg.sessionIds)
const INJECT_SOURCE = { kind: 'plugin', plugin: 'dsh-auto-rag', form: 'recall' }

// Only known user sources are eligible for capture/injection.
const USER_SOURCE_KINDS = new Set([
  'user',
  'plugin:dsh-onebot',
])

async function _fetchJSON(endpoint, body, timeout = 1000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const res = await fetch(`${cfg.serviceUrl}${endpoint}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: controller.signal,
    })
    return await res.json()
  } catch { return null } finally { clearTimeout(timer) }
}
const apiRecall = (q, l = 5) => _fetchJSON('/recall', { query: q, limit: l }, cfg.searchTimeoutMs).then(d => d?.results || [])
const apiWrite = (chunks) => chunks?.length && _fetchJSON('/write', { chunks }, cfg.writeTimeoutMs)

function extractText(blocks) {
  if (!Array.isArray(blocks)) return ''
  return blocks.filter(b => b?.type === 'text').map(b => b.text ?? '').join('').trim()
}
function stripUserWrapper(text) {
  const m = text?.match(/<user_message[^>]*>([\s\S]*?)<\/user_message>/)
  return m ? m[1].trim() : text
}
function makePluginMessage(text) {
  return {
    id: `rag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role: 'user',
    content: [{ type: 'text', text }],
    source: INJECT_SOURCE,
  }
}

function msToLocalTime(tsMs) {
  if (!tsMs) return ''
  try {
    const d = new Date(tsMs)
    const pad = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  } catch { return '' }
}

function makeChunkId(seq, chunkText, sid) {
  const s = `${seq}:${[...chunkText].slice(0, 60).join('')}:${sid}`
  return createHash('md5').update(s).digest('hex')
}

function _chunkify(content) {
  const text = String(content || '').trim()
  if (!text) return []
  const PUNCT = new Set('。！？.!?\n；;:;'.split(''))
  const chars = [...text]
  const sentences = []
  let cur = ''
  for (const ch of chars) {
    cur += ch
    if (PUNCT.has(ch)) {
      if (cur.trim()) sentences.push(cur.trim())
      cur = ''
    }
  }
  if (cur.trim()) sentences.push(cur.trim())

  const chunks = []
  cur = ''
  for (const s of sentences) {
    if ([...cur].length + [...s].length + 1 <= 400) {
      cur += (cur && !cur.endsWith('\n') ? ' ' : '') + s
    } else {
      if (cur) chunks.push(cur.trim())
      if ([...s].length <= 800) {
        cur = s
      } else {
        const sc = [...s]
        for (let i = 0; i < sc.length; i += 400) chunks.push(sc.slice(i, i + 400).join(''))
        cur = ''
      }
    }
  }
  if (cur.trim()) chunks.push(cur.trim())
  return chunks
}

function isRealUserMessage(source) {
  const sk = source?.kind
  if (!sk) return false
  if (sk === INJECT_SOURCE.kind) return false
  return USER_SOURCE_KINDS.has(sk)
}

function _seenPath(sid) {
  const dir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'dsh-auto-rag')
  try { mkdirSync(dir, { recursive: true }) } catch {}
  return join(dir, `seen-${sid.slice(0, 12)}.json`)
}
function loadSeen(sid) {
  try {
    const f = _seenPath(sid)
    if (existsSync(f)) return new Set(JSON.parse(readFileSync(f, 'utf-8')))
  } catch {}
  return new Set()
}
function saveSeen(sid, set) {
  try { writeFileSync(_seenPath(sid), JSON.stringify([...set].slice(-1000)), 'utf-8') } catch {}
}

function makeTools() {
  return [
    {
      name: 'rag_recall',
      description: '从长期对话记忆里检索相关内容。适合："之前聊过XX"、"学过XX吗"。',
      parameters: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number', default: 5 } }, required: ['query'] },
      output: {
        schema: { type: 'object', properties: { ok: { type: 'boolean' }, message: { type: 'string' }, count: { type: 'number' } } },
        render: (_args, value) => [{ type: 'text', text: value?.ok ? `[rag_recall] ${value.count} 条:\n${value.message}` : `[rag_recall] ${value?.message || '检索失败'}` }],
      },
      async execute(args) {
        const results = await apiRecall(args.query, Math.min(args.limit || 5, 10))
        if (!results.length) return { ok: false, message: '没检索到相关记忆', count: 0 }
        const text = results.map(r => `[${(r.timestamp || '').slice(5, 16)}] ${r.role === 'user' ? '用户' : '助手'}：${r.content}`).join('\n')
        return { ok: true, message: text, count: results.length }
      },
    },
    {
      name: 'rag_zoom',
      description: '按时间或 session 精确下钻对话原文。',
      parameters: { type: 'object', properties: { query: { type: 'string' }, session_id: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, top_k: { type: 'number', default: 10 } } },
      output: {
        schema: { type: 'object', properties: { ok: { type: 'boolean' }, message: { type: 'string' }, count: { type: 'number' } } },
        render: (_args, value) => [{ type: 'text', text: value?.message || '[rag_zoom] 无结果' }],
      },
      async execute(args) {
        const res = await _fetchJSON('/zoom', { ...args, top_k: args.top_k || 10 }, cfg.writeTimeoutMs)
        if (!res?.results?.length) return { ok: false, message: '范围内没内容', count: 0 }
        const text = res.results.map(r => `[${r.timestamp}] ${r.role === 'user' ? '用户' : '助手'}：${r.content}`).join('\n')
        return { ok: true, message: text, count: res.results.length }
      },
    },
    {
      name: 'rag_timeline',
      description: '按天分组返回对话概览。',
      parameters: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, session_id: { type: 'string' }, top_k: { type: 'number', default: 50 } } },
      output: {
        schema: { type: 'object', properties: { ok: { type: 'boolean' }, message: { type: 'string' }, count: { type: 'number' } } },
        render: (_args, value) => [{ type: 'text', text: value?.message || '[rag_timeline] 无结果' }],
      },
      async execute(args) {
        const res = await _fetchJSON('/timeline', args, cfg.writeTimeoutMs)
        const days = res?.days || {}
        const keys = Object.keys(days)
        if (!keys.length) return { ok: false, message: '无对话', count: 0 }
        const parts = []
        for (const day of keys.sort()) {
          parts.push(`【${day}】(${days[day].length} 条)`)
          for (const it of days[day].slice(0, 10)) parts.push(`  [${(it.time || '').slice(11, 16)}] ${it.role === 'user' ? '用' : '助'}：${it.content}`)
        }
        return { ok: true, message: parts.join('\n'), count: keys.length }
      },
    },
  ]
}

const sessionCaptureState = new WeakMap()

function bindAgent(ctx, agent, sid, log, warn, bound) {
  if (bound.has(agent.id)) return
  const dispose = ctx.effect(() => {
    log(`[dsh-auto-rag] bind agent ${agent.id?.slice(0,16) || '?'}...`)
    const disposers = []
    try {
      const toolsSvc = agent.tools || agent.ctx?.tools
      if (toolsSvc?.register) {
        for (const t of makeTools()) {
          const d = toolsSvc.register(t)
          if (typeof d === 'function') disposers.push(d)
        }
        log(`[dsh-auto-rag] 工具注册: rag_recall, rag_zoom, rag_timeline`)
      }
    } catch (e) { warn(`[dsh-auto-rag] 工具注册: ${e?.message}`) }

    const state = { injectedTurn: -1, seen: loadSeen(sid) }

    const offPreStep = agent.ctx.on('agent/pre-step', async ({ turn }, next) => {
      let decision
      try {
        decision = await next()
        if (decision?.kind !== 'enter') return decision
        if (state.injectedTurn === turn) return decision
        const messages = decision.messages || []
        const lastHuman = [...messages].reverse().find(m => m?.role === 'user' && isRealUserMessage(m?.source))
        if (!lastHuman) return decision
        const lastUserText = extractText(lastHuman.content)
        if (!lastUserText || lastUserText.length < 2) return decision

        let query = lastUserText
        const cap = sessionCaptureState.get(agent.session)
        let hasContext = false
        if (cfg.contextWindowMs > 0 && cap?.lastAssistantText
            && Date.now() - (cap.lastAssistantTs || 0) <= cfg.contextWindowMs) {
          query = `${cap.lastAssistantText.slice(-200)}\n${lastUserText}`
          hasContext = true
        }
        if (!hasContext && lastUserText.length <= 3) return decision

        const raw = await apiRecall(query, cfg.topK)
        const results = raw.filter(r => (r.score ?? 0) >= cfg.minScore)
        if (!results.length) return decision

        const { text: ragBlock, shownIds } = _formatWithBudget(results, state.seen)
        if (shownIds.length === 0) return decision

        const ragMsg = makePluginMessage(ragBlock)
        state.injectedTurn = turn
        for (const id of shownIds) state.seen.add(id)
        saveSeen(sid, state.seen)
        log(`[dsh-auto-rag] 注入 ${shownIds.length} (turn=${turn}${hasContext ? ', +上下文' : ''})`)
        return { ...decision, messages: [...messages, ragMsg] }
      } catch (e) {
        warn('[dsh-auto-rag] pre-step:', e?.message)
        if (!decision) throw e
        return decision
      }
    }, { prepend: true })
    if (typeof offPreStep === 'function') disposers.push(offPreStep)

    return () => {
      log(`[dsh-auto-rag] unbind agent ${agent.id?.slice(0,16)}`)
      saveSeen(sid, state.seen)
      bound.delete(agent.id)
      for (const d of disposers.reverse()) { try { d() } catch {} }
    }
  }, 'dsh-auto-rag: bind agent')
  bound.set(agent.id, dispose)
}

function _formatWithBudget(results, seen) {
  const lines = ['[参考记忆]']
  let total = 0
  const shownIds = []
  for (const r of results) {
    if (seen.has(r.id)) continue
    const role = r.role === 'user' ? '用户' : '助手'
    const time = (r.timestamp || '').slice(5, 16)
    const content = (r.content || '').trim().replace(/^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\]\s*(?:用户|助手)[：:]\s*/, '')
    const line = `· [${time}] ${role}：${content}`
    if (total + line.length > cfg.injectMaxChars) break
    lines.push(line)
    total += line.length
    shownIds.push(r.id)
  }
  lines.push('[参考记忆结束]（仅供参考）')
  return { text: lines.join('\n'), shownIds }
}

// ── settings page API (host half) ──────────────────────────────────────────
const BASE = '/api/auto-rag'

function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(value))
}
async function readBody(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const text = Buffer.concat(chunks).toString('utf8')
  try { return text ? JSON.parse(text) : {} } catch { return {} }
}
function applyConfig(entry, ctx, nextConfig) {
  const editor = ctx.get?.('configEditor')
  if (entry === undefined || editor === undefined || typeof editor.edit !== 'function') {
    throw new Error('当前 profile 无法保存配置（缺少 configEditor）')
  }
  return editor.edit(entry, current => ({ ...(current || {}), ...nextConfig }))
}

function mountSettingsApi(ctx, entry) {
  ctx.inject(['webServer'], (scoped) => {
    const server = scoped.webServer
    if (!server || typeof server.register !== 'function') {
      ctx.logger?.warn?.('dsh-auto-rag: no webServer; settings page unavailable')
      return
    }

    const stateRoute = async (req, res) => {
      if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); res.end(); return }
      sendJson(res, 200, { ok: true, config: { ...cfg }, sessionIds: [...TARGET_SESSION_IDS] })
    }

    // Save arbitrary config fields; sessionIds is normalized to an array.
    const configRoute = async (req, res) => {
      if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return }
      const body = await readBody(req)
      const patch = {}
      for (const k of Object.keys(cfg)) {
        if (body[k] !== undefined) patch[k] = body[k]
      }
      if (Array.isArray(patch.sessionIds)) TARGET_SESSION_IDS = new Set(patch.sessionIds.map(String))
      Object.assign(cfg, patch)
      try {
        await applyConfig(entry, ctx, patch)
        sendJson(res, 200, { ok: true, config: { ...cfg } })
      } catch (error) {
        sendJson(res, 500, { ok: false, error: error?.message || String(error) })
      }
    }

    // Probe the Python backend health.
    const probeRoute = async (req, res) => {
      if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return }
      const body = await readBody(req)
      const url = typeof body.url === 'string' ? body.url : cfg.serviceUrl
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 5000)
      try {
        const r = await fetch(`${url}/health`, { signal: controller.signal })
        sendJson(res, 200, { ok: r.ok, status: r.status })
      } catch (e) {
        sendJson(res, 200, { ok: false, error: e?.message || String(e) })
      } finally { clearTimeout(timer) }
    }

    // One-click backend download: git clone backendRepo into backendDir, then
    // let the user install Python deps manually (documented in README).
    const installRoute = async (req, res) => {
      if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return }
      const body = await readBody(req)
      const repo = typeof body.repo === 'string' && body.repo.trim() ? body.repo.trim() : cfg.backendRepo
      const dir = typeof body.dir === 'string' && body.dir.trim() ? body.dir.trim() : cfg.backendDir
      if (!repo) { sendJson(res, 400, { ok: false, error: '请先填写后端 Git 地址（backendRepo）' }); return }
      if (!dir) { sendJson(res, 400, { ok: false, error: '请先填写后端安装目录（backendDir）' }); return }
      const { spawn } = await import('node:child_process')
      const patches = { backendRepo: repo, backendDir: dir }
      try {
        await applyConfig(entry, ctx, patches)
        Object.assign(cfg, patches)
      } catch (e) { /* non-fatal: still try to clone */ }
      const code = await new Promise((resolve) => {
        let child
        try {
          child = spawn('git', ['clone', '--depth', '1', repo, dir], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        } catch { resolve(-1); return }
        child.on('error', () => resolve(-1))
        child.on('exit', (c) => resolve(c ?? -1))
      })
      if (code !== 0) { sendJson(res, 500, { ok: false, error: `git clone 失败（退出码 ${code}）。请检查地址和 git 是否安装。` }); return }
      sendJson(res, 200, { ok: true, dir, message: '后端代码已下载。请按 README 在后端目录安装 Python 依赖并启动服务。' })
    }

    const handler = async (req, res) => {
      let url
      try { url = new URL(req.url ?? '/', 'http://dsh.invalid') } catch { res.writeHead(400); res.end(); return }
      const path = url.pathname.slice(BASE.length) || '/'
      try {
        if (path === '/state') await stateRoute(req, res)
        else if (path === '/config') await configRoute(req, res)
        else if (path === '/probe') await probeRoute(req, res)
        else if (path === '/install-backend') await installRoute(req, res)
        else sendJson(res, 404, { ok: false, error: `unknown path ${path}` })
      } catch (error) {
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: error?.message || String(error) })
        else res.end()
      }
    }
    scoped.effect(() => server.register({ kind: 'prefix', path: BASE, handler }), 'dsh-auto-rag: routes')
    ctx.logger?.info?.(`dsh-auto-rag: settings API mounted at ${BASE}`)
  })
}

export function apply(ctx, config = {}) {
  const log = ctx.logger?.info?.bind(ctx.logger) || console.log
  const warn = ctx.logger?.warn?.bind(ctx.logger) || console.warn

  const entry = ctx.fiber?.entry
  for (const k of Object.keys(cfg)) {
    if (config[k] !== undefined) cfg[k] = config[k]
  }
  if (Array.isArray(config.sessionIds)) TARGET_SESSION_IDS = new Set(config.sessionIds.map(String))

  log(`[dsh-auto-rag] v0.7 启动 (service=${cfg.serviceUrl}, sessions=${TARGET_SESSION_IDS.size || 'all'})`)

  mountSettingsApi(ctx, entry)

  const bound = new Map()

  ctx.on?.('agent/created', ({ agent }) => {
    const sid = agent.session?.id || agent.session?.sid || ''
    if (TARGET_SESSION_IDS.size && !TARGET_SESSION_IDS.has(sid)) return
    bindAgent(ctx, agent, sid, log, warn, bound)
  })

  ctx.on?.('agent/disposed', ({ agent }) => {
    const d = bound.get(agent.id)
    if (d) { bound.delete(agent.id); try { d() } catch {} }
  })

  try {
    const agentsSvc = ctx.get?.('agents')
    if (agentsSvc?.list) {
      for (const agent of agentsSvc.list()) {
        const sid = agent.session?.id || agent.session?.sid || ''
        if (TARGET_SESSION_IDS.size && !TARGET_SESSION_IDS.has(sid)) continue
        bindAgent(ctx, agent, sid, log, warn, bound)
      }
    }
  } catch {}

  ctx.on?.('session/event', (session, event) => {
    if (!session || !event) return
    const sid = session.id || session.sid || ''
    if (TARGET_SESSION_IDS.size && !TARGET_SESSION_IDS.has(sid)) return

    const evType = event.type
    const data = event.data || {}
    let cap = sessionCaptureState.get(session)
    if (!cap) {
      cap = { buffers: new Map(), currentTurn: -1, lastAssistantText: '', lastAssistantTs: 0 }
      sessionCaptureState.set(session, cap)
    }
    const buffers = cap.buffers
    let currentTurn = cap.currentTurn

    if (evType === 'turn/start') {
      const turnIdx = data.turn ?? (currentTurn + 1)
      currentTurn = turnIdx
      cap.currentTurn = currentTurn
      buffers.set(turnIdx, [])
    }
    else if (evType === 'user/message') {
      if (!isRealUserMessage(data?.source)) return
      const t = stripUserWrapper(extractText(data.content))
      if (!t) return
      const turnIdx = currentTurn
      if (buffers.has(turnIdx)) {
        buffers.get(turnIdx).push({ role: 'user', content: t, ts: event.time || Date.now(), seq: event.seq })
      }
    }
    else if (evType === 'assistant/message') {
      const msg = data?.message || {}
      const t = extractText(msg.content)
      if (!t) return
      cap.lastAssistantText = t
      cap.lastAssistantTs = event.time || Date.now()
      const turnIdx = currentTurn
      if (buffers.has(turnIdx)) {
        buffers.get(turnIdx).push({ role: 'assistant', content: t, ts: event.time || Date.now(), seq: event.seq })
      }
    }
    else if (evType === 'turn/end') {
      const turnIdx = currentTurn
      const reason = data.reason?.kind || data.reason || 'unknown'
      const isValidEnd = reason === 'completed' || reason === 'max-tokens' || !reason
      const buf = buffers.get(turnIdx)
      if (isValidEnd && buf?.length) {
        const chunks = []
        for (const b of buf) {
          const localTime = msToLocalTime(b.ts)
          const roleLabel = b.role === 'user' ? '用户' : '助手'
          for (const piece of _chunkify(b.content)) {
            const contentWithPrefix = `[${localTime}] ${roleLabel}：${piece}`
            chunks.push({
              id: makeChunkId(b.seq, contentWithPrefix, sid),
              content: contentWithPrefix,
              timestamp: localTime,
              role: b.role,
              session_id: sid,
              ts_ms: b.ts,
            })
          }
        }
        ;(async () => {
          try {
            let res = null
            for (let attempt = 0; attempt < 3 && !res; attempt++) {
              if (attempt) await new Promise(r => setTimeout(r, 2000 * attempt))
              res = await apiWrite(chunks)
            }
            if (res && typeof res.written === 'number') {
              log(`[dsh-auto-rag] turn=${turnIdx} 写入 ${res.written}/${chunks.length}`)
            } else {
              warn(`[dsh-auto-rag] turn=${turnIdx} 写入失败（${chunks.length} 条未落盘）`)
            }
          } catch (e) { warn(`[dsh-auto-rag] turn=${turnIdx} 写入异常: ${e?.message}`) }
        })()
      }
      buffers.delete(turnIdx)
      cap.currentTurn = -1
    }
  })
}
