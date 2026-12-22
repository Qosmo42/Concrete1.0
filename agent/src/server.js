/**
 * server.js —— 本地 HTTP 控制接口（替代原来的 TCP 3008）
 *
 * 为什么换成 HTTP：
 *  - 无状态，一次请求一个结果，不存在「命令在 READY 前到达」的时序错乱；
 *  - 插件、脚本、DSH 工具都能用同一个接口；
 *  - 可以直接返回结构化 JSON（状态 + 可用动作 + 未读聊天），模型一次就拿到全部判断依据。
 *
 * 端点：
 *   GET  /health            → 存活 + 是否进世界
 *   GET  /state[?full=1]    → 文字状态（含未读聊天）
 *   GET  /status            → 结构化状态（JSON）
 *   GET  /events[?wait=10]  → 未处理事件；wait=秒 时长轮询等待新事件
 *   POST /ack  {ids?}       → 标记已处理
 *   POST /act  {action,args}→ 执行动作，返回 {ok,text}
 *   GET  /help              → 动作表
 *   GET|POST /notes         → 长期笔记
 */

import { createServer } from 'node:http'
import { makeHelp } from './help.js'

const json = (res, code, obj) => {
  const body = JSON.stringify(obj)
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

const text = (res, code, s) => {
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
  res.end(s)
}

const readBody = (req, limit = 1 << 20) => new Promise((resolve, reject) => {
  let n = 0
  const chunks = []
  req.on('data', (c) => {
    n += c.length
    if (n > limit) { reject(new Error('请求体太大')); req.destroy(); return }
    chunks.push(c)
  })
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8').trim()
    if (!raw) return resolve({})
    try { resolve(JSON.parse(raw)) } catch (e) { reject(new Error('请求体不是 JSON：' + e.message)) }
  })
  req.on('error', reject)
})

export function startServer(agent, { port = 3008, host = '127.0.0.1', logger = () => {} } = {}) {
  const log = (m) => logger(m)

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${host}`)
      const path = url.pathname.replace(/\/+$/, '') || '/'

      if (req.method === 'GET' && (path === '/health' || path === '/')) {
        const s = agent.status()
        return json(res, 200, { ok: true, ready: s.ready, bot: s.username, version: s.version })
      }

      if (req.method === 'GET' && path === '/status') return json(res, 200, agent.status())

      if (req.method === 'GET' && path === '/state') {
        return text(res, 200, agent.getState({ full: url.searchParams.get('full') === '1' }))
      }

      if (req.method === 'GET' && path === '/help') return text(res, 200, agent.help?.() ?? makeHelp())

      // 系统事件列表（只读快照）。
      // 🔴 2026-12-01：这里**不再有 wait 参数** —— 长轮询是为了「等玩家说话」，
      //    而玩家发言已经不走这条队列了（改成 messenger，由工具调用送达）。
      //    留着 wait 只会让人误以为还能从这儿等聊天。
      if (req.method === 'GET' && path === '/events') {
        const list = agent.takeEvents()
        return json(res, 200, { events: list, pending: list.length })
      }

      // 标记系统事件已读（不影响玩家发言 —— 那个由工具调用自动消费）
      if (req.method === 'POST' && path === '/ack') {
        const body = await readBody(req)
        return json(res, 200, { ok: true, pending: agent.ack(body.ids) })
      }

      if (req.method === 'POST' && path === '/act') {
        const body = await readBody(req)
        const action = String(body.action ?? '').trim()
        if (!action) return json(res, 400, { ok: false, text: '失败：缺 action' })
        const started = Date.now()

        /**
         * 🔴 2026-12-02 加的「调用方断开 → 自动停动作」。
         *
         * 实测痛点：模型调 mine(count:20)，跑到一半工具调用被取消（用户打断/超时），
         * 我这边请求没了，但 **bot 那边 mine 还在跑**。于是下一次调工具就撞上
         * 「mine 还在进行中，等它做完」—— 被卡住，而且可能卡几十秒。
         *
         * 现在：客户端一断开就置位取消令牌，长动作在下一个循环点退出。
         * 注意 res 可能已经发不出去，所以只做停止，不写回显。
         */
        let aborted = false
        req.on('aborted', () => {
          aborted = true
          try { agent.interrupt?.('调用方断开') } catch { /* 没实现就算了 */ }
        })
        res.on('close', () => {
          if (res.writableEnded) return // 正常写完就不算断开
          aborted = true
          try { agent.interrupt?.('调用方断开') } catch { /* 同上 */ }
        })

        const out = await agent.call(action, body.args ?? {})
        log(`act ${action} ${JSON.stringify(body.args ?? {})} → ${out.slice(0, 120)}${aborted ? '（调用方已断开）' : ''}`)
        if (aborted || res.writableEnded) return
        return json(res, 200, {
          ok: String(out).startsWith('成功'),
          text: out,
          ms: Date.now() - started,
        })
      }

      if (path === '/notes') {
        if (req.method === 'GET') return json(res, 200, { ok: true, notes: agent.notes.read() })
        const body = await readBody(req)
        const n = agent.notes.write(body.notes ?? '')
        return json(res, 200, { ok: true, length: n })
      }

      return json(res, 404, { ok: false, error: '没有这个端点：' + path })
    } catch (e) {
      return json(res, 500, { ok: false, error: String(e?.message ?? e) })
    }
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      log(`控制接口 http://${host}:${port}`)
      resolve({ server, port, close: () => new Promise((r) => server.close(r)) })
    })
  })
}
