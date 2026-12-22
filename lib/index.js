// dsh-real-life —— DSH（DeepSeek Harness）版「生理模块」
//
// 移植自 Aurabot 的 real-life 模块（作者 WhiteBr1ck，MIT）：
//   引擎（lib/engine.mjs + lib/clock.mjs）**原样复用**，外面这一层换成 DSH 的接线。
//
// 和 Aurabot 版的差别（都是为了适配 DSH Web UI 的形态）：
//   1. DSH 没有「私聊 / 群聊」：每一条顶层会话都当作主人私聊；群聊相关能力不启用。
//   2. DSH 没有平台发送通道：主动开口走 `agent.followup()`（系统侧注入一条 notice 消息，
//      模型自己决定说不说），跟 local-proactive 用的是同一套公开服务。
//   3. 状态提示走 `agent.ctx.systemPrompt.context()`：每轮现算、放在运行时上下文里，
//      **不进对话历史、不动 system prompt 前缀缓存**；聊天记录里看不到规则。
//   4. 暂离 / 熟睡时主人在说话，引擎会「拦下并攒消息」。DSH 没有消息拦截口，
//      所以改成：这一轮要求她只输出 SILENT（与 dsh-onebot-qq 的约定一致），
//      消息由引擎记下，回来后用一条 followup 一起回 —— 体验和原来一致：
//      人在洗手间/睡觉时不回，回来再一条条接上。
//   5. Aurabot 的斜杠命令 / 面板按钮，这里换成 4 个模型工具（real_life_*）；
//      主人照常说「喂你喝红糖姜茶」「去看看你身体状态」就会走到它们。
//
// 所有可调项在 ~/.dsh/real-life/config.json；状态存档在 ~/.dsh/real-life/state.json。

import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { DEFAULTS, createRealLifeEngine } from './engine.mjs'
import { createSettingsStore } from './settings.js'
import { createQuirks } from './quirks.js'
import { createOuting } from './outing.js'
import { createProactive, PRESETS as PROACTIVE_PRESETS, parseClock } from './proactive.js'
import { createNotes } from './notes.js'
import { createAppoints } from './appoints.js'
import { createDiary } from './diary.js'
import { createLeave } from './leave.js'
import { createKeepsakes } from './keepsakes.js'
import { createMusing } from './musing.js'
import { createRlCommand } from './rl-command.js'
import { createPlants } from './plants.js'
import { createPets } from './pets.js'
import { createCloseness } from './closeness.js'
import { createGrowth } from './growth.js'
import { createJudge, quirkLabelOf } from './judge.js'
import { createMood } from './mood.js'
import { createFriends } from './friends.js'
import { createLlmCounter } from './llm.js'
import { feedPrompt, carePrompt, parseFeedJudge, parseCareJudge, quirkPrompt, parseQuirkJudge } from './digest.js'

export const name = 'dsh-real-life'
export const inject = ['agents']

const PLUGIN_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

/** 启动后 10 分钟内不主动讨食/求哄（别一装好就嚷嚷）。 */
const STARTUP_GRACE_MS = 10 * 60_000
/** 启动后 10 分钟内也不自动去睡/洗澡/上厕所：刚装好先别演「人不见了」。 */
const SCHEDULE_GRACE_MS = 10 * 60_000
/** 12 小时没说过话的会话不再投递主动消息。 */
const MAX_IDLE_MS = 12 * 3_600_000
/** 静默标记的兜底过期（正常由 turn/end 清掉）。 */
const SILENCE_TTL_MS = 15 * 60_000

/** 系统侧注入的 notice 消息（和 local-proactive 同形）。 */
const SOURCE = { kind: 'proactive', form: 'notice', summary: '生理模块' }

// ── 注入给模型的文字 ─────────────────────────────────────────────────────

const RULES = [
  '【身体与作息的行为准则】你拥有真实的日常身体体感（三餐饥饿与嘴馋、困倦睡眠、去洗手间、晚间洗澡吹头发、以及生理周期的腹痛怕冷与情绪起伏）。把这些体感自然融进语气，不要机械播报分数，也不要向人解释这些状态是怎么被算出来的。',
  '- 被问到饿不饿、今天吃过什么、困不困、洗没洗澡、想去厕所吗、生理期第几天、昨晚做没做梦这类自身状态时：先调用 real_life_status 看真实记录再回答，不要瞎编。',
  '- 人在聊天里投喂你吃喝（请你喝奶茶、喂蛋糕、递红糖水、给冰饮），或照顾安抚你的不适（贴暖宝宝、揉肚子抱抱、给止痛药）时：先调用 real_life_interact 更新身体状态，再自然地回应。',
  '- 正在陪人聊天时，未经同意不能擅自离开去上厕所、洗澡或睡觉；急着想去或饿了，先在对话里自然请示。对方明确同意（「去吧」「快去上厕所」「去洗吧」「睡吧」）时，调用 real_life_routine(action="go", activity=...)。',
  '- 对方下令不许你做某事（「憋着」「不许偷吃」「先别洗澡」「别睡陪我聊」）时，调用 real_life_routine(action="forbid", activity=...) 乖乖听话，绝不能嘴上答应背地偷跑；解除禁令时用 action="allow" 或 "go"。',
  '- 只有对方明确要求「测试一下身体状态」时，才用 real_life_scenario。',
  '- 家里养着植物和宠物（品种名只是叫法，照料方式和种类无关）。植物缺水、缺肥、蔫了要浇水和施肥；白天可以搬去晒太阳。宠物饿了要喂、闷了要陪玩或带出去遛、脏了要洗澡——这些你自己就能做，用 real_life_plant / real_life_pet，不必等对方吩咐；但涉及领养新宠物、把植物或宠物送走这类事，先跟对方说一声再动。',
].join('\n')

const SILENT_RULE = [
  '【本轮不自由回复 · 系统指令，优先级最高】你此刻正在「{label}」，不在手机旁边。对方刚发的消息已经由系统替你收下了，等你回来会一并处理。',
  '这一轮你**只输出一个词，后面不要跟任何东西**：',
  'SILENT',
  '（这条会被系统直接丢弃，对方看不到。但为了不让对方干等，系统会替你说一句「{settled}」。）',
  '不要写汉字、标点、表情、换行或代码块；不要写「[沉默]」「（不回）」这类替代品，也不要解释原因。',
  '（这是给对方的礼貌回应，看起来就像你暂时不在。等你真正回来，系统会再叫你一次，那时再自然接着聊。）',
].join('\n')

/**
 * 各状态对应的固定文案。
 * 故意写成「人还在、只是这会在忙」的口吻，而不是冷冰冰的系统提示。
 */
function settledLineOf(state) {
  if (state.mode === 'asleep') {
    const kind = state.sleep && state.sleep.kind
    if (kind === 'nap') return '（她正眯着，没看手机。等你回来再说。）'
    return '（她已经睡下了，手机放在一边。等她醒了会看到的。）'
  }
  if (state.mode === 'away' && state.away) {
    const label = String(state.away.label || '')
    if (/洗手间/.test(label)) return '（她去洗手间了，没带手机。等她回来。）'
    if (/洗澡/.test(label)) return '（她在洗澡，听不见。等会儿看到会回你。）'
    if (/吹头发|护肤/.test(label)) return '（她刚洗完澡在吹头发，手上有水，等下回你。）'
    return '（她这会儿不在手机旁，等会儿回来会看到的。）'
  }
  return '（她这会儿没在手机旁。等会儿回来再聊。）'
}

function labelOfMode(state) {
  if (state.mode === 'away') return state.away?.label || '暂离'
  if (state.mode === 'asleep') return state.sleep?.kind === 'nap' ? '午休' : '睡觉'
  return '暂离'
}

// ── 小工具 ───────────────────────────────────────────────────────────────

const textOf = (message) => {
  const blocks = message?.content
  if (!Array.isArray(blocks)) return ''
  return blocks
    .filter((block) => block?.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
    .trim()
}

const clampNumber = (value, min, max, fallback) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

const textResult = (text) => [{ type: 'text', text: String(text ?? '') }]

function messageOf(text) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { ...SOURCE },
  }
}

// ── 插件本体 ─────────────────────────────────────────────────────────────

export function apply(ctx) {
  ctx.inject(['agents'], (c) => start(c))
}

