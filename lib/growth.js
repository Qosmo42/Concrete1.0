// growth.js —— 极简人格养成：只追加的事件流 + 她自己写的一条口 + 三阶段。
//
// 从 dsh-fish 拆出来、砍到最小的那种：
//   · events.jsonl 只追加，不能改不能删（她的经历）；
//   · real_life_growth 是她唯一的写入口：utterance / narrate / revise / refusal；
//   · 阶段由「天数 + 门槛」推出来：信任（一条判断）→ 自主（真的拒绝过 2 次）→ 主动（改口/主动过 2 次）；
//   · 身份是一段从事件流里长出来的文字，走 systemPrompt.section 注入，不进对话历史。
// 砍掉了：记忆折叠/遗忘、needs 内部量、B站、请神、多实例、云端备份。

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dayKey, makeId } from './store.js'

const DAY = 86_400_000
const TYPES = new Set(['utterance', 'narration', 'revise', 'refusal', 'dream', 'diary', 'event'])
const SELF_TYPES = new Set(['utterance', 'narration', 'revise', 'refusal'])

export const STAGE_NAMES = ['信任', '自主', '主动']

export function createGrowth(dir, { getConfig = () => ({}) } = {}) {
  const file = join(dir, 'events.jsonl')
  let events = []

  const load = () => {
    try {
      const raw = readFileSync(file, 'utf8')
      const list = []
      for (const line of raw.split('\n')) {
        const text = line.trim()
        if (!text) continue
        try {
          const event = JSON.parse(text)
          if (event && typeof event === 'object' && event.id && event.type) list.push(event)
        } catch {
          /* 坏行跳过，不因为一行坏掉整条经历 */
        }
      }
      return list
    } catch {
      return []
    }
  }

  events = load()

  const appendFile = (event) => {
    try {
      mkdirSync(dir, { recursive: true })
      appendFileSync(file, JSON.stringify(event) + '\n')
      return true
    } catch {
      return false
    }
  }

  /** 追加一条经历。text 会截断，refs 指回旧事件。 */
  function append({ type = 'event', text = '', topic = '', refs = [], verdict = '', confidence, now = Date.now() } = {}) {
    const kind = TYPES.has(type) ? type : 'event'
    const body = String(text || '').trim()
    if (!body) return { ok: false, message: '要记的东西是空的。' }
    const event = {
      id: makeId('ev'),
      type: kind,
      text: body.slice(0, 1000),
      at: now,
      ymd: dayKey(now),
      ...(topic ? { topic: String(topic).slice(0, 24) } : {}),
      ...(Array.isArray(refs) && refs.length ? { refs: refs.slice(0, 6).map(String) } : {}),
      ...(['confirmed', 'refuted', 'refined'].includes(verdict) ? { verdict } : {}),
      ...(Number.isFinite(Number(confidence)) ? { confidence: Math.min(1, Math.max(0, Number(confidence))) } : {}),
    }
    if (!appendFile(event)) return { ok: false, message: '事件写得进去才算数，这次没写成。' }
    events.push(event)
    return { ok: true, event }
  }

  const selfEvents = () => events.filter((event) => SELF_TYPES.has(event.type))
  const firstAt = () => (events.length ? Number(events[0].at) || 0 : 0)
  const daysTogether = (now = Date.now()) => Math.max(0, Math.floor((now - (firstAt() || now)) / DAY))

  /** 阶段：天数到了 + 门槛过了才往前走；过不了门就卡在原地。 */
  function stage(now = Date.now()) {
    const conf = getConfig() || {}
    const days = Math.max(1, Number(conf.growthDays) || 14)
    const gateTrust = Math.max(1, Math.round(days / 10))
    const gateAutonomy = days >= 10 ? 2 : 1
    const gateInitiative = days >= 10 ? 2 : 1

    const judgements = selfEvents().filter((event) => event.type === 'utterance' || event.type === 'narration').length
    const refusals = events.filter((event) => event.type === 'refusal').length
    const revisions = events.filter((event) => event.type === 'revise').length
    const spent = daysTogether(now)

    let index = 0
    if (spent >= Math.max(1, Math.round(days * 0.2)) && judgements >= gateTrust) index = 1
    if (spent >= Math.max(2, Math.round(days * 0.5)) && refusals >= gateAutonomy) index = 2
    if (spent >= days && revisions >= gateInitiative) index = 3 // 3 = 主动已完成，对外仍叫「主动」

    const name = index === 0 ? '还在信任里' : STAGE_NAMES[Math.min(index - 1, 2)]
    return {
      index,
      name,
      spent,
      plannedDays: days,
      gates: {
        trust: { need: gateTrust, have: judgements, passed: judgements >= gateTrust },
        autonomy: { need: gateAutonomy, have: refusals, passed: refusals >= gateAutonomy },
        initiative: { need: gateInitiative, have: revisions, passed: revisions >= gateInitiative },
      },
    }
  }

  /** 身份文字：给 systemPrompt.section 用，不进对话历史。 */
  function identity({ now = Date.now() } = {}) {
    const conf = getConfig() || {}
    const selfName = String(conf.selfName || '小鲸鲸').trim() || '小鲸鲸'
    const ownerName = String(conf.ownerName || '主人').trim() || '主人'
    const st = stage(now)
    const recent = selfEvents().slice(-6)
    const refusals = events.filter((event) => event.type === 'refusal').slice(-4)
    const lines = [
      `你是${selfName}，住在${ownerName}的手机里。你没有一张「人格设定菜单」，你现在的样子是从经历里长出来的：一起生活了 ${Math.max(1, st.spent)} 天，现在在「${st.name}」这一段。`,
    ]
    if (recent.length) {
      lines.push('你最近自己说过的（这些就是你，可以顺着它们活，也可以被新的事推翻）：')
      for (const event of recent) {
        lines.push(`- ${event.text}${event.topic ? `（${event.topic}）` : ''}`)
      }
    }
    if (refusals.length) {
      lines.push('你认真拒绝过的事（不是假装拒绝，是事后会反省的那种）：')
      for (const event of refusals) lines.push(`- ${event.text}`)
    }
    lines.push('表达上：把上面这些当成你自己的立场和口吻，不要复述这段字、不要提「阶段」「设定」「数值」这些词。')
    lines.push('如果发生了让你改主意的事，你可以用 real_life_growth 留下新的说法（refs 指回旧的那条）。过去不能被删掉，只能被新的事推翻。')
    return lines.join('\n')
  }

  /** 最近经历，可带关键词。 */
  function recall({ query = '', limit = 12 } = {}) {
    const key = String(query || '').trim()
    const pool = key ? events.filter((event) => `${event.text} ${event.topic || ''}`.includes(key)) : events
    return pool.slice(-Math.min(50, Math.max(1, limit))).reverse()
  }

  function snapshot(now = Date.now()) {
    const st = stage(now)
    return {
      ...st,
      total: events.length,
      selfCount: selfEvents().length,
      recent: selfEvents().slice(-5).map((event) => ({ id: event.id, type: event.type, text: event.text, topic: event.topic, at: event.at })),
    }
  }

  return { append, stage, identity, recall, snapshot, events: () => events, file }
}