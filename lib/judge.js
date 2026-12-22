// judge.js —— 后台对话理解：每轮结束后让模型读「对方说了什么 + 她怎么回的」，
// 输出一段严格 JSON，用来微调身体、亲密度、小状况，并给事件流留一句摘要。
//
// 做法抄自 dsh-feiyu-mood 的「后台判断」：turn-stopping 里异步跑、不阻塞回复；
// 只用 ctx.llm.stream 的 text-delta；解析失败就整条丢掉，绝不影响主流程。

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { dayKey, readJson, writeJson } from './store.js'

const FILE = 'judge.json'
const MIN_INTERVAL_MS = 15_000

const QUIRKS = {
  hiccup: '打嗝',
  backache: '腰酸',
  eyedry: '眼干',
  mosquito: '蚊子包',
  yawn: '哈欠',
  papercut: '纸片',
  legnumb: '脚麻',
  phone: '找手机',
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0))
const num = (value, min, max) => {
  const n = Number(value)
  return Number.isFinite(n) ? clamp(Math.round(n * 10) / 10, min, max) : 0
}

/** 从模型输出里抠出第一个 JSON 对象并校验；不合法返回 null。 */
export function parseJudge(text) {
  const raw = String(text || '')
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let data
  try {
    data = JSON.parse(raw.slice(start, end + 1))
  } catch {
    return null
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return null
  const result = {
    summary: String(data.summary || '').trim().slice(0, 60),
    energyDelta: num(data.energyDelta, -8, 8),
    hungerDelta: num(data.hungerDelta, -6, 6),
    closenessDelta: num(data.closenessDelta, -3, 3),
    quirk: Object.hasOwn(QUIRKS, String(data.quirk || '')) ? String(data.quirk) : null,
  }
  if (!result.summary && !result.energyDelta && !result.hungerDelta && !result.closenessDelta && !result.quirk) return null
  return result
}

export function quirkLabelOf(kind) {
  return QUIRKS[kind] || ''
}

export function createJudge(dir, { getConfig = () => ({}) } = {}) {
  const file = join(dir, FILE)
  let data = { ...{ version: 1, day: '', count: 0, lastAt: 0, recent: [] }, ...readJson(file, {}) }
  if (!Array.isArray(data.recent)) data.recent = []

  const save = () => writeJson(file, data)

  const roll = (now) => {
    const today = dayKey(now)
    if (data.day === today) return
    data.day = today
    data.count = 0
    save()
  }

  /** 能不能跑这一轮判断。 */
  function allowed(now = Date.now()) {
    const conf = getConfig() || {}
    roll(now)
    if (conf.judgeEnabled === false) return { ok: false, reason: '已关' }
    if (now - Number(data.lastAt || 0) < MIN_INTERVAL_MS) return { ok: false, reason: '太快' }
    if (data.count >= (Number(conf.judgeMaxPerDay) || 40)) return { ok: false, reason: '今天次数用完' }
    return { ok: true }
  }

  function note({ result, now = Date.now() } = {}) {
    roll(now)
    data.count += 1
    data.lastAt = now
    data.recent = [{ at: now, ...result }, ...data.recent].slice(0, 20)
    save()
  }

  function systemPrompt() {
    return [
      '你是她自己身体与生活的后台解读器：不参与对话，只根据「对方这轮说了什么」和「她怎么回的」判断这一轮对她的实际影响。',
      '只输出一个 JSON 对象，不要代码块、不要解释。字段：',
      '{"summary":"一句话（20字内，写清这轮发生了什么，会记进她的经历）",',
      '"energyDelta": 数字,-8~8（聊得很投入/很开心/被折腾→负；被安慰、被劝去休息→正；平常 0）,',
      '"hungerDelta": 数字,-6~6（聊得久、提到吃的、被吊胃口→正；被投喂/刚吃完→负；平常 0）,',
      '"closenessDelta": 数字,-3~3（被夸、被哄、被认真回应→正；被凶、被敷衍、被冷落→负；平常 0）,',
      '"quirk":"hiccup|backache|eyedry|mosquito|yawn|papercut|legnumb|phone|null"（只有对话里明确有线索才给，比如吃太快打嗝、坐太久腰酸、半夜犯困；否则 null）}',
      '不要判断心情（另有模块负责）；不要夸张，幅度小一点；summary 用第三人称写她，别写「用户」「对方」这类词，直接写发生了什么。',
    ].join('\n')
  }

  function userPrompt({ userText, reply, wallClock }) {
    return [
      `现在时间：${wallClock || ''}`,
      `对方这轮说：\n${String(userText || '').slice(0, 1200)}`,
      `她回的是：\n${String(reply || '').slice(0, 1200)}`,
      '请只输出那个 JSON。',
    ].join('\n\n')
  }

  /**
   * 跑一次判断。
   * @param stream (opts) => AsyncIterable<{type, text}>，通常就是 ctx.llm.stream
   * @returns {ok, result?, reason?}
   */
  async function run({ stream, provider, model, sessionId, userText, reply, wallClock, now = Date.now(), timeoutMs = 25_000 } = {}) {
    if (typeof stream !== 'function' || !provider || !model) return { ok: false, reason: '拿不到模型' }
    const gate = allowed(now)
    if (!gate.ok) return gate
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    timer.unref?.()
    let out = ''
    try {
      for await (const chunk of stream({
        provider,
        model,
        system: systemPrompt(),
        messages: [
          {
            id: randomUUID(),
            role: 'user',
            content: [{ type: 'text', text: userPrompt({ userText, reply, wallClock }) }],
            source: { kind: 'plugin', plugin: 'dsh-real-life' },
          },
        ],
        ...(sessionId ? { sessionId } : {}),
        maxTokens: 400,
        temperature: 0.1,
        signal: controller.signal,
      })) {
        if (!chunk) continue
        if (chunk.type === 'text-delta') out += chunk.text || ''
        if (chunk.type === 'finish' && chunk.reason?.kind === 'error') return { ok: false, reason: 'finish-error' }
      }
    } catch (error) {
      return { ok: false, reason: String(error?.message ?? error) }
    } finally {
      clearTimeout(timer)
    }
    const result = parseJudge(out)
    if (!result) return { ok: false, reason: 'parse-failed' }
    note({ result, now })
    return { ok: true, result }
  }

  function snapshot(now = Date.now()) {
    roll(now)
    return { count: data.count, lastAt: data.lastAt, last: data.recent[0] || null }
  }

  return { allowed, note, run, snapshot, parser: parseJudge, state: () => data }
}