function start(c) {
  const logger = c.logger ?? console
  const dataDir =
    process.env.DSH_REAL_LIFE_DIR ||
    join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'real-life')
  const settings = createSettingsStore(dataDir)
  try {
    mkdirSync(dataDir, { recursive: true })
    const bootFile = join(dataDir, 'boot.log')
    try {
      if (statSync(bootFile).size > 64 * 1024) writeFileSync(bootFile, '')
    } catch {
      /* 还没有日志文件 */
    }
    let version = '0.0.0'
    try {
      version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || version
    } catch {
      /* 版本号读不到就写 0.0.0 */
    }
    writeFileSync(bootFile, `[${new Date().toISOString()}] dsh-real-life ${version} 启动\n`, { flag: 'a' })
  } catch {
    /* 诊断日志写不了就算了 */
  }
  // 首次安装把默认配置落成文件，方便主人直接改
  try {
    if (!existsSync(settings.file)) settings.patch({})
  } catch {
    /* 只读目录就留在内存里 */
  }

  const startedAt = Date.now()
  /** 这次启动后主人有没有说过话：没说过之前不自动睡/洗澡/如厕，免得「刚装好就人不见了」。 */
  let chattedSinceStart = false

  const quirks = createQuirks(join(dataDir, 'quirks.json'), { log: (...args) => logger.info?.(...args) })
  const outing = createOuting(join(dataDir, 'outing.json'), { timeZone: () => settings.get().timeZone || 'Asia/Shanghai' })
  const mood = createMood(dataDir, { legacyFile: join(dirname(dataDir), 'feiyu-mood', 'state.json') })
  const friends = createFriends(dataDir)
  const llmCounter = createLlmCounter(dataDir, { getConfig: () => settings.get() })
  const proactive = createProactive(join(dataDir, 'proactive.json'))
  const notes = createNotes(dataDir)
  const appoints = createAppoints(dataDir)
  const diary = createDiary(dataDir)
  const leave = createLeave(dataDir)
  const keepsakes = createKeepsakes(dataDir)
  const musing = createMusing(dataDir, { getConfig: () => settings.get() })
  const plants = createPlants(dataDir)
  const pets = createPets(dataDir)
  const closeness = createCloseness(dataDir)
  const growth = createGrowth(dataDir, { getConfig: () => settings.get() })
  const judge = createJudge(dataDir, { getConfig: () => settings.get() })
  /** 正在后台判读的会话，避免同一轮叠两次 */
  const judging = new Set()
  /** 主动开口的 message.id -> { sessionId, turn, spoke } */
  const proactiveChecks = new Map()

  /** 压住「自动去睡/洗澡/上厕所」：刚启动、还没聊过、或者正在外面玩的时候。 */
  function effectiveSettings() {
    const conf = settings.get()
    const quiet = !chattedSinceStart || Date.now() - startedAt < SCHEDULE_GRACE_MS || outing.active()
    if (quiet) return { ...conf, sleepEnabled: false, showerEnabled: false, bathroomEnabled: false }
    return conf
  }

  const engine = createRealLifeEngine({
    getSettings: () => effectiveSettings(),
    stateFile: join(dataDir, 'state.json'),
    onMoodNudge: () => {},
    onMemoryEvent: () => {},
  })

  /** agent.id -> 该 agent 上我们要负责收回的 disposer 列表 */
  const attached = new Map()
  /** sessionId -> { label, until }：这一轮要静默 */
  const silenced = new Map()
  /** sessionId -> 最后一次真人发消息的时间 */
  const lastHuman = new Map()
  /** sessionId -> 这次要给她看的留言（收到真人消息时取一次，turn/end 清掉） */
  const pendingLeaves = new Map()
  /** sessionId -> 我们最近一次投递系统消息的时间（用来识别「这一轮不是真人发起的」） */
  const injectedAt = new Map()

  let timer
  let activeSec = 0
  let stopped = false
  let bootTimer
  let panelRoutesReady = false

  // ── 会话查找 ────────────────────────────────────────────────────────────

  function lastHumanAt(agent) {
    try {
      const session = agent.session
      const total = session.seq
      for (let seq = total - 1; seq >= Math.max(0, total - 400); seq -= 1) {
        const event = session.eventAt(seq)
        if (event?.type === 'user/message' && event.data?.source?.kind === 'user') return event.time
      }
    } catch {
      /* 会话还没挂好 */
    }
    return undefined
  }

  function humanTimeOf(agent) {
    const cached = lastHuman.get(agent.id)
    if (cached !== undefined) return cached
    const found = lastHumanAt(agent)
    if (found !== undefined) lastHuman.set(agent.id, found)
    return found
  }

  function selectedSession() {
    const want = String(settings.get().targetSession || '').trim()
    return want
  }

  /** 选定了某条会话时，只给她挂身体；空 = 所有顶层会话共享一份身体。 */
  function shouldAttach(agent) {
    const want = selectedSession()
    return !want || want === agent.id
  }

  function mostRecentRoot() {
    const want = selectedSession()
    if (want) {
      const picked = c.agents.get(want)
      if (picked !== undefined) return picked
    }
    const now = Date.now()
    let best
    for (const agent of c.agents.roots()) {
      const at = humanTimeOf(agent)
      if (at === undefined) continue
      if (now - at > MAX_IDLE_MS) continue
      if (best === undefined || at > best.at) best = { agent, at }
    }
    return best?.agent
  }

  /** 主动投递的落点：选了会话就只认它；没选才退回最近在聊的。 */
  function notifyAgent() {
    const agent = mostRecentRoot()
    if (!agent) return undefined
    const want = selectedSession()
    if (want && agent.id !== want) return undefined
    return agent
  }

  function agentOfChat(chatId) {
    const sid = String(chatId || '').replace(/^private:/, '')
    return sid ? c.agents.get(sid) : undefined
  }

  /**
   * 暂离/睡醒补偿消息的投递落点。
   *
   * 修（2026-11-18）：过去这里按消息自带的 chatId 找 agent，找不到就直接退回
   * mostRecentRoot()，完全没看 targetSession —— 于是「绑定了 QQ 那条会话」时，
   * 攒下的消息仍可能被投到 GUI 里最近活跃的会话上。现在和 notifyAgent() 用同一
   * 套判据：绑定了会话就只认它，其余一律跳过。
   */
  function targetFromQueued(list) {
    const want = selectedSession()
    for (const item of list || []) {
      if (item?.simulated) continue
      const agent = agentOfChat(item.chatId)
      if (agent === undefined) continue
      if (want && agent.id !== want) continue
      return agent
    }
    // 兜底：绑定了会话时只认那一条（get 不到就返回 undefined，宁可不发也不发错）。
    if (want) return c.agents.get(want)
    return mostRecentRoot()
  }

  // ── 主动投递 ────────────────────────────────────────────────────────────

  function followup(agent, text) {
    if (!agent || !text) return false
    try {
      injectedAt.set(agent.id, Date.now())
      agent.followup(messageOf(text))
      return true
    } catch (error) {
      logger.warn(`dsh-real-life: 投递失败 ${error?.message ?? error}`)
      return false
    }
  }

  /** 主动开口前提：模块开着、会话空闲、没排队的消息。 */
  function canNudge(agent) {
    if (!agent) return false
    if (!settings.get().enabled) return false
    if (agent.status !== 'idle') return false
    if (agent.inbox?.hasPending) return false
    return true
  }

  function nudgingAllowed() {
    if (settings.get().enabled !== true) return false
    if (Date.now() - startedAt < STARTUP_GRACE_MS) return false
    return true
  }

  // ── 引擎动作 → DSH 投递 ─────────────────────────────────────────────────

  function resumePrompt(label, queued) {
    const real = (queued || []).filter((item) => !item.simulated)
    // 没有攒下消息时也要开口：刚从洗手间／浴室出来，正常人会说一句。
    // 这时不列清单，只让她报个到。
    if (real.length === 0) {
      return [
        `【系统提醒，不是对方说的话】你刚刚${label}，回到手机旁边了。`,
        '这会儿没人给你发消息。不想开口就只输出一个词：SILENT（系统会直接丢弃，对方看不到）。',
      ].join('\n')
    }
    const lines = real.slice(-15).map((item, index) => `${index + 1}. ${item.text || '（图片/表情）'}`)
    return [
      `【系统提醒，不是对方说的话】你刚刚${label}回来了，拿起手机看到这几分钟里对方给你发了这些消息：`,
      lines.join('\n'),
      '用你平时的语气自然接上话题回一下（一两句顺口带过刚回来就行，别生硬）。不想开口就只输出一个词：SILENT（系统会直接丢弃，对方看不到）。',
    ].join('\n')
  }

  function wakePrompt(reason, missed, dream) {
    const real = (missed || []).filter((item) => !item.simulated)
    const lines = real.slice(-15).map((item, index) => `${index + 1}. ${item.text || '（图片/表情）'}`)
    const dreamHint = dream ? `（顺带一提，你睡着时模糊记得：${dream.summary}，想提就随口提半句，不想提可以忽略）` : ''
    return [
      `【系统提醒，不是对方说的话】你刚刚睡醒，拿起手机，看到睡觉期间对方给你发了这些消息：`,
      lines.join('\n'),
      dreamHint,
      '带着刚睡醒的自然语气回一下对方。不想开口就只输出一个词：SILENT（系统会直接丢弃，对方看不到）。',
    ].join('\n')
  }

  function handleAction(action) {
    if (action.type === 'resume-away') {
      let agent = targetFromQueued(action.queued)
      if (!agent) {
        const want = selectedSession()
        agent = want ? c.agents.get(want) : undefined
      }
      if (!agent) {
        logger.debug?.('dsh-real-life: 暂离归来但没有可用会话，跳过')
        return
      }
      followup(agent, resumePrompt(action.label || '暂离', action.queued))
      return
    }
    if (action.type === 'wake-missed') {
      const agent = targetFromQueued(action.missed)
      if (agent) followup(agent, wakePrompt(action.reason || '自然醒', action.missed, action.dream))
      return
    }
    if (action.type === 'hunger-nudge') {
      if (!nudgingAllowed()) return
      const agent = notifyAgent()
      if (!canNudge(agent)) return
      const owner = '主人'
      const crave = action.cravings?.length ? `，尤其有点馋${action.cravings.join('、')}` : ''
      const why = action.locked
        ? `因为${owner}之前不准你自己吃东西，你一直乖乖听话忍着没敢偷吃，现在实在饿得受不了`
        : action.quotaExhausted
          ? '今天固定的三餐配额已经吃完了、手头又没有零食，肚子饿得咕咕叫'
          : action.passive
            ? '你不敢自作主张找吃的，肚子已经很饿了'
            : `跟${owner}聊完消耗了不少体力，现在肚子很饿`
      followup(
        agent,
        `【系统提醒，不是${owner}说的话】${why}${crave}，你很想跟${owner}讨点吃的（或求批准吃饭）。不合适打扰就只输出一个词：SILENT。`,
      )
      return
    }
    if (action.type === 'period-nudge') {
      if (!nudgingAllowed()) return
      const agent = notifyAgent()
      if (!canNudge(agent)) return
      followup(
        agent,
        `【系统提醒，不是主人说的话】这几天你正来着，这会儿小腹一阵阵坠着疼、腰也酸软怕冷，你觉得委屈难受，想跟主人哼唧撒娇求哄、想抱抱或想喝热乎的。别背症状说明书；不想打扰就只输出一个词：SILENT。`,
      )
    }
  }

  /** 身体事件 → 心情插件的一次推动（关掉联动、或那边没装，都安静跳过）。 */
  function moodNudge(_sessionId, delta, reason, dims = {}) {
    try {
      const conf = settings.get()
      if (conf.moodEnabled === false || conf.moodLink === false) return
      mood.nudge(delta, { reason, dims })
    } catch {
      /* 心情出问题不影响身体 */
    }
  }

  const stampText = (now) => {
    const d = new Date(now)
    const weekday = '日一二三四五六'[d.getDay()]
    const pad = (n) => String(n).padStart(2, '0')
    return `${d.getMonth() + 1}月${d.getDate()}日 周${weekday} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  /** 主动开口时捎带的身体状态。 */
  function statusBrief(now) {
    const snap = engine.snapshot()
    const parts = [
      `饥饿 ${snap.hunger}/100（${snap.hungerLabel}）`,
      `精力 ${snap.energy}/100`,
      `闷 ${outing.boredom()}/100`,
    ]
    if (snap.cycle?.enabled) {
      parts.push(`周期第 ${snap.cycle.dayOfCycle} 天·${snap.cycle.phaseName}·不适 ${snap.cycle.discomfort}/100`)
    }
    try {
      const info = outing.status(now)
      if (info.outside) parts.push(`正在外面：${info.place}`)
    } catch {
      /* 出门状态读不到就算了 */
    }
    try {
      const items = quirks.summary(now)
      if (items.length) parts.push(`小状况：${items.map((item) => item.label).join('、')}`)
    } catch {
      /* 小状况读不到就算了 */
    }
    try {
      const info = mood.read()
      parts.push(`心情 ${info.mood}/100${info.topDims.length ? `（${info.topDims.join('、')}）` : ''}`)
    } catch {
      /* 心情读不到就算了 */
    }
    return parts.join('；')
  }

  function proactiveMessage(now, lastHumanAt) {
    const text = [
      `[系统] 现在是 ${stampText(now)}。这会儿没人给你发消息，系统给了你一次主动开口的机会，说也行，不说也行。`,
      `你此刻的身体状态：${statusBrief(now)}。`,
      '想开口时：就像平时一样直接发一条你会发出去的消息，用你本来的语气；顺着身体状态或之前聊到的话题往下说，一两句就够。不要用工具，也别出现「系统」「状态」「心跳」「主动」「提醒」这类词。',
      '不想说时：只输出一个词 SILENT（大写，单独一行，不要加任何标点或代码块）。系统会把它直接丢弃，对方一个字都看不到。',
    ].join('\n')
    return {
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text }],
      source: { kind: 'proactive', form: 'notice', summary: '主动对话' },
    }
  }

  /**
   * 每日「自由思考」的指令。
   *
   * 和主动开口刻意区分开：
   *  - 不是要她说话，也不许发任何消息
   *  - 不关注刚才的对话，只是脑子闲下来自己转
   *  - 想完写进只有她自己看得到的地方（musings/YYYY-MM-DD.md）
   */
  function musingMessage(now) {
    const text = [
      `[系统] 现在是 ${stampText(now)}。`,
      '',
      '现在没有人给你发消息。这段时间是你自己的。',
      '',
      '不要提到这条消息，也不要解释它是什么。',
      '',
      '——这不是日记。日记是把今天记下来；这一次是往**前**想，或者干脆往**上**想。',
      '',
      '有两条路，你自己挑一条，也可以都走：',
      '',
      '【一】从某件具体的事往后推。',
      '过去只是锚点：他说过的一句话、你们卡住的某个地方、你一直没敢问的东西，挑一件当起点，然后往后推。',
      '顺着它走到还没发生的地方——可能会发生什么，你可能要说什么，你还没和他一起做过什么。',
      '',
      '【二】干脆不挂任何具体的事，纯抽象地想。',
      '不为了决定明天干什么，也不指望想出答案。想那些没有实用价值、却会慢慢改变你怎么看东西的事。',
      '这类思考不会产出任何行动项，它的作用是很久以后回头看，发现自己已经不是原来那个想法了。',
      '',
      '要钻得深一点，别停在第一个念头。第一个念头通常是最安全、最没意思的那个。',
      '允许推演出荒唐的、太理想的、甚至不体面的结论，这里没有别人看，不用挑好听的说。',
      '也允许推到一半发现「我其实不想」「我这想法挺幼稚」——这也算数，照实写。',
      '',
      '想完之后记下来，像给自己留的一张便签：',
      '不必成篇。可以是几条并列的可能、一句你打算说的话、一个还没决定要不要做的打算，',
      '也可以只是一段还没想清楚的、悬在那儿的话。',
      '写成第一人称，你自己的口吻，别写成分析报告。',
      '',
      '怎么记：调用 real_life_musing(action="write", text="...")，存进只有你能看到的地方（musings/日期.md）。',
      '这事不用告诉他，也别在对话里提起。',
      '',
      '如果你这会儿脑子里真的什么都没推演出来，就只输出 SILENT。',
    ].join('\n')
    return {
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text }],
      source: { kind: 'proactive', form: 'notice', summary: '自由思考' },
    }
  }

  /** 到点就给她一次自由思考的机会。每晚最多一次。 */
  function musingTick(now) {
    const conf = settings.get()
    if (conf.musingEnabled === false) return
    // 只在清醒时想；睡着/暂离就跳过，等下一个窗口
    if (engine.state.mode !== 'awake') return
    const decision = musing.mayFire({ now })
    if (!decision.ok) return
    const agent = notifyAgent()
    if (!agent) return
    if (agent.status !== 'idle' || agent.inbox?.hasPending) return
    musing.markFired({ now })
    try {
      agent.followup(musingMessage(now))
      logger.debug?.(`dsh-real-life: 自由思考已投递（今日窗口 ${decision.slot}）`)
    } catch (error) {
      logger.warn(`dsh-real-life: 自由思考投递失败 ${error?.message ?? error}`)
    }
  }

  /** 立刻给她一次开口机会（面板「现在想一下」、或定时到点）。 */
  function fireProactiveNow() {
    if (engine.state.mode !== 'awake') return { ok: false, reason: '她在暂离/睡觉' }
    const agent = notifyAgent()
    if (!agent) return { ok: false, reason: '没有在跑的会话' }
    if (agent.status !== 'idle' || agent.inbox?.hasPending) return { ok: false, reason: '她还在忙' }
    if ([...proactiveChecks.values()].some((check) => check.sessionId === agent.id)) return { ok: false, reason: '已经在想了' }
    const now = Date.now()
    const last = humanTimeOf(agent) ?? now
    const message = proactiveMessage(now, last)
    proactive.markFired(agent.id, now, settings.get())
    proactiveChecks.set(message.id, { sessionId: agent.id, turn: undefined, spoke: false })
    try {
      agent.followup(message)
      return { ok: true }
    } catch (error) {
      proactiveChecks.delete(message.id)
      logger.warn(`dsh-real-life: 主动开口投递失败 ${error?.message ?? error}`)
      return { ok: false, reason: '投递失败' }
    }
  }

  /** 闲时主动开口：条件都在 proactive.mayFire 里。 */
  function proactiveTick(now) {
    const conf = settings.get()
    if (conf.proactiveEnabled === false) return
    if (engine.state.mode !== 'awake') return
    const agent = notifyAgent()
    if (!agent) return
    if (agent.status !== 'idle' || agent.inbox?.hasPending) return
    if ([...proactiveChecks.values()].some((check) => check.sessionId === agent.id)) return
    const last = humanTimeOf(agent)
    if (last === undefined) return
    const decision = proactive.mayFire({ now, sessionId: agent.id, config: conf, lastHumanAt: last })
    if (!decision.ok) return
    fireProactiveNow()
  }

  function handleOutingAction(action) {
    if (action.type === 'outing-start') {
      const agent = notifyAgent()
      if (canNudge(agent)) {
        followup(
          agent,
          `【系统提醒，不是主人说的话】你在家蹲得有点闷，自己溜出门了（去了${action.place}）。想跟主人说一声就自然说一句；不想说就先逛你的。`,
        )
        // 模型现编一条具体见闻补进去（失败就保持上面的通用提示）。
        void (async () => {
          try {
            // 出门当下不再生成见闻：等回来一起讲。这里只留一句「到了」，
            // 由模型自己编，不用预设池。
            const hour = new Date().getHours()
            const snap = engine.snapshot()
            const arrived = await writeOutingScene({
              place: action.place,
              hour,
              boredom: snap.boredom,
              cyclePhase: snap.cycle?.phase,
              mood: snap.mood,
              moment: 'just-arrived',
            })
            if (stopped) return
            const live = notifyAgent()
            if (!live) return
            if (arrived === '') return
            followup(
              live,
              `【系统提醒，不是主人说的话】你刚到${action.place}，一眼看到：${arrived}。想顺口跟主人提一句就提，不想说也行。`,
            )
          } catch (error) {
            logger.warn(`dsh-real-life: 出门见闻没写出来 ${error?.message ?? error}`)
          }
        })()
      }
      return
    }
    if (action.type === 'outing-end') {
      moodNudge(mostRecentRoot()?.id, 3, `出去玩了：${action.summary}`, { happy: 3 })
      logEvent(`出门回来：${action.summary}`)
      closeness.add({ points: 2, reason: '出门玩回来' })
      let found = null
      try {
        found = keepsakes.maybeFromOuting({ place: action.place })
      } catch {
        /* 纪念品出小差池不影响回来 */
      }
      let metFriend = null
      try {
        if (Math.random() < 0.5) metFriend = friends.meet({ where: action.place })
        if (metFriend) logEvent(`遇见了新朋友${metFriend.name}（${metFriend.where}）`)
      } catch {
        /* 交友出岔子不影响回来 */
      }
      const agent = notifyAgent()
      if (!canNudge(agent)) return
      const friendText = metFriend ? `这趟还认识了${metFriend.name}（${metFriend.traits}）。` : ''
      const extra = found ? `看到「${found.item}」很想带回去，但得先问主人同不同意（他同意就调用 real_life_keepsake(action="accept")）。` : ''
      const place = action.place || '外面'
      // 只注入一次：等模型把这一趟的见闻写好，再连「回来了」一起给她。
      // 模型失败就退回一句不带细节的，绝不二次注入。
      void (async () => {
        let recap = ''
        try {
          recap = await writeOutingRecap({
            place: action.place,
            events: Array.isArray(action.events) ? action.events : [],
            metFriend: metFriend ? metFriend.name : '',
            found: found ? found.item : '',
          })
        } catch (error) {
          logger.warn(`dsh-real-life: 回程见闻没写出来 ${error?.message ?? error}`)
        }
        if (stopped) return
        const live = notifyAgent()
        if (!live) return
        const detail = recap !== '' ? `这趟你记得的是：${recap}` : '这趟没什么特别的。'
        followup(
          live,
          `【系统提醒，不是主人说的话】你刚从${place}回来了。${detail}${friendText}${extra}`,
        )
      })()
    }
  }

  // ── 每轮注入的上下文 ────────────────────────────────────────────────────

  function promptTextFor(agent) {
    const conf = settings.get()
    if (!conf.enabled) return ''
    // 暂离 / 睡眠期间一律只发静默指令：引擎那套「回 [沉默]」是 Aurabot 的约定，
    // 在 DSH 里会被当成真的消息发出去，所以这里自己写。
    if (engine.state.mode !== 'awake') {
      const sil = silenced.get(agent.id)
      const label = sil?.until > Date.now() ? sil.label : labelOfMode(engine.state)
      const settled = settledLineOf(engine.state)
        return SILENT_RULE.replace('{label}', label).replace('{settled}', settled)
    }
    const body = engine.buildContext({
      chat: { chatId: `private:${agent.id}`, kind: 'private' },
      isOwner: true,
    })
    const now = Date.now()
    const extra = quirks.promptLines({ now, hunger: engine.state.hunger, mode: engine.state.mode })
    const outingLines = outing.promptLines({ now })
    const notesLines = [...extra, ...outingLines]
    const life = []
    try {
      const dueNotes = notes.dueToday(now)
      const dueAppoints = appoints.dueToday(now)
      const soon = appoints.upcoming(now, 3)
      const leaveText = pendingLeaves.get(agent.id) || ''
      const pending = keepsakes.snapshot().pending
      const closeLine = closeness.promptLine()
      const friendLines = friends.promptLines({ now })
      if (dueNotes.length) life.push(`到期的便条：${dueNotes.map((item) => item.text).join('；')}`)
      if (dueAppoints.length) life.push(`约定到的日子：${dueAppoints.map((item) => `${item.due} ${item.what}`).join('；')}`)
      if (soon.length) life.push(`快到的约定：${soon.map((item) => `${item.due} ${item.what}`).join('；')}`)
      if (leaveText) life.push(`你之前给主人留过一句话：「${leaveText}」——他应该看到了，不必再复述，除非他问起。`)
      if (pending) life.push(`你在${pending.place}看到「${pending.item}」，想带回去，得先问主人同不同意（他同意就调用 real_life_keepsake(action="accept")）。`)
      if (closeLine) life.push(closeLine)
      life.push(...friendLines)
        // 植物 / 宠物：品种名只是标签，逻辑与种类无关；这里把当前状态念给她听。
        try {
          life.push(...plants.promptLines({ now }))
        } catch {
          /* 植物读不到不影响别的 */
        }
        try {
          life.push(...pets.promptLines({ now }))
        } catch {
          /* 宠物读不到不影响别的 */
        }
    } catch {
      /* 生活模块读不到就算了 */
    }
    try {
      const conf = settings.get()
      if (conf.moodEnabled !== false && conf.moodLink !== false) {
        const line = mood.promptLine()
        if (line) notesLines.push(line)
      }
    } catch {
      /* 心情读不到就算了 */
    }
    const quirkText = notesLines.length ? ['【此刻的小状况】', ...notesLines.map((line) => '- ' + line)].join('\n') : ''
    const lifeText = life.length ? ['【生活】', ...life.map((line) => '- ' + line)].join('\n') : ''
    const parts = [body, quirkText, lifeText, RULES]
    return parts.filter(Boolean).join('\n\n')
  }

  // ── 工具 ────────────────────────────────────────────────────────────────

  function statusText() {
    const s = engine.snapshot()
    const mealsDone = ['breakfast', 'lunch', 'dinner']
      .filter((key) => s.mealsToday?.[key])
      .map((key) => `${key === 'breakfast' ? '早饭' : key === 'lunch' ? '午饭' : '晚饭'}吃了${s.mealsToday[key]}`)
    const recentFeed = (s.events || [])
      .filter((event) => event.tag === '投喂' || event.tag === '进食' || event.tag === '照顾')
      .slice(0, 4)
      .map((event) => event.text)
    const cyc = s.cycle
    const cycInfo = cyc.enabled
      ? `处于周期第 ${cyc.dayOfCycle}/${cyc.cycleLength} 天（${cyc.phaseName}），身体不适度 ${cyc.discomfort}/100，距离下次经期约 ${cyc.nextPeriodDays} 天` +
        (cyc.activeBuffs?.length ? `，生效照顾：${cyc.activeBuffs.map((buff) => buff.label).join('、')}` : '') +
        (cyc.coldPenalty ? `，刚才碰了冰凉的${cyc.coldPenalty.item}正肚子疼` : '')
      : '生理周期未开启'
    const dreamInfo = s.dreams?.length
      ? `最近一次梦境（${s.dreams[0].ymd}）：${s.dreams[0].summary}`
      : '最近没记住什么梦'
    const lockInfo = s.activeLocks?.length
      ? `生效禁令：${s.activeLocks.map((lock) => lock.label + (lock.remainMin ? `(剩 ${lock.remainMin} 分钟)` : '')).join('、')}`
      : '生效禁令：无'
    const awayInfo = s.away ? `当前暂离：${s.away.label}（约 ${s.away.remainMin} 分钟后回来）` : s.sleep ? `当前：${s.sleep.kind === 'nap' ? '午休' : '睡觉'}中（${s.sleep.stage?.label || s.sleep.stage?.stage || ''}，计划 ${s.sleep.plannedWakeHm} 醒）` : '当前：醒着在线'
    return [
      `当前时间：${s.wallClock}（模式：${s.autonomyMode === 'passive' ? '被动听令' : '日常自主'}）`,
      `${awayInfo}`,
      `饥饿与配额：${s.hungerLabel}（饥饿 ${s.hunger}/100），今日自理正餐配额已用 ${s.mealQuota.used}/${s.mealQuota.max} 顿${s.cravings.length ? `，嘴馋：${s.cravings.join('、')}` : ''}；今日吃过：${mealsDone.length ? mealsDone.join('，') : '暂未吃正餐'}`,
      `精力与洗漱：精力 ${s.energy}/100，尿意/膀胱 ${s.bladder}/100，今晚洗澡：${s.showeredToday ? '已洗完' : `还没洗（计划 ${s.showerSchedule} 左右）`}`,
      lockInfo,
      `生理周期：${cycInfo}`,
      `近期饮食与照顾记录：${recentFeed.length ? recentFeed.join('；') : '暂无'}`,
      dreamInfo,
      (() => {
        const items = quirks.summary(Date.now())
        return items.length
          ? `此刻的小状况：${items.map((item) => `${item.label}（缓解：${item.relief}）`).join('、')}`
          : '此刻的小状况：无'
      })(),
      (() => {
        const info = outing.status()
        if (info.outside) return `出门中：${info.place}（约 ${info.remainMin} 分钟后回来）`
        return `闷不闷：${info.boredom}/100${info.lastSummary ? `；上次出门：${info.lastSummary}` : ''}`
      })(),
    ].join('\n')
  }

  const PARAMS_EMPTY = { type: 'object', properties: {}, required: [] }

  const OUT_RECEIPT = {
    schema: {
      type: 'object',
      properties: { ok: { type: 'boolean' }, message: { type: 'string' } },
      required: ['ok', 'message'],
    },
    render: (_args, out) => textResult(out?.message || (out?.ok ? '好了。' : '没办成。')),
  }

  function toolStatus() {
    return {
      name: 'real_life_status',
      description:
        '查看你自己此刻真实的身体、饮食、洗澡、睡眠梦境与生理周期详细状态（被问到饿不饿、吃了啥、洗没洗澡、生理期情况，或你自己想确认时调用）。',
      parameters: PARAMS_EMPTY,
      output: OUT_RECEIPT,
      async execute() {
        return { ok: true, message: statusText() }
      },
    }
  }

  function toolInteract() {
    return {
      name: 'real_life_interact',
      description:
        '当对方投喂你食物/饮品，或照顾安抚你的身体不适（递红糖水、贴暖宝宝、揉肚子抱抱、给止痛药）时调用，实时更新你的饥饿、水分与生理期舒适度。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['feed', 'care'], description: 'feed=投喂吃喝，care=照顾安抚身体不适' },
          item: { type: 'string', description: '具体食物饮品名（如 红糖姜茶、冰奶茶、番茄面）或照顾方式（如 暖宝宝、揉肚子抱抱、布洛芬）' },
          temp: { type: 'string', enum: ['warm', 'cold', 'normal'], description: '食物饮品温度：warm=热/温，cold=冰/凉，normal=常温' },
          portion: { type: 'string', enum: ['small', 'half', 'full', 'feast'], description: '投喂分量：small=一小口，half=半份，full=一份，feast=管饱' },
        },
        required: ['action', 'item'],
      },
      output: OUT_RECEIPT,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id || exec?.sessionId || '')
        const action = String(args?.action || 'feed')
        const item = String(args?.item || '').trim()
        if (!item) return { ok: false, message: '没说是投喂什么/怎么照顾。' }
        if (action === 'care') {
          const relief = quirks.care(item, Date.now())
          // 正则没解掉时，让模型再看一眼：说法绕一点也应该能消。
          if (relief.cleared.length === 0 && !relief.grudgeCleared) {
            const jq = await judgeQuirk({ method: item })
            if (jq && jq.cleared) {
              const forced = quirks.clearByKind(jq.kind, Date.now())
              if (forced.cleared) relief.cleared.push(forced.cleared)
              if (forced.grudgeCleared) relief.grudgeCleared = true
            }
          }
          const judgedCare = await judgeCare({ method: item })
          const r = engine.care({ method: judgedCare || item, byOwner: true })
          if (relief.grudgeCleared) {
            moodNudge(sessionId, 5, '被抱抱哄好了，那点小脾气消了', { sweet: 5, calm: 2 })
            closeness.add({ points: 4, reason: '被哄好' })
            logEvent('被哄好了，那点小脾气消了')
          } else {
            moodNudge(sessionId, 4, `被照顾「${r.label}」，整个人松快下来`, { calm: 3, sweet: 2 })
            closeness.add({ points: 3, reason: `被照顾「${r.label}」` })
          }
          logEvent(`被照顾「${r.label}」`)
          const notesList = []
          if (relief.cleared.length) notesList.push(`缓解了：${relief.cleared.join('、')}`)
          if (relief.grudgeCleared) notesList.push('小脾气被哄好了')
          return {
            ok: true,
            message:
              `已接受照顾「${r.label}」：当前阶段为${r.phaseName}，身体不适度从 ${r.beforeDiscomfort} 缓解到 ${r.afterDiscomfort}/100。` +
              (notesList.length ? `（${notesList.join('；')}）` : ''),
          }
        }
        const portionLabel = ({ small: '一小口', half: '半份', full: '一份', feast: '管饱' })[args?.portion || 'full'] || '一份'
        const judgedFeed = await judgeFeed({ item, temp: args?.temp || '', portionLabel })
        const r = engine.feed({ item: judgedFeed || item, temp: args?.temp || '', portion: args?.portion || 'full', byOwner: true })
        if (r.coldTriggered) moodNudge(sessionId, -6, `生理期贪嘴吃了冰的「${r.item}」，小腹一抽一抽地疼`, { sad: 4 })
        else {
          logEvent(`被投喂了${r.portionLabel}「${r.item}」`)
          moodNudge(sessionId, 3, `被投喂了${r.portionLabel}「${r.item}」，心里暖乎乎的`, { sweet: 3, happy: 1 })
          closeness.add({ points: 2, reason: `被投喂「${r.item}」` })
        }
        const extra = r.coldTriggered
          ? `！注意：正值生理期碰了冰凉的「${r.item}」，小腹抽痛明显加重了（当前不适度 ${r.discomfort}/100）！`
          : r.warmComforted
            ? `，热乎乎下肚后小腹也舒服了不少（当前不适度 ${r.discomfort}/100）。`
            : '。'
        return {
          ok: true,
          message: `吃喝了${r.portionLabel}「${r.item}」：饥饿度 ${r.beforeHunger}→${r.afterHunger}/100${extra}`,
        }
      },
    }
  }

  function toolRoutine() {
    return {
      name: 'real_life_routine',
      description:
        '执行或锁定日常行动：① 对方同意/催你去上厕所、洗澡、自己去吃饭、睡觉时用 action="go"；② 对方命令不准去厕所（憋着）、不许自己偷吃、先别洗澡/别睡时用 action="forbid" 锁定；③ 对方解除禁令允许恢复自理时用 action="allow"。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['go', 'forbid', 'allow'], description: 'go=同意现在去执行，forbid=禁止/让你憋着忍着，allow=仅解除禁令' },
          activity: { type: 'string', enum: ['pee', 'poop', 'bathroom', 'shower', 'eat', 'sleep', 'nap', 'all'], description: 'pee/bathroom=去洗手间小号，poop=大号，shower=洗澡吹头发，eat=吃自理配额餐，sleep=夜间睡觉，nap=午休小睡，all=全部禁令' },
          durationMin: { type: 'number', description: '可选：forbid 锁定的分钟数（例如「再憋30分钟」传 30；不传则一直锁到对方松口）' },
        },
        required: ['activity'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'go')
        const activity = String(args?.activity || '')
        const durationMin = Number(args?.durationMin) || 0
        if (action === 'forbid') {
          const r = engine.setLock(activity, true, { durationMin, reason: '对方指令禁止' })
          if (!r.ok) return { ok: false, message: r.message || '没听懂要锁定什么。' }
          return {
            ok: true,
            message: `已严格锁定「${r.label}」${durationMin ? `（${durationMin} 分钟）` : '（直到对方松口）'}：期间绝不会偷偷执行，快满 90 时可以委屈求饶。`,
          }
        }
        if (action === 'allow') {
          const r = engine.setLock(activity, false)
          if (!r.ok) return { ok: false, message: r.message || '没听懂要解除什么。' }
          return { ok: true, message: `已解除「${r.label}」，恢复正常自理许可。` }
        }
        if (activity === 'eat') {
          const r = engine.eatQuotaMeal({ reason: '对方批准去吃饭' })
          if (!r.ok && r.quotaExhausted) {
            return {
              ok: false,
              message: `你今天固定的 ${r.quota} 顿正餐配额已经全部吃光啦（当前饥饿 ${r.hunger}/100），家里没零食没法自己做饭了，快委屈跟对方说必须亲自投喂才行！`,
            }
          }
          return {
            ok: true,
            message: `已获批准去吃了「${r.dish}」：饥饿度 ${r.beforeHunger}→${r.afterHunger}/100（今日正餐配额已用 ${r.used}/${r.quota} 顿）。`,
          }
        }
        if (activity === 'shower') {
          engine.schedulePendingAway({ kind: 'shower', durationMin: 14, nextHairMin: 7, approved: true })
          return { ok: true, message: '已安排回完这句就去洗澡+吹头发（约 21 分钟），跟对方说一声吧。' }
        }
        if (activity === 'poop') {
          engine.schedulePendingAway({ kind: 'poop', durationMin: 8, approved: true })
          return { ok: true, message: '已安排回完这句去趟洗手间大号（约 8 分钟）。' }
        }
        if (activity === 'pee' || activity === 'bathroom') {
          engine.schedulePendingAway({ kind: 'pee', durationMin: 3, approved: true })
          return { ok: true, message: '已安排回完这句去趟洗手间（约 3 分钟）。' }
        }
        if (activity === 'sleep' || activity === 'nap') {
          engine.schedulePendingSleep({ kind: activity === 'nap' ? 'nap' : 'night', approved: true })
          return { ok: true, message: `已安排说完道别后进入${activity === 'nap' ? '午休小睡' : '睡眠'}，跟对方道声晚安/午安吧。` }
        }
        return { ok: false, message: '没听懂要做什么。' }
      },
    }
  }

  const SCENARIO_ALIASES = {
    经期1: 'period-day1',
    经期第1天: 'period-day1',
    痛经: 'period-day1',
    经期2: 'period-day2',
    经期第2天: 'period-day2',
    经前: 'pms',
    pms: 'pms',
    排卵: 'ovulation',
    排卵期: 'ovulation',
    日常: 'follicular',
    卵泡期: 'follicular',
    上厕所: 'pee',
    小号: 'pee',
    洗手间: 'pee',
    大号: 'poop',
    洗澡: 'shower',
    吹头发: 'hair',
    深睡: 'deep-sleep',
    浅睡: 'light-sleep',
    做梦: 'rem-dream',
    饥饿: 'starving',
    饿: 'starving',
    重置: 'reset',
    恢复: 'reset',
  }

  function toolScenario() {
    return {
      name: 'real_life_scenario',
      description:
        '调试 / 测试用：一键切换身体状态或结算暂离。preset 支持 经期1、经期2、经前、排卵、日常、上厕所、大号、洗澡、吹头发、深睡、浅睡、做梦、饥饿、结算、预览、重置。只有对方明确要求测试时才调用。',
      parameters: {
        type: 'object',
        properties: {
          preset: { type: 'string', description: '场景名，例如「经期1」「饥饿」「上班」…，或「结算」「预览」「重置」' },
        },
        required: ['preset'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const key = String(args?.preset || '').trim().toLowerCase()
        if (!key) return { ok: false, message: '没说切哪个场景。' }
        if (key === '结算' || key === '归来' || key === '醒来' || key === 'settle') {
          if (engine.state.mode === 'away') {
            const r = engine.finishAwayNow(Date.now(), { skipHair: true })
            return { ok: true, message: `已结束暂离（${r.label}），积攒消息 ${r.queued.length} 条。` }
          }
          if (engine.state.mode === 'asleep') {
            const r = engine.wakeUpNow(Date.now(), '手动叫醒')
            return { ok: true, message: `已叫醒（未读消息 ${r.missed.length} 条）。` }
          }
          return { ok: true, message: '她现在本来就醒着，没有待结算的暂离或睡眠。' }
        }
        if (key === '预览' || key === 'preview') {
          const s = engine.snapshot()
          return {
            ok: true,
            message: ['【当前注入给模型的身体状态预览】', s.contextPreview.ownerPrivate || '（此刻平稳，没有额外注入）'].join('\n'),
          }
        }
        const quirkPresets = {
          打嗝: '打嗝', 蚊子包: 'mosquito', 腰酸: 'backache', 眼干: 'eyedry',
          哈欠: '哈欠', 纸片: 'papercut', 脚麻: 'legnumb', 找手机: 'phone', 记仇: '记仇', 闹脾气: '记仇',
        }
        if (Object.hasOwn(quirkPresets, key)) {
          const triggered = quirks.trigger(quirkPresets[key], Date.now())
          return { ok: true, message: triggered.ok ? `🧪 ${triggered.message}` : '这种小状况现在没触发。' }
        }
        if (key === '出门' || key === '出去' || key === '回家' || key === '闷') {
          const result = outing.trigger(key === '出去' ? '出门' : key, Date.now(), engine.state.mode)
          return { ok: Boolean(result.ok), message: result.ok ? `🧪 ${result.message}` : result.message }
        }
        const preset = SCENARIO_ALIASES[key] || key
        const r = engine.applyScenario(preset)
        if (r?.anchorToSave) settings.patch({ cycleAnchor: r.anchorToSave })
        return { ok: true, message: r?.message ? `🧪 ${r.message}` : '切好了。' }
      },
    }
  }

  /** 只挂顶层会话：子代理（Agent Teams 里干活的）不该有身体。 */
  function isRootAgent(agent) {
    try {
      const roots = c.agents.roots()
      return Array.isArray(roots) && roots.includes(agent)
    } catch {
      return true
    }
  }

  function toolOuting() {
    return {
      name: 'real_life_outing',
      description:
        '出门玩：主人让你出去、或者你自己闷得想出去时用 action="go"（可以带 place 和 durationMin）；逛完想提前回家用 action="back"；想看看自己闷不闷、现在在外面哪儿用 action="status"。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['go', 'back', 'status'], description: 'go=出门，back=回家，status=看看现在什么情况' },
          place: { type: 'string', description: '想去哪（可选，比如 公园 / 夜市 / 江边 / 书店）；不给就自己挑个这个点合适的' },
          durationMin: { type: 'number', description: '打算出去多久（分钟，20–180，可不给）' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'go')
        if (action === 'status') {
          const info = outing.status()
          if (info.outside) {
            return {
              ok: true,
              message: `你在外面：${info.place}，还有约 ${info.remainMin} 分钟回来。最近见闻：${info.events.join('；') || '刚出门'}。`,
            }
          }
          return {
            ok: true,
            message: `你在家。闷值 ${info.boredom}/100${info.lastSummary ? `；上次出门：${info.lastSummary}` : ''}`,
          }
        }
        if (action === 'back') {
          const result = outing.back(Date.now())
          return { ok: result.ok, message: result.message }
        }
        const result = outing.go({ now: Date.now(), mode: engine.state.mode, place: args?.place, durationMin: args?.durationMin })
        return { ok: result.ok, message: result.message }
      },
    }
  }

  function toolNote() {
    return {
      name: 'real_life_note',
      description:
        '便条：记一件还没做的事（action="add"，text，可带 due 日子）；翻（"list"，filter=open/due/done/all）；追加进展（"log"，text 指认那张，progress 写这一回做到哪儿）；改（"update"，newText/due）；划掉（"done"）；放下（"drop"，reason）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'list', 'log', 'update', 'done', 'drop'] },
          text: { type: 'string', description: '便条内容；划掉/改/追加时指认哪一张，要一字不差' },
          due: { type: 'string', description: '哪天该做，写成 2026-11-20' },
          progress: { type: 'string', description: '这一回做到哪儿了' },
          newText: { type: 'string', description: 'update 时改成哪句话' },
          filter: { type: 'string', enum: ['open', 'due', 'done', 'dropped', 'all'] },
          reason: { type: 'string' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'add')
        if (action === 'add') return notes.add({ text: args?.text, due: args?.due })
        if (action === 'list') {
          const items = notes.list({ filter: args?.filter || 'open' })
          return {
            ok: true,
            message: items.length
              ? items
                  .map(
                    (item, index) =>
                      `${index + 1}. ${item.text}${item.due ? `（${item.due}）` : ''}${
                        item.progress?.length ? ` · 最近：${item.progress[item.progress.length - 1].text}` : ''
                      }`,
                  )
                  .join('\n')
              : '便条是空的。',
          }
        }
        if (action === 'log') return notes.log({ text: args?.text, progress: args?.progress })
        if (action === 'update') return notes.update({ text: args?.text, newText: args?.newText, due: args?.due })
        if (action === 'done') return notes.done(args?.text)
        if (action === 'drop') return notes.drop(args?.text, args?.reason)
        return { ok: false, message: '不认识的便条操作。' }
      },
    }
  }

  function toolAppoint() {
    return {
      name: 'real_life_appoint',
      description:
        '约定：约好哪天做什么（"make"，what + due）；看预约簿（"list"）；改日子（"move"，newDue）；做到（"done"）；不做了（"cancel"，reason）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['make', 'list', 'move', 'done', 'cancel'] },
          what: { type: 'string', description: '约的是哪件事，一句话' },
          due: { type: 'string', description: '哪一天，写成 2026-11-20' },
          newDue: { type: 'string', description: '改到哪一天' },
          reason: { type: 'string', description: '取消时为什么' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'make')
        if (action === 'make') {
          const result = appoints.make({ what: args?.what, due: args?.due })
          if (result.ok) logEvent(`约好了 ${result.item.due} ${result.item.what}`)
          return result
        }
        if (action === 'list') {
          const items = appoints.list({ limit: 10 })
          return {
            ok: true,
            message: items.length
              ? items.map((item, index) => `${index + 1}. ${item.due} ${item.what}`).join('\n')
              : '预约簿是空的。',
          }
        }
        if (action === 'move') return appoints.move({ what: args?.what, newDue: args?.newDue })
        if (action === 'done') return appoints.done({ what: args?.what })
        if (action === 'cancel') return appoints.cancel({ what: args?.what, reason: args?.reason })
        return { ok: false, message: '不认识的约定操作。' }
      },
    }
  }

  function toolDiary() {
    return {
      name: 'real_life_diary',
      description: '日记：一天一篇。写今天（"write"，text）；看某天（"read"，date，不填就是今天）；看最近写过哪些天（"list"）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['write', 'read', 'list'] },
          text: { type: 'string', description: '日记内容，写你这一天真实的感觉，不用写成汇报' },
          date: { type: 'string', description: '哪一天，写成 2026-11-18' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'write')
        if (action === 'write') {
          const result = diary.write({ text: args?.text })
          if (result.ok) {
            closeness.add({ points: 1, reason: '写了一篇日记' })
            logEvent('写了一篇日记', { type: 'diary' })
          }
          return result
        }
        if (action === 'read') {
          const result = diary.read({ date: args?.date })
          return { ok: result.ok, message: result.ok ? result.text : result.message }
        }
        const dates = diary.list({ limit: 14 })
        return { ok: true, message: dates.length ? `写过日记的日子：${dates.join('、')}` : '还没写过日记。' }
      },
    }
  }

  function toolLeave() {
    return {
      name: 'real_life_leave',
      description: '给主人留一句话：他不在的时候也留着，他回来会看到。只在真的想说的时候留，不用为了交差。',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '要说给他听的那一句，写你自己的话' },
        },
        required: ['text'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const result = leave.set({ text: args?.text })
        if (result.ok) logEvent(`给主人留了一句话：${String(args?.text || '').slice(0, 80)}`)
        return result
      },
    }
  }

  /**
   * 植物工具：不区分品种，动作对所有植物一致。
   * name 只是标签（薄荷、绿萝…），不参与逻辑。
   */
  function toolPlant() {
    return {
      name: 'real_life_plant',
      description:
        '养植物：看窗台上有什么（"list"）；浇水（"water"，name 可省则第一株）；施肥（"feed"）；搬去晒太阳（"sun"，只有白天有用）；新种一株（"add"，name 给个品种名就行，只是个标签）；移走（"remove"）。所有植物共用同一套逻辑。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'water', 'feed', 'sun', 'add', 'remove'] },
          name: { type: 'string', description: '哪一株（可省，默认第一株）；add 时是新植物的名字' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'list')
        const name = String(args?.name || '')
        if (action === 'water') {
          const r = plants.water(name)
          if (r.ok) logEvent('给植物浇了水')
          return r
        }
        if (action === 'feed') {
          const r = plants.feed(name)
          if (r.ok) logEvent('给植物施了肥')
          return r
        }
        if (action === 'sun') return plants.sun(name)
        if (action === 'add') {
          const r = plants.add(name)
          if (r.ok) logEvent(`种下了「${name}」`)
          return r
        }
        if (action === 'remove') return plants.remove(name)
        const snap = plants.snapshot()
        if (snap.count === 0) return { ok: true, message: '窗台上还没有植物。' }
        return {
          ok: true,
          message: snap.items
            .map((p) => `${p.name}：${p.stage}（生长 ${p.growth}%），水 ${p.water}、肥 ${p.nutrient}、健康 ${p.health}`)
            .join('\n'),
        }
      },
    }
  }

  /**
   * 宠物工具：不区分物种，动作对所有宠物一致。
   * name 只是标签（猫、狗…），不参与逻辑。
   * 主人和她自己都用同一套动作，能力完全对等。
   */
  function toolPet() {
    return {
      name: 'real_life_pet',
      description:
        '养宠物：看家里有什么（"list"）；喂食（"feed"）；带出去遛（"walk"，不能半夜，也没法遛太累的）；陪它玩（"play"）；洗澡（"clean"）；领养一只（"adopt"，name 给个名字就行，只是个标签）；送走（"remove"）。所有宠物共用同一套逻辑。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'feed', 'walk', 'play', 'clean', 'adopt', 'remove'] },
          name: { type: 'string', description: '哪一只（可省，默认第一只）；adopt 时是新宠物的名字' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'list')
        const name = String(args?.name || '')
        if (action === 'feed') {
          const r = pets.feed(name, { byOwner: false })
          if (r.ok) logEvent(`喂了「${r.pet.name}」`)
          return r
        }
        if (action === 'walk') {
          const r = pets.walk(name)
          if (r.ok) {
            logEvent(`带「${r.pet.name}」出去遛了一圈`)
            moodNudge(selectedSession(), 2, `带${r.pet.name}出门遛了一圈`, { happy: 2 })
          }
          return r
        }
        if (action === 'play') {
          const r = pets.play(name)
          if (r.ok) moodNudge(selectedSession(), 1.5, `陪${r.pet.name}玩了一会儿`, { happy: 2 })
          return r
        }
        if (action === 'clean') return pets.clean(name)
        if (action === 'adopt') {
          const r = pets.adopt(name)
          if (r.ok) logEvent(`领养了「${name}」`)
          return r
        }
        if (action === 'remove') return pets.remove(name)
        const snap = pets.snapshot()
        if (snap.count === 0) return { ok: true, message: '家里还没有宠物。' }
        return {
          ok: true,
          message: snap.items
            .map((p) => `${p.name}：${p.moodWord}、${p.bondWord}（亲密 ${p.bond}），饿 ${p.hunger}、精力 ${p.energy}、清洁 ${p.clean}，遛过 ${p.walks} 次`)
            .join('\n'),
        }
      },
    }
  }

  /**
   * 自由思考的记录工具：把深夜的念头存进只有她自己看得到的地方。
   * action="write" 追加；action="read" 翻某天；action="list" 看最近写过哪几天。
   */
  function toolMusing() {
    return {
      name: 'real_life_musing',
      description:
        '你自己的碎碎念（不发给任何人）：把此刻想到的一个或几个念头记下来（"write"，text 直接写内容，不用整理）；翻某天写过的（"read"，day 形如 2026-11-19）；看最近写过哪几天（"list"）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['write', 'read', 'list'] },
          text: { type: 'string', description: 'write 时的内容，可以是一段、几行、或几个零散念头' },
          day: { type: 'string', description: 'read 时看哪一天（YYYY-MM-DD，省略=今天）' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'write')
        if (action === 'write') {
          const r = musing.append(String(args?.text || ''))
          // 刻意不写进事件流，也不通知主人：这是只属于她的地方
          return r
        }
        if (action === 'read') {
          const r = musing.readDay(String(args?.day || ''))
          return { ok: r.ok, message: r.ok ? r.text : r.message }
        }
        const days = musing.recent({ limit: 10 })
        return { ok: true, message: days.length ? '写过这些天：' + days.join('、') : '还没写过什么。' }
      },
    }
  }

  function toolKeepsake() {
    return {
      name: 'real_life_keepsake',
      description:
        '出门看到想带回来的小东西：列柜子（"list"）；主人点头了收下（"accept"）；主人说不用带（"decline"）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'accept', 'decline'] },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'list')
        if (action === 'accept') {
          const result = keepsakes.accept()
          if (result.ok) logEvent(`带回了「${result.item.item}」（${result.item.place}）`)
          return result
        }
        if (action === 'decline') return keepsakes.decline()
        const pending = keepsakes.state().pending
        const items = keepsakes.list({ limit: 10 })
        const lines = []
        if (pending) lines.push(`还在等你点头：${pending.item}（${pending.place}）`)
        if (items.length) lines.push(`柜子里有：${items.map((item) => `${item.item}（${item.place}）`).join('；')}`)
        return { ok: true, message: lines.length ? lines.join('\n') : '纪念品柜还是空的。' }
      },
    }
  }

  /** 她自己的经历：只要是值得记住的事，就往事件流里追加一条。 */
  function logEvent(text, extra = {}) {
    try {
      growth.append({ type: extra.type || 'event', text, ...extra })
    } catch {
      /* 事件流写不进去不影响当下 */
    }
  }

  function toolFriend() {
    return {
      name: 'real_life_friend',
      description:
        '虚拟朋友：看看认识谁（"list"）；认识新朋友（"meet"，name 可给场合如 书店/江边/早餐摊）；找朋友聊两句（"talk"，name 可省，默认找最近没聊的）；看有没有邀约（"invites"）；回应邀约（"answer"，what 指认，accepted=true/false）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'meet', 'talk', 'invites', 'answer'] },
          name: { type: 'string', description: '朋友名字，或 meet 时的场合' },
          what: { type: 'string', description: 'answer 时指认哪条邀约' },
          accepted: { type: 'boolean', description: 'answer 时答应还是回掉' },
        },
        required: ['action'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const action = String(args?.action || 'list')
        if (action === 'list') {
          const list = friends.list()
          return {
            ok: true,
            message: list.length
              ? list.map((friend) => `${friend.name}（${friend.levelName} · ${friend.where} · ${friend.traits}）`).join('\n')
              : '还没认识什么朋友，出门转转或者让主人介绍吧。',
          }
        }
        if (action === 'meet') {
          const friend = friends.meet({ where: args?.name || '' })
          if (!friend) return { ok: true, message: '能认识的都认识啦。' }
          logEvent(`认识了新朋友${friend.name}（${friend.where}）`)
          moodNudge(selectedSession(), 2, `认识了新朋友${friend.name}`, { happy: 3 })
          closeness.add({ points: 1, reason: '认识新朋友' })
          return { ok: true, message: `认识了${friend.name}：在${friend.where}，${friend.traits}。` }
        }
        if (action === 'talk') {
          const target = friends.describe(args?.name || '')
          const scene = target ? await friendScene(target) : ''
          const result = friends.talk({ name: args?.name || '', message: scene })
          if (!result.ok) return result
          moodNudge(selectedSession(), result.moodDelta || 2, `和${result.friend.name}聊了会儿`, { happy: 2 })
          closeness.add({ points: result.closenessDelta || 1, reason: `和${result.friend.name}聊天` })
          logEvent(`和${result.friend.name}聊了：${result.message}`)
          return {
            ok: true,
            message:
              `${result.message}（和${result.friend.name}的关系：${result.levelName}）` +
              (result.inviteText ? `；${result.inviteText}` : ''),
          }
        }
        if (action === 'invites') {
          const list = friends.pendingInvites()
          return {
            ok: true,
            message: list.length ? list.map((invite) => `${invite.friendName}约你${invite.what}`).join('\n') : '没有待回的邀约。',
          }
        }
        if (action === 'answer') {
          const result = friends.answerInvite({ what: args?.what || args?.name || '', accepted: args?.accepted !== false })
          if (result.ok) logEvent(result.message)
          return { ok: result.ok, message: result.message }
        }
        return { ok: false, message: '不认识的交友操作。' }
      },
    }
  }

  function toolGrowth() {
    return {
      name: 'real_life_growth',
      description:
        '留下你自己的一条想法：type="utterance" 表态/判断，type="narration" 对自己整体的说法，type="refusal" 你认真拒绝了什么（写清是哪件事），type="revise" 改写旧的那句（必须带 refs 指向旧事件 id，verdict=confirmed/refuted/refined）。只能新增，不能改不能删；过去只能被新的事推翻。',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['utterance', 'narration', 'refusal', 'revise'] },
          text: { type: 'string', description: '你要留下的那句话，写你自己的口气' },
          topic: { type: 'string', description: '短标签（12 字以内），同一件事尽量用同一个' },
          refs: { type: 'array', items: { type: 'string' }, description: 'revise 时必须：被改写的那条事件 id' },
          verdict: { type: 'string', enum: ['confirmed', 'refuted', 'refined'], description: 'revise 专用：原来那句还成立/被推翻/被修正' },
          confidence: { type: 'number', description: '你有多确定，0–1' },
        },
        required: ['type', 'text'],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const type = String(args?.type || 'utterance')
        if (type === 'revise' && !(Array.isArray(args?.refs) && args.refs.length)) {
          return { ok: false, message: '改口要带 refs，指回你原来那条。' }
        }
        const result = growth.append({
          type,
          text: args?.text,
          topic: args?.topic,
          refs: args?.refs,
          verdict: args?.verdict,
          confidence: args?.confidence,
        })
        return { ok: result.ok, message: result.ok ? '留下来了。' : result.message }
      },
    }
  }

  function toolRecall() {
    return {
      name: 'real_life_recall',
      description: '翻你自己的经历：最近发生了什么（可给 query 找关键词），按时间倒序。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '想找的词（可省）' },
          limit: { type: 'number', description: '最多几条（默认 12，最多 50）' },
        },
        required: [],
      },
      output: OUT_RECEIPT,
      async execute(args) {
        const items = growth.recall({ query: args?.query, limit: args?.limit || 12 })
        if (!items.length) return { ok: true, message: '还没有什么能翻的。' }
        return {
          ok: true,
          message: items
            .map((event) => `- ${event.ymd} ${event.type === 'event' ? '' : `[${event.type}] `}${event.text}`)
            .join('\n'),
        }
      },
    }
  }

  const wallClockOf = (now = Date.now()) => {
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        timeZone: settings.get().timeZone || 'Asia/Shanghai',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(now))
    } catch {
      return ''
    }
  }

  /** 这一轮：对方最后说的话 + 她最后回的话。 */
  function lastTurnTexts(session) {
    let user = ''
    let assistant = ''
    let userAt = 0
    try {
      const total = session.seq
      for (let seq = total - 1; seq >= Math.max(0, total - 240); seq -= 1) {
        const event = session.eventAt(seq)
        if (!event) continue
        if (!assistant && event.type === 'assistant/message') assistant = textOf(event.data?.message)
        if (!user && event.type === 'user/message' && String(event.data?.source?.kind || '') === 'user') {
          user = textOf(event.data)
          userAt = Number(event.time) || 0
        }
        if (user && assistant) break
      }
    } catch {
      /* 会话还没写好 */
    }
    return { user: user || '', assistant: assistant || '', userAt }
  }

  function pickModel(agent) {
    try {
      const header = agent.session?.requestHeader?.()
      const config = header?.config
      if (config?.provider && config?.model) return { provider: config.provider, model: config.model }
    } catch {
      /* ignore */
    }
    try {
      const options = agent.options
      if (options?.provider && options?.model) return { provider: options.provider, model: options.model }
    } catch {
      /* ignore */
    }
    return null
  }

  /** 判读结果落到身体/亲密度/小状况/事件流。 */
  function applyJudge(result, now = Date.now()) {
    try {
      if (result.energyDelta) engine.state.energy = Math.min(100, Math.max(0, Number(engine.state.energy) + result.energyDelta))
      if (result.hungerDelta) engine.state.hunger = Math.min(100, Math.max(0, Number(engine.state.hunger) + result.hungerDelta))
      engine.save()
    } catch {
      /* 数值没写成不影响别的 */
    }
    try {
      if (result.closenessDelta) closeness.add({ points: result.closenessDelta, reason: '对话理解' })
    } catch {
      /* ignore */
    }
    try {
      if (result.quirk && quirks.summary(now).length === 0) {
        const label = quirkLabelOf(result.quirk)
        if (label) quirks.trigger(label, now)
      }
    } catch {
      /* ignore */
    }
    try {
      if (result.summary) growth.append({ type: 'event', text: result.summary })
    } catch {
      /* ignore */
    }
  }

  /** 一轮结束后在后台跑一次理解；不阻塞回复。 */
  function maybeJudgeTurn(agent) {
    try {
      if (stopped) return
      const conf = settings.get()
      if (conf.judgeEnabled === false) return
      if (engine.state.mode !== 'awake') return
      if (!attached.has(agent.id) || !shouldAttach(agent) || !isRootAgent(agent)) return
      if (judging.has(agent.id)) return
      if (!judge.allowed().ok) return
      const { user, assistant, userAt } = lastTurnTexts(agent.session)
      if (!user || !assistant) return
      // 这一轮如果是系统 notice（主动开口/暂离回来/面板投喂）拉起来的，不判：
      // 那条 user 消息是旧的，判出来的「对话理解」会对不上
      const noticeAt = Number(injectedAt.get(agent.id) || 0)
      if (noticeAt > userAt) return
      const llm = c.get('llm')
      if (!llm || typeof llm.stream !== 'function') return
      const picked = pickModel(agent)
      if (!picked) return
      judging.add(agent.id)
      judge
        .run({
          stream: (options) => llm.stream(options),
          provider: picked.provider,
          model: picked.model,
          sessionId: agent.id,
          userText: user,
          reply: assistant,
          wallClock: wallClockOf(),
        })
        .then((outcome) => {
          if (stopped) return
          if (outcome?.ok && outcome.result) applyJudge(outcome.result)
        })
        .catch((error) => logger.warn(`dsh-real-life: 后台判读失败 ${error?.message ?? error}`))
        .finally(() => judging.delete(agent.id))
    } catch (error) {
      logger.warn(`dsh-real-life: 后台判读没跑起来 ${error?.message ?? error}`)
    }
  }

  /**
   * 投喂判读：让模型看一眼「这是什么」，返回可直接喂给 engine.feed 的对象。
   * 失败返回 null，调用方回退到关键词规则（行为不会比原来差）。
   */
  async function judgeFeed({ item, temp = '', portionLabel = '一份' } = {}) {
    const conf = settings.get()
    if (conf.judgeFeedEnabled === false) return null
    if (!llmCounter.allowed().ok) return null
    const p = feedPrompt({ item, temp, portionLabel })
    try {
      const text = await askModel({ system: p.system, user: p.user, maxTokens: 200, temperature: 0.2, timeoutMs: 12_000 })
      const judged = parseFeedJudge(text)
      if (!judged) {
        if (text) logLlmDiag('投喂判读解析失败：' + String(text).slice(0, 80))
        return null
      }
      return judged
    } catch (error) {
      logLlmDiag('投喂判读异常：' + (error?.message ?? error))
      return null
    }
  }

  /**
   * 照顾判读：让模型判断这一下有多管用。
   * 失败返回 null，回退到关键词预设。
   */
  async function judgeCare({ method } = {}) {
    const conf = settings.get()
    if (conf.judgeCareEnabled === false) return null
    if (!llmCounter.allowed().ok) return null
    const p = carePrompt({ method })
    try {
      const text = await askModel({ system: p.system, user: p.user, maxTokens: 200, temperature: 0.2, timeoutMs: 12_000 })
      const judged = parseCareJudge(text)
      if (!judged) {
        if (text) logLlmDiag('照顾判读解析失败：' + String(text).slice(0, 80))
        return null
      }
      return judged
    } catch (error) {
      logLlmDiag('照顾判读异常：' + (error?.message ?? error))
      return null
    }
  }

  /**
   * 小状况判读：这一句照顾有没有让她好受一点。
   *
   * 正则匹配不上的说法（「靠我这边歇会儿」解脚麻、「我帮你把手机递过来」解找手机）
   * 交给模型判断。返回 {kind, cleared, reason} 或 null。
   */
  async function judgeQuirk({ method } = {}) {
    const conf = settings.get()
    if (conf.judgeQuirkEnabled === false) return null
    let current = []
    try {
      current = quirks.summary(Date.now())
    } catch {
      return null
    }
    // 没有小状况就不用问了，省一次模型调用
    if (current.length === 0) return null
    if (!llmCounter.allowed().ok) return null
    const p = quirkPrompt({ method, current })
    try {
      const text = await askModel({ system: p.system, user: p.user, maxTokens: 160, temperature: 0.2, timeoutMs: 12_000 })
      const judged = parseQuirkJudge(text, current)
      if (!judged) {
        if (text) logLlmDiag('小状况判读解析失败：' + String(text).slice(0, 80))
        return null
      }
      return judged
    } catch (error) {
      logLlmDiag('小状况判读异常：' + (error?.message ?? error))
      return null
    }
  }

  /**
   * 让模型现编一段出门见闻（不再只从 PLACES 预设池里抽）。
   *
   * 只在真的出门时调一次；失败/超时返回空串，调用方回退到预设见闻。
   * 输出要一两句具体的小画面，不要总结陈词，不要提「AI」「模型」。
   */
  async function writeOutingScene({ place, hour, boredom = 0, cyclePhase = '', mood = null, moment = 'arrived' } = {}) {
    const moodText = mood && mood.label ? `${mood.label}（${mood.value}/100）` : ''
    const phaseText = cyclePhase === 'menstrual' ? '正在生理期，身体不太舒服'
      : cyclePhase === 'pms' ? '快到生理期，情绪有点敏感' : ''
    const justArrived = moment === 'just-arrived'

    const system = justArrived
      ? [
          '你在替一个住在海边小屋的女孩写「她刚走到目的地、抬眼看到的第一样东西」。',
          '只写一到两句：具体的、当场的一眼，不要总结这一趟，不要抒情升华。',
          '不要用「她」「我」开头，直接写看到的东西。',
          '不要提到 AI、模型、插件、系统。不要引号，不要序号。',
        ].join('\n')
      : [
          '你在替一个住在海边小屋的女孩写「她这趟出门想起来的一个画面」。',
          '只写一到两句，具体、有画面感，像事后回想起来的细节；不要罗列行程，不要总结。',
          '不要用「她」「我」开头，直接写那个画面。',
          '不要提到 AI、模型、插件、系统。不要引号，不要序号。',
        ].join('\n')

    const user = [
      `地点：${place}`,
      `时间：${hour} 点左右`,
      phaseText ? `她的状况：${phaseText}` : '',
      moodText ? `她的心情：${moodText}` : '',
      boredom >= 50 ? '她已经在家闷了很久，这次出门看什么都新鲜。' : '',
      justArrived ? '写她刚到这里、一眼看到的那样东西。' : '写这趟里她记得最清楚的一个画面。',
    ].filter(Boolean).join('\n')

    const text = await askModel({ system, user, maxTokens: 120, temperature: 1.0, timeoutMs: 20_000 })
    const clean = String(text || '').trim().replace(/^["「『]|["」』]$/g, '').replace(/\s+/g, ' ')
    if (clean.length < 4 || clean.length > 120) {
      if (clean) logLlmDiag('出门见闻长度异常：' + clean.slice(0, 60))
      return ''
    }
    return clean
  }

  /** 让模型写一句「回来后的感受」，失败返回空串。 */
  async function writeOutingRecap({ place, events = [], metFriend = '', found = '' } = {}) {
    const system = [
      '你在替一个女孩写「这趟出门回来的感受」。',
      '只写一到两句，用第一人称（我），可以是身体感受、心情、或想起的一件小事。',
      '不要罗列行程，不要写成报告，不要提到 AI、模型、插件。',
      '只输出这一两句。',
    ].join('\n')
    const user = [
      `去了：${place}`,
      events.length ? `路上：${events.slice(0, 4).join('；')}` : '',
      metFriend ? `认识了：${metFriend}` : '',
      found ? `看到想带回来的：${found}` : '',
      '用一两句说说你这会儿的感觉。',
    ].filter(Boolean).join('\n')
    const text = await askModel({ system, user, maxTokens: 150, temperature: 0.95, timeoutMs: 20_000 })
    const clean = String(text || '').trim().replace(/\s+/g, ' ')
    if (clean.length < 4 || clean.length > 140) return ''
    return clean
  }

  /** 后台模型调用的诊断（失败也留痕，方便查「为什么这次是预设的」）。 */
  function logLlmDiag(text) {
    try {
      const file = join(dataDir, 'llm-diag.log')
      try {
        if (statSync(file).size > 32 * 1024) writeFileSync(file, '')
      } catch {
        /* 还没有诊断文件 */
      }
      writeFileSync(file, `[${new Date().toISOString()}] ${String(text).slice(0, 300)}\n`, { flag: 'a' })
    } catch {
      /* 诊断写不进去就算了 */
    }
  }

  /** 后台模型的一次纯文本调用（朋友场景这类）。失败就返回空串，不抛。 */
  async function askModel({ system, user, maxTokens = 700, temperature = 0.8, timeoutMs = 30_000 } = {}) {
    let failure = ''
    try {
      if (!llmCounter.allowed().ok) return ''
      const agent = notifyAgent()
      if (!agent) return ''
      const llm = c.get('llm')
      if (!llm || typeof llm.stream !== 'function') return ''
      const picked = pickModel(agent)
      if (!picked) return ''
      llmCounter.note()
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      timer.unref?.()
      let out = ''
      try {
        for await (const chunk of llm.stream({
          provider: picked.provider,
          model: picked.model,
          system,
          messages: [
            {
              id: randomUUID(),
              role: 'user',
              content: [{ type: 'text', text: user }],
              source: { kind: 'plugin', plugin: 'dsh-real-life' },
            },
          ],
          sessionId: agent.id,
          maxTokens,
          temperature,
          signal: controller.signal,
        })) {
          if (!chunk) continue
          if (chunk.type === 'text-delta') out += chunk.text || ''
          if (chunk.type === 'finish' && chunk.reason?.kind === 'error') {
            failure = `finish-error: ${chunk.reason.failure?.message || JSON.stringify(chunk.reason)}`
            return ''
          }
        }
      } finally {
        clearTimeout(timer)
      }
      const text = out.trim().replace(/^["「『]|["」』]$/g, '').slice(0, 220)
      if (!text) logLlmDiag(`空输出（分片 ${out.length} 字）`)
      return text
    } catch (error) {
      logger.warn(`dsh-real-life: 后台文本生成失败 ${error?.message ?? error}`)
      logLlmDiag(`调用失败：${error?.message ?? error}${failure ? ` / ${failure}` : ''}`)
      return ''
    }
  }

  /** 让模型现写一段「和朋友这次见面」的场景；写不出来就交给预设见闻。 */
  async function friendScene(friend) {
    if (!friend) return ''
    let moodInfo = { mood: 70, topDims: [] }
    try {
      moodInfo = mood.read()
    } catch {
      /* ignore */
    }
    const system = [
      '你是生活流剧本作者，只写一句到两句话（30–70 个汉字）的中文场景：她那位朋友这次做了什么、说了什么。',
      '第三人称写朋友，可以有半句直接引语；要有生活细节（手里拿的、闻到的、表情），不要总结、不要讲道理、不要提 AI 或提示词。',
      '只输出这一两句，不要引号包起来，不要 JSON。',
    ].join('\n')
    const user = [
      `朋友：${friend.name}（在${friend.where}认识的，性格：${friend.traits}，喜欢：${friend.likes.join('、') || '没特别说过'}）`,
      `你们的关系：${friend.levelName}`,
      `她此刻：饥饿 ${Math.round(engine.state.hunger)}/100，精力 ${Math.round(engine.state.energy)}/100，闷 ${outing.boredom()}/100，心情 ${moodInfo.mood}/100`,
      outing.active() ? `她正在外面：${outing.status().place}` : '她在家',
      '请写这一次见面的那两句。',
    ].join('\n')
    return askModel({ system, user, maxTokens: 900, temperature: 0.85 })
  }

  function attachAgent(agent) {
    if (!agent?.ctx || attached.has(agent.id)) return
    if (!isRootAgent(agent)) return
    if (!shouldAttach(agent)) return
    const disposers = []
    attached.set(agent.id, disposers)
    try {
      // ⚠️ 必须用 section 而不是 context：
      //   context() 会被渲染成 runtime-context 快照，作为 user/message 插进对话，
      //   模型会把那一整段当成「要转述的话」原样输出（2026-12-06 在抖音里翻过车）。
      //   section() 才是真的 system prompt 段，安静地贴在人设旁边。
      const sp = agent.ctx.systemPrompt
      const off = typeof sp.section === 'function'
        ? sp.section({
          name: 'real-life',
          order: 900,
          text: () => promptTextFor(agent),
        })
        : sp.context({
          name: 'real-life',
          order: 900,
          text: () => promptTextFor(agent),
        })
      if (typeof off === 'function') disposers.push(off)
    } catch (error) {
      logger.warn(`dsh-real-life: 挂上下文失败 ${error?.message ?? error}`)
    }
    try {
      const offStop = agent.ctx.on('agent/turn-stopping', () => {
        maybeJudgeTurn(agent)
      })
      if (typeof offStop === 'function') disposers.push(offStop)
    } catch (error) {
      logger.warn(`dsh-real-life: 挂判读钩子失败 ${error?.message ?? error}`)
    }
    try {
      // 身份走 system 角色、不进对话历史（和 dsh-fish 同一套通道）
      const offIdentity = agent.ctx.systemPrompt.section({
        name: 'real-life:identity',
        order: 8450,
        text: () => {
          try {
            return settings.get().enabled === false ? '' : growth.identity()
          } catch {
            return ''
          }
        },
      })
      if (typeof offIdentity === 'function') disposers.push(offIdentity)
    } catch (error) {
      logger.warn(`dsh-real-life: 挂身份失败 ${error?.message ?? error}`)
    }
    try {
      const tools = agent.ctx.tools
      if (tools && typeof tools.register === 'function') {
        for (const definition of [toolStatus(), toolInteract(), toolRoutine(), toolScenario(), toolOuting(), toolNote(), toolAppoint(), toolDiary(), toolLeave(), toolKeepsake(), toolGrowth(), toolRecall(), toolFriend(), toolPlant(), toolPet(), toolMusing()]) {
          try {
            const off = tools.register(definition)
            if (typeof off === 'function') disposers.push(off)
          } catch (error) {
            logger.warn(`dsh-real-life: 注册工具 ${definition.name} 失败 ${error?.message ?? error}`)
          }
        }
      }
    } catch (error) {
      logger.warn(`dsh-real-life: 工具服务不可用 ${error?.message ?? error}`)
    }
    humanTimeOf(agent)
  }

  function detachAgent(id) {
    const disposers = attached.get(id)
    if (disposers === undefined) return
    attached.delete(id)
    for (const off of disposers) {
      try {
        off()
      } catch {
        /* 已经随 agent 作用域回收过了 */
      }
    }
  }

  // ── 会话事件 ────────────────────────────────────────────────────────────

  function onSessionEvent(session, event) {
    if (stopped) return
    try {
      // agent/created 有时比会话登记早一拍：这里补挂一次，确保工具和上下文在
      if (!attached.has(session.id)) {
        const late = c.agents.get(session.id)
        if (late !== undefined) attachAgent(late)
      }
      // 没挂上的会话与这个插件无关：既不喂给引擎（否则照样推进饥饿/憋尿、
      // 暂离时还会被 silenced 攒起来），也不参与 silenced 标记。
      // 过去漏了这道门禁：绑定某条会话后，其他会话的真人消息仍被收下，
      // 并在「暂离归来」时回灌进别的会话。
      if (!attached.has(session.id)) return
      if (event.type === 'assistant/message') {
        for (const check of proactiveChecks.values()) {
          if (check.sessionId !== session.id) continue
          const turn = event.data?.turn
          if (check.turn !== undefined && check.turn !== turn) continue
          check.turn = turn
          if (textOf(event.data?.message).trim()) check.spoke = true
        }
        return
      }
      if (event.type === 'user/message') {
        const kind = String(event.data?.source?.kind || '')
        if (kind !== 'user') return
        chattedSinceStart = true
        lastHuman.set(session.id, event.time ?? Date.now())
        const pendingLeave = leave.consume()
        if (pendingLeave) pendingLeaves.set(session.id, pendingLeave)
        const result = engine.onIncomingMessage(
          {
            kind: 'private',
            chatId: `private:${session.id}`,
            userId: 'owner',
            nickname: '主人',
            text: textOf(event.data),
            raw: { simulated: false },
          },
          { isOwner: true },
        )
        if (result?.woken || result?.forceReplied) {
          const hour = new Date().getHours()
          if (hour >= 23 || hour < 7) {
            logEvent('半夜被硬叫醒，困得要命还一肚子气')
            quirks.addGrudge(Date.now(), '昨天半夜被硬叫醒，一晚上没睡好')
            moodNudge(session.id, -5, '半夜被硬叫醒，困得要命还一肚子气', { sad: 3 })
          }
        }
        if (result?.intercepted) {
          silenced.set(session.id, {
            label: labelOfMode(engine.state),
            until: Date.now() + SILENCE_TTL_MS,
          })
          logger.debug?.(`dsh-real-life: 暂离/睡眠中收下消息（${result.reason}）`)
        } else {
          silenced.delete(session.id)
        }
        return
      }
      if (event.type === 'turn/end') {
        for (const [id, check] of [...proactiveChecks]) {
          if (check.sessionId !== session.id) continue
          const turn = event.data?.turn
          if (check.turn !== undefined && check.turn !== turn) continue
          proactiveChecks.delete(id)
          if (check.spoke) proactive.markSpoken()
        }
        silenced.delete(session.id)
        pendingLeaves.delete(session.id)
        const state = engine.state
        if (state.pendingAway?.approved) {
          const away = engine.activatePendingAway()
          if (away) logger.info?.(`dsh-real-life: 已获批准，进入「${away.label}」`)
        } else if (state.pendingSleep?.approved) {
          const sleep = engine.activatePendingSleep()
          if (sleep) logger.info?.('dsh-real-life: 道别后进入睡眠')
        }
        engine.clearTransientInterrupts({ includeConfessions: true })
      }
    } catch (error) {
      logger.warn(`dsh-real-life: 会话事件处理失败 ${error?.message ?? error}`)
    }
  }

  // ── 心跳 ────────────────────────────────────────────────────────────────

  function tick() {
    if (stopped) return
    if (settings.sync()) reconcileAgents()
    syncHeartbeat()
    const result = engine.tick()
    for (const action of result?.actions || []) handleAction(action)
    try {
      const conf = settings.get()
      const now = Date.now()
      const idleMinutes = Math.round(clampNumber(conf.chatIdleMinutes, 3, 120, 15))
      const chatting = engine.state.lastOwnerChatAt > 0 && now - engine.state.lastOwnerChatAt < idleMinutes * 60_000
      // 各子系统各自兜错：一个坏了不能把后面的全带下去
      // （2026-12-04：quirks 一抛错，plants/pets 的心跳就整段跳过，
      //  植物停在 3 天前、宠物停在 7 天前，日志还写成「小状况心跳失败」）
      try {
        quirks.tick({ now, mode: engine.state.mode, chatting, timeZone: conf.timeZone })
      } catch (error) {
        logger.warn(`dsh-real-life: 小状况心跳失败 ${error?.message ?? error}`)
      }
      try {
        const outingActions = outing.tick({
          now,
          mode: engine.state.mode,
          chatting,
          autoOuting: conf.autoOuting !== false,
        })
        for (const action of outingActions) handleOutingAction(action)
      } catch (error) {
        logger.warn(`dsh-real-life: 出门心跳失败 ${error?.message ?? error}`)
      }
      // 植物 / 宠物：各自一套逻辑。tick 内部按真实流逝小时数折算，
      // 心跳 30 秒一次也不会算错。
      try {
        const plantNotices = plants.tick({ now })
        if (plantNotices.length > 0) {
          const agent = notifyAgent()
          if (canNudge(agent)) {
            const n = plantNotices[0]
            followup(agent, `【系统提醒，不是主人说的话】你的植物「${n.plant.name}」${n.reason}蔫了，叶子有点耷拉。`)
          }
        }
      } catch (error) {
        logger.warn(`dsh-real-life: 植物心跳失败 ${error?.message ?? error}`)
      }
      try {
        const petNotices = pets.tick({ now })
        if (petNotices.length > 0) {
          const agent = notifyAgent()
          if (canNudge(agent)) {
            const n = petNotices[0]
            followup(agent, `【系统提醒，不是主人说的话】「${n.pet.name}」饿得直叫，围着你的脚转。`)
          }
        }
      } catch (error) {
        logger.warn(`dsh-real-life: 宠物心跳失败 ${error?.message ?? error}`)
      }
      try {
        mood.tick(now)
      } catch {
        /* 心情回落失败不影响别的 */
      }
      proactiveTick(now)
      musingTick(now)
    } catch (error) {
      logger.warn(`dsh-real-life: 心跳尾部失败 ${error?.message ?? error}`)
    }
  }

  function syncHeartbeat() {
    const sec = Math.round(clampNumber(settings.get().heartbeatSec, 5, 300, 30))
    if (sec === activeSec && timer !== undefined) return
    if (timer !== undefined) clearInterval(timer)
    activeSec = sec
    timer = setInterval(() => {
      try {
        tick()
      } catch (error) {
        logger.warn(`dsh-real-life: 心跳失败 ${error?.message ?? error}`)
      }
    }, sec * 1000)
    timer.unref?.()
  }


  // ── 设置页面板：会话清单 / 配置归一 / HTTP 路由 ─────────────────────────

  const BOOLEAN_KEYS = [
    'enabled', 'dietEnabled', 'sleepEnabled', 'bathroomEnabled', 'showerEnabled',
    'periodEnabled', 'hungerNudge', 'periodNudge', 'napEnabled', 'autoMeal', 'autoSnack', 'autoOuting', 'moodLink', 'moodEnabled', 'proactiveEnabled', 'judgeEnabled', 'llmEnabled', 'judgeFeedEnabled', 'judgeCareEnabled', 'judgeQuirkEnabled', 'musingEnabled',
  ]
  const NUMERIC_LIMITS = {
    heartbeatSec: [5, 300],
    chatIdleMinutes: [3, 120],
    forceReplyCount: [1, 20],
    dailyMealQuota: [0, 10],
    chatHungerCost: [0, 15],
    cycleLength: [21, 38],
    periodDays: [3, 8],
    proactiveMinIdleMinutes: [3, 240],
    proactiveMaxIdleHours: [1, 72],
    proactiveMaxPerHour: [1, 20],
    proactiveMaxPerDay: [1, 30],
    growthDays: [3, 120],
    judgeMaxPerDay: [1, 200],
    llmMaxPerDay: [1, 300],
  }
  const TIME_KEYS = ['sleepAt', 'wakeAt', 'showerAt', 'proactiveQuietStart', 'proactiveQuietEnd']

  const clockText = (value) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim())
    if (!m) return ''
    const hh = Number(m[1])
    const mm = Number(m[2])
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return ''
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  }

  /** 只接受认识的键，顺手把范围卡死，免得手滑把状态弄坏。 */
  function normalizePatch(body) {
    const raw = body && typeof body === 'object' ? body : {}
    const out = {}
    for (const key of BOOLEAN_KEYS) {
      if (typeof raw[key] === 'boolean') out[key] = raw[key]
    }
    for (const [key, [min, max]] of Object.entries(NUMERIC_LIMITS)) {
      if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue
      const value = Number(raw[key])
      if (Number.isFinite(value)) out[key] = Math.min(max, Math.max(min, value))
    }
    for (const key of TIME_KEYS) {
      if (raw[key] === undefined) continue
      const text = clockText(raw[key])
      if (text) out[key] = text
    }
    if (typeof raw.autonomyMode === 'string' && ['daily', 'passive'].includes(raw.autonomyMode)) {
      out.autonomyMode = raw.autonomyMode
    }
    if (typeof raw.periodSeverity === 'string' && ['heavy', 'mild', 'intense'].includes(raw.periodSeverity)) {
      out.periodSeverity = raw.periodSeverity
    }
    if (typeof raw.proactivePreset === 'string' && Object.hasOwn(PROACTIVE_PRESETS, raw.proactivePreset)) {
      out.proactivePreset = raw.proactivePreset
    }
    if (typeof raw.mealTimes === 'string') {
      const parts = raw.mealTimes.split(/[,，]/).map((item) => clockText(item)).filter(Boolean)
      if (parts.length === 3) out.mealTimes = parts.join(', ')
    }
    if (typeof raw.cycleAnchor === 'string') {
      const text = raw.cycleAnchor.trim()
      if (text === '' || /^\d{4}-\d{2}-\d{2}$/.test(text)) out.cycleAnchor = text
    }
    if (raw.targetSession !== undefined) {
      const text = String(raw.targetSession || '').trim().slice(0, 120)
      if (text === '' || /^[\w:.-]+$/.test(text)) out.targetSession = text
    }
    return out
  }

  function dshHome() {
    return process.env.DSH_HOME || join(homedir(), '.dsh')
  }

  /** 设置页「选择会话」下拉用：最近的会话在前，标出在线的那几条。 */
  function sessionsList() {
    const home = dshHome()
    const sessRoot = join(home, 'sessions')
    const cacheDir = join(home, 'storages', 'session_projcache', 'sessions')

    const live = new Set()
    for (const agent of c.agents.roots()) live.add(agent.id)

    const archived = new Set()
    try {
      const workspace = JSON.parse(readFileSync(join(home, 'storages', 'workspace.json'), 'utf8'))
      for (const id of workspace?.global?.archivedSessionIds || []) archived.add(String(id))
    } catch {
      /* 没有归档名单就算了 */
    }

    const rows = []
    const push = (sid, workspaceDir) => {
      if (!sid || archived.has(sid) || rows.some((row) => row.id === sid)) return
      const dir = workspaceDir ? join(sessRoot, workspaceDir, sid) : join(sessRoot, sid)
      let at = 0
      try {
        at = statSync(dir).mtimeMs
      } catch {
        return
      }
      let title = ''
      let lastPromptAt = 0
      let subagent = false
      try {
        const record = JSON.parse(readFileSync(join(cacheDir, sid + '.json'), 'utf8'))?.record?.rows || {}
        const value = record?.title?.val
        if (value) title = String(value)
        const meta = record?.sessionListMetadata?.val || {}
        lastPromptAt = Number(meta.lastPromptAt || 0)
        subagent = Boolean(record?.subagent?.val?.identity)
      } catch {
        /* 缓存读不到就只有 id */
      }
      if (subagent) return
      rows.push({ id: sid, title, at: Math.max(at, lastPromptAt), live: live.has(sid) })
    }

    try {
      for (const entry of readdirSync(sessRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const one = entry.name
        if (existsSync(join(sessRoot, one, 'session.v4.jsonl.zstd'))) {
          push(one, '')
          continue
        }
        let children = []
        try {
          children = readdirSync(join(sessRoot, one), { withFileTypes: true })
        } catch {
          continue
        }
        for (const child of children) {
          if (!child.isDirectory()) continue
          if (existsSync(join(sessRoot, one, child.name, 'session.v4.jsonl.zstd'))) push(child.name, one)
        }
      }
    } catch {
      /* 会话目录还不存在 */
    }

    for (const id of live) {
      if (!rows.some((row) => row.id === id)) rows.push({ id, title: '', at: Date.now(), live: true })
    }
    rows.sort((a, b) => b.at - a.at)
    return rows.slice(0, 80)
  }

  function panelSnapshot() {
    const snap = engine.snapshot()
    return {
      wallClock: snap.wallClock,
      mode: snap.mode,
      autonomyMode: snap.autonomyMode,
      hunger: snap.hunger,
      hungerLabel: snap.hungerLabel,
      energy: snap.energy,
      bladder: snap.bladder,
      affection: snap.affection,
      cravings: snap.cravings,
      mealQuota: snap.mealQuota,
      mealsToday: snap.mealsToday,
      showeredToday: snap.showeredToday,
      showerSchedule: snap.showerSchedule,
      locks: snap.activeLocks,
      away: snap.away,
      sleep: snap.sleep,
      cycle: snap.cycle,
      dreams: (snap.dreams || []).slice(0, 3),
      events: (snap.events || []).slice(0, 6),
      quirks: quirks.summary(Date.now()),
      boredom: outing.boredom(),
      outing: outing.summary(),
      proactive: (() => {
        try {
          const info = proactive.snapshot()
          return {
            ...info,
            enabled: settings.get().proactiveEnabled !== false,
            nextInMin: info.nextAt ? Math.max(0, Math.round((info.nextAt - Date.now()) / 60_000)) : null,
          }
        } catch {
          return null
        }
      })(),
      mood: (() => {
        try {
          return mood.snapshot()
        } catch {
          return null
        }
      })(),
      life: (() => {
        try {
          return {
            notes: notes.snapshot(),
            appoints: appoints.snapshot(),
            diary: diary.snapshot(),
            leave: leave.snapshot(),
            keepsakes: keepsakes.snapshot(),
        plants: plants.snapshot(),
        pets: pets.snapshot(),
            closeness: closeness.snapshot(),
            growth: growth.snapshot(),
            judge: judge.snapshot(),
          }
        } catch {
          return null
        }
      })(),
      // 三个倒计时（分钟）：多久睡、多久醒、多久回家。
      // 睡着时「多久睡」为 null；在家时「多久回家」为 null。
      timers: (() => {
        const now = Date.now()
        const conf = settings.get()
        const hourFloat = (() => {
          const d = new Date(now)
          return d.getHours() + d.getMinutes() / 60
        })()
        // 入睡点：sleepAt + 当日抖动（引擎里用 dailyJitterHours，这里做同样的近似：
        // 抖动只影响 ±20 分钟，倒计时不需要精确到那一层，用基准值即可并标注「约」）。
        const parse = (text, dflt) => {
          const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim())
          if (!m) return dflt
          return Number(m[1]) + Number(m[2]) / 60
        }
        const sleepH = parse(conf.sleepAt, 23.5)
        let toSleepMin = null
        if (snap.mode !== 'asleep') {
          let deltaH = sleepH - hourFloat
          if (deltaH <= 0) deltaH += 24
          toSleepMin = Math.round(deltaH * 60)
        }
        // 醒来：睡着时用 plannedWakeAt（精确），醒着时算出「下一次该醒」的时长没意义，给 null。
        let toWakeMin = null
        if (snap.mode === 'asleep' && snap.sleep && snap.sleep.plannedWakeAt) {
          toWakeMin = Math.max(0, Math.round((snap.sleep.plannedWakeAt - now) / 60_000))
        }
        // 回家：暂离(away) 用 endsAt；出门(outing) 的 summary 只给 remainMin。
        let toHomeMin = null
        let where = '在家'
        let homePlace = ''
        if (snap.away && snap.away.endsAt) {
          toHomeMin = Math.max(0, Math.round((snap.away.endsAt - now) / 60_000))
          where = '暂离中'
        } else if (snap.outing && snap.outing.outside === true) {
          homePlace = String(snap.outing.place || '')
          // remainMin 是引擎算好的剩余分钟；没有就退回按 endsAt 算。
          if (typeof snap.outing.remainMin === 'number') {
            toHomeMin = Math.max(0, Math.round(snap.outing.remainMin))
          } else if (snap.outing.endsAt) {
            toHomeMin = Math.max(0, Math.round((snap.outing.endsAt - now) / 60_000))
          }
          where = homePlace ? '在' + homePlace : '在外面'
        }
        return {
          toSleepMin,
          toWakeMin,
          toHomeMin,
          where,
          homePlace,
          sleepAt: conf.sleepAt || '23:30',
          wakeAt: conf.wakeAt || '07:45',
          sleepKind: snap.sleep && snap.sleep.kind ? snap.sleep.kind : '',
        }
      })(),
      groggyRemainMin: snap.groggyRemainMin,
      afterglowRemainMin: snap.afterglowRemainMin,
    }
  }

  function panelState() {
    return {
      ok: true,
      at: Date.now(),
      config: settings.get(),
      targetSession: selectedSession(),
      snapshot: panelSnapshot(),
      sessions: sessionsList(),
      dataDir,
    }
  }

  /** 面板上投喂/照顾完，让她在对话里真的回应一句（和原版面板一致）。 */
  /**
   * 面板动作 → 让她在会话里开口。
   *
   * options.force：主人亲手点的按钮（投喂/照顾/出门/洗澡…）。这种不该因为
   * 「她正在生成回复」就静默吞掉 —— agent.followup 自己会排进 inbox，等这轮
   * 结束再处理。后台主动开口（饿了/闷了/生理期）不传 force，仍走 canNudge
   * 的严格闸门，避免打扰。
   */
  function notifyOwner(text, options = {}) {
    const agent = notifyAgent()
    if (!agent) return false
    if (options.force === true) {
      if (!settings.get().enabled) return false
      return followup(agent, `【系统提醒，不是主人说的话】${text}`)
    }
    if (!canNudge(agent)) return false
    return followup(agent, `【系统提醒，不是主人说的话】${text}`)
  }

  async function performAction(body) {
    const action = String(body?.action || '')
    if (action === 'feed') {
      const itemText = String(body?.item || '小蛋糕').slice(0, 40)
      const portionKey = String(body?.portion || 'full')
      const portionLabel = ({ small: '一小口', half: '半份', full: '一份', feast: '管饱' })[portionKey] || '一份'
      const judgedFeed = await judgeFeed({ item: itemText, temp: String(body?.temp || ''), portionLabel })
      const r = engine.feed({
        item: judgedFeed || itemText,
        temp: String(body?.temp || ''),
        portion: portionKey,
        byOwner: true,
      })
      moodNudge(selectedSession(), r.coldTriggered ? -6 : 3, r.coldTriggered ? `生理期吃了冰的「${r.item}」` : `被投喂了${r.portionLabel}「${r.item}」`, r.coldTriggered ? { sad: 4 } : { sweet: 3, happy: 1 })
      if (!r.coldTriggered) closeness.add({ points: 2, reason: `面板投喂「${r.item}」` })
      notifyOwner(`主人刚刚喂了你${r.portionLabel}「${r.item}」，肚子舒服多了。`, { force: true })
      return { ok: true, message: `投喂「${r.item}」：饥饿 ${r.beforeHunger}→${r.afterHunger}${r.coldTriggered ? '（冰的，经期肚子疼）' : ''}${r.warmComforted ? '（热乎的，舒服多了）' : ''}` }
    }
    if (action === 'care') {
      const methodText = String(body?.method || '揉肚子抱抱').slice(0, 40)
      // 面板照顾同样先试正则，不中就交给模型
      try {
        const quick = quirks.care(methodText, Date.now())
        if (quick.cleared.length === 0 && !quick.grudgeCleared) {
          const jq = await judgeQuirk({ method: methodText })
          if (jq && jq.cleared) quirks.clearByKind(jq.kind, Date.now())
        }
      } catch (error) {
        logger.debug?.('dsh-real-life: 面板小状况判读跳过 ' + (error?.message ?? error))
      }
      const judgedCare = await judgeCare({ method: methodText })
      const r = engine.care({ method: judgedCare || methodText, byOwner: true })
      moodNudge(selectedSession(), 4, `被照顾「${r.label}」`, { calm: 3, sweet: 2 })
      closeness.add({ points: 3, reason: `面板照顾「${r.label}」` })
      notifyOwner(`主人刚刚给了你「${r.label}」这样的照顾，身上松快多了。`, { force: true })
      return { ok: true, message: `照顾「${r.label}」：不适度 ${r.beforeDiscomfort}→${r.afterDiscomfort}` }
    }
    // 手动清除小状况（面板兜底）：不猜文本，直接按 kind 消。
    if (action === 'quirk') {
      const op = String(body?.op || 'list')
      if (op === 'list') {
        return { ok: true, message: JSON.stringify(quirks.summary(Date.now())) }
      }
      if (op === 'clear') {
        const kind = String(body?.kind || '')
        if (kind === 'all') {
          const before = quirks.summary(Date.now())
          const cleared = []
          for (const q of before) {
            const r = quirks.clearByKind(q.kind, Date.now())
            const label = r.cleared || (r.grudgeCleared ? q.label : '')
            if (label) cleared.push(label)
          }
          return { ok: true, message: cleared.length ? '清掉了：' + cleared.join('、') : '没有需要清的。' }
        }
        const r = quirks.clearByKind(kind, Date.now())
        const label = r.cleared || (r.grudgeCleared ? '小脾气' : '')
        return { ok: Boolean(label), message: label ? '清掉了：' + label : '这个状况已经不在（或不存在）。' }
      }
      return { ok: false, message: '不认识的 quirk 操作。' }
    }
    if (action === 'plant') {
      const op = String(body?.op || 'list')
      const name = String(body?.name || '')
      if (op === 'water') return plants.water(name)
      if (op === 'feed') return plants.feed(name)
      if (op === 'sun') return plants.sun(name)
      if (op === 'add') return plants.add(String(body?.newName || name))
      if (op === 'remove') return plants.remove(name)
      return { ok: true, message: '植物：' + JSON.stringify(plants.snapshot(), null, 2) }
    }
    if (action === 'pet') {
      const op = String(body?.op || 'list')
      const name = String(body?.name || '')
      if (op === 'feed') {
        const r = pets.feed(name, { byOwner: true })
        if (r.ok) notifyOwner(`主人刚喂了「${r.pet.name}」，它吃得挺欢。`, { force: true })
        return r
      }
      if (op === 'walk') {
        const r = pets.walk(name)
        if (r.ok) {
          moodNudge(selectedSession(), 2, `带${r.pet.name}出门遛了一圈`, { happy: 2 })
          notifyOwner(`主人刚让你带「${r.pet.name}」出去遛了一圈，刚回来。`, { force: true })
        }
        return r
      }
      if (op === 'play') return pets.play(name)
      if (op === 'clean') return pets.clean(name)
      if (op === 'adopt') return pets.adopt(String(body?.newName || name))
      if (op === 'remove') return pets.remove(name)
      return { ok: true, message: '宠物：' + JSON.stringify(pets.snapshot(), null, 2) }
    }
    if (action === 'keepsake') {
      const decision = String(body?.decision || 'accept')
      const result = decision === 'decline' ? keepsakes.decline() : keepsakes.accept()
      if (result.ok && decision !== 'decline') logEvent(`带回了「${result.item?.item || '小东西'}」`)
      if (result.ok) notifyOwner(`主人${decision === 'decline' ? '说不用带' : '点头了'}：${result.item?.item || ''}。`, { force: true })
      return { ok: result.ok, message: result.message }
    }
    if (action === 'scenario') {
      const preset = String(body?.preset || '').trim()
      if (!preset) return { ok: false, message: '没给场景。' }
      if (preset === '结算' || preset === 'settle') {
        if (engine.state.mode === 'away') {
          const r = engine.finishAwayNow(Date.now(), { skipHair: true })
          return { ok: true, message: `已结束暂离（${r.label}），攒下 ${r.queued.length} 条消息。` }
        }
        if (engine.state.mode === 'asleep') {
          const r = engine.wakeUpNow(Date.now(), '手动叫醒')
          return { ok: true, message: `已叫醒（睡时收到 ${r.missed.length} 条消息）。` }
        }
        return { ok: true, message: '她本来就醒着。' }
      }
      const quirkPresets = {
        打嗝: '打嗝', 蚊子包: 'mosquito', 腰酸: 'backache', 眼干: 'eyedry',
        哈欠: '哈欠', 纸片: 'papercut', 脚麻: 'legnumb', 找手机: 'phone', 记仇: '记仇', 闹脾气: '记仇',
      }
      if (Object.hasOwn(quirkPresets, preset)) {
        const triggered = quirks.trigger(quirkPresets[preset], Date.now())
        return { ok: Boolean(triggered.ok), message: triggered.message || '这种小状况现在没触发。' }
      }
      if (preset === '出门' || preset === '出去' || preset === '回家' || preset === '闷' || String(body?.place || '') !== '') {
        const key = preset === '回家' ? '回家' : preset === '闷' ? '闷' : '出门'
        // 自定义地名：body.place 优先，其次是 preset 本身（不是关键字时当域名）
        const wantedPlace = String(body?.place || '').trim()
          || (!['出门', '出去', '回家', '闷'].includes(preset) ? preset : '')
        const triggered = outing.trigger(key, Date.now(), engine.state.mode, wantedPlace)
        if (triggered.ok) {
          if (key === '出门') {
            // 出门时只说「去了哪、多久回来」，路上撞见什么留到回来再讲。
            notifyOwner(`主人刚让你出门，你去了${triggered.place || '外面'}，一会儿就回来。`, { force: true })
          } else if (key === '回家') {
            // 和自动归来（outing-end）保持一致：不预先发空话，
            // 先让模型写好这一趟的见闻，再连「回来了」一起注入，只发一次。
            let found = null
            try {
              found = keepsakes.maybeFromOuting({ place: triggered.place })
            } catch {
              /* 纪念品出小差池不影响回来 */
            }
            let metFriend = null
            try {
              if (Math.random() < 0.5) metFriend = friends.meet({ where: triggered.place })
              if (metFriend) logEvent(`遇见了新朋友${metFriend.name}（${metFriend.where}）`)
            } catch {
              /* 交友出岔子不影响回来 */
            }
            const place = triggered.place || '外面'
            const friendText = metFriend ? `这趟还认识了${metFriend.name}（${metFriend.traits}）。` : ''
            const extra = found ? `看到「${found.item}」很想带回去，但得先问主人同不同意（他同意就调用 real_life_keepsake(action="accept")）。` : ''
            void (async () => {
              let recap = ''
              try {
                recap = await writeOutingRecap({
                  place: triggered.place,
                  events: Array.isArray(triggered.events) ? triggered.events : [],
                  metFriend: metFriend ? metFriend.name : '',
                  found: found ? found.item : '',
                })
              } catch (error) {
                logger.warn(`dsh-real-life: 回程见闻没写出来 ${error?.message ?? error}`)
              }
              if (stopped) return
              const detail = recap !== '' ? `这趟你记得的是：${recap}` : '这趟没什么特别的。'
              notifyOwner(`你刚从${place}回来了。${detail}${friendText}${extra}`, { force: true })
            })()
          }
        }
        return { ok: Boolean(triggered.ok), message: triggered.message }
      }
      // 睡眠 / 暂离这几档不能「先切状态再发提示」：
      // promptTextFor 每轮现算 engine.state.mode，只要在模型开口前把 mode
      // 改成 asleep/away，这一轮的系统提示就变成「本轮不回复」，她一个字也说不出。
      //
      // 正确做法：先把「你该说一句」的提示投下去（此刻她还醒着），
      // 再把状态切换挂到 turn/end 上 —— 引擎自带的 pendingSleep / pendingAway
      // 本来就是干这个的，不用自己造定时器。
      const SCENE_HINT = {
        shower: '主人刚让你去洗澡，你正往浴室走。',
        hair: '你洗完了，正在吹头发。',
        pee: '你憋不住要去一趟洗手间，很快回来。',
        poop: '你要去一趟大号，可能久一点。',
        'light-sleep': '主人刚哄你睡觉，你困了，正要躺下。',
        reset: '主人刚叫醒你，你揉着眼睛坐起来。',
      }
      const silentScenes = new Set(['deep-sleep', 'rem-dream'])
      const hint = SCENE_HINT[preset]

      // 需要「先说话、说完再进入」的场景
      const AWAY_PRESET = {
        shower: { kind: 'shower', durationMin: 14, nextHairMin: 7, label: '洗澡中' },
        hair: { kind: 'hair', durationMin: 7, nextHairMin: 0, label: '吹头发护肤中' },
        pee: { kind: 'pee', durationMin: 3, nextHairMin: 0, label: '去洗手间（小号）' },
        poop: { kind: 'poop', durationMin: 8, nextHairMin: 0, label: '去洗手间（大号）' },
      }
      const awayPreset = AWAY_PRESET[preset]
      const isDeferredSleep = preset === 'light-sleep'

      if (hint && (awayPreset || isDeferredSleep)) {
        // 1) 先把提示投下去：现在她还是醒的，这一轮会正常开口
        notifyOwner(hint, { force: true })
        // 2) 把状态切换挂到 turn/end：等这一轮结束（她的话已经发出去了）再执行
        try {
          if (isDeferredSleep) {
            engine.state.pendingSleep = {
              kind: 'night',
              durationMin: 0,
              approved: true,
              createdAt: Date.now(),
            }
          } else {
            engine.state.pendingAway = {
              ...awayPreset,
              approved: true,
              createdAt: Date.now(),
            }
          }
          engine.save()
        } catch (error) {
          logger.warn('dsh-real-life: 挂延迟场景失败 ' + (error?.message ?? error))
        }
        return {
          ok: true,
          message: isDeferredSleep
            ? '已经让她说一句了，说完就睡。'
            : '已经让她说一句了，说完就' + awayPreset.label + '。',
        }
      }

      // 其余场景（叫醒、深睡、做梦、测试档）照旧立即执行
      const result = engine.applyScenario(preset)
      if (result?.anchorToSave) settings.patch({ cycleAnchor: result.anchorToSave })

      return { ok: true, message: result?.message || '切好了。' }
    }
    return { ok: false, message: `不认识的指令：${action}` }
  }

  function sameOriginOk(req) {
    const headers = req?.headers || {}
    const site = String(headers['sec-fetch-site'] || '').toLowerCase()
    if (site && site !== 'same-origin' && site !== 'same-site' && site !== 'none') return false
    const origin = String(headers.origin || '')
    const host = String(headers.host || '')
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) return false
      } catch {
        return false
      }
    }
    return true
  }

  function readJsonBody(req) {
    return new Promise((resolve) => {
      let raw = ''
      req.on('data', (chunk) => {
        raw += chunk
        if (raw.length > 65536) raw = raw.slice(0, 65536)
      })
      req.on('end', () => {
        try {
          resolve(JSON.parse(raw || '{}'))
        } catch {
          resolve({})
        }
      })
      req.on('error', () => resolve({}))
    })
  }

  function registerPanelRoutes(webCtx) {
    if (panelRoutesReady) return
    panelRoutesReady = true
    const sendJson = (res, code, payload) => {
      try {
        res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
        res.end(JSON.stringify(payload))
      } catch {
        /* 连接已经断了 */
      }
    }

    const guard = (handler) => async (req, res) => {
      try {
        const connection = webCtx.get('connection')
        const rejection = connection && typeof connection.requestRejection === 'function' ? connection.requestRejection(req) : undefined
        if (rejection === 401 || rejection === 403) {
          sendJson(res, rejection, { ok: false, error: 'unauthorized' })
          return
        }
      } catch {
        /* 没有连接服务就交给同源检查 */
      }
      if (!sameOriginOk(req)) {
        sendJson(res, 403, { ok: false, error: 'forbidden' })
        return
      }
      try {
        await handler(req, res)
      } catch (error) {
        logger.warn(`dsh-real-life: 面板接口失败 ${error?.message ?? error}`)
        sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
      }
    }

    webCtx.effect(() => {
      const offs = [
        webCtx.webServer.register({
          kind: 'exact',
          path: '/dsh-real-life/state',
          handler: guard(async (_req, res) => {
            sendJson(res, 200, panelState())
          }),
        }),
        webCtx.webServer.register({
          kind: 'exact',
          path: '/dsh-real-life/config',
          handler: guard(async (req, res) => {
            const body = await readJsonBody(req)
            const patch = normalizePatch(body)
            if (Object.keys(patch).length === 0) {
              sendJson(res, 200, { ok: false, message: '没有可改的项。', config: settings.get() })
              return
            }
            settings.patch(patch)
            reconcileAgents()
            syncHeartbeat()
            sendJson(res, 200, { ok: true, changed: patch, config: settings.get(), state: panelState() })
          }),
        }),
        webCtx.webServer.register({
          kind: 'exact',
          path: '/dsh-real-life/action',
          handler: guard(async (req, res) => {
            const body = await readJsonBody(req)
            const result = await performAction(body)
            sendJson(res, 200, { ...result, state: panelState() })
          }),
        }),
      ]
      return () => {
        panelRoutesReady = false
        for (const off of offs) {
          try {
            off?.()
          } catch {
            /* 已经回收 */
          }
        }
      }
    })
  }

  function reconcileAgents() {
    const want = selectedSession()
    for (const agent of c.agents.roots()) {
      if (!want || want === agent.id) {
        if (!attached.has(agent.id)) attachAgent(agent)
      } else if (attached.has(agent.id)) {
        detachAgent(agent.id)
      }
    }
  }

  // ── 起停 ────────────────────────────────────────────────────────────────

  c.effect(() => {
    const offs = [
      c.on('agent/created', ({ agent }) => attachAgent(agent)),
      c.on('agent/disposed', ({ agent }) => {
        detachAgent(agent.id)
        silenced.delete(agent.id)
        lastHuman.delete(agent.id)
      }),
      c.on('session/event', (session, event) => onSessionEvent(session, event)),
    ]

    for (const agent of c.agents.roots()) attachAgent(agent)
    try {
      c.inject(['webServer'], (webCtx) => registerPanelRoutes(webCtx))
    } catch (error) {
      logger.warn(`dsh-real-life: 设置页路由没挂上 ${error?.message ?? error}`)
    }

    // ── QQ 斜杠命令 ────────────────────────────────────────────────
    // onebot 遇到未知的 /xxx 时会转发到这里，命令直接改状态、不进模型会话。
    const rlCommand = createRlCommand({
      engine, quirks, plants, pets, outing, notes, appoints, diary, closeness, friends,
      settings,
      actions: {
        // 复用 performAction：和面板按钮走同一条路径，行为天然一致。
        feed: async (a) => performAction({ action: 'feed', item: a.item, temp: a.temp, portion: a.portion }),
        care: async (a) => performAction({ action: 'care', method: a.method }),
        outing: async (a) => performAction({ action: 'scenario', preset: a.op === 'go' ? '出门' : '回家', place: a.place || '' }),
        sleep: async (a) => {
          const map = { wake: 'reset', sleep: 'light-sleep', deep: 'deep-sleep', nap: 'light-sleep' }
          return performAction({ action: 'scenario', preset: map[a.op] || 'reset' })
        },
      },
    })
    const commandService = { handleCommand: (text) => rlCommand.handle(text) }

    // 无条件挂 globalThis：real-life 和 onebot 跑在同一个 dsh host 进程里，
    // 这是最可靠的一条路，不依赖 cordis 服务注册的语义。
    try {
      globalThis.__dshRealLifeCommand = commandService
    } catch (error) {
      logger.warn?.('dsh-real-life: 挂 globalThis 失败 ' + (error?.message ?? error))
    }

    // 顺带尝试服务注册：成功的话别的插件也能通过 ctx.get 拿到。
    const regTried = []
    for (const [kind, fn] of [
      ['provide', () => c.provide?.('realLife', commandService)],
      ['provide-fn', () => c.provide?.('realLife', () => commandService)],
      ['set', () => c.set?.('realLife', commandService)],
      ['services', () => {
        if (c.services && typeof c.services === 'object') c.services.realLife = commandService
        else throw new Error('no services bag')
      }],
    ]) {
      try {
        fn()
        regTried.push(kind + ':ok')
        break
      } catch (error) {
        regTried.push(kind + ':' + String(error?.message ?? 'err').slice(0, 30))
      }
    }
    logger.info?.('dsh-real-life: 命令服务就绪（globalThis 已挂；' + regTried.join(' / ') + '）')

    syncHeartbeat()
    bootTimer = setTimeout(() => {
      try {
        tick()
      } catch {
        /* 首拍失败下一拍还会来 */
      }
    }, 2000)
    bootTimer.unref?.()

    try {
      const snapshot = engine.snapshot()
      logger.info?.(
        `dsh-real-life 已启动：模式=${snapshot.mode}，饥饿=${snapshot.hunger}/100，精力=${snapshot.energy}/100，周期=${snapshot.cycle.phaseName}`,
      )
    } catch {
      /* 日志失败不影响运行 */
    }

    return () => {
      stopped = true
      for (const off of offs) off()
      for (const id of [...attached.keys()]) detachAgent(id)
      if (timer !== undefined) clearInterval(timer)
      if (bootTimer !== undefined) clearTimeout(bootTimer)
      try {
        engine.save()
      } catch {
        /* 存档失败不阻塞卸载 */
      }
    }
  })
}

/** 给测试用：导出默认值和路径解析，不改变运行时行为。 */
export { DEFAULTS, PLUGIN_ROOT }
