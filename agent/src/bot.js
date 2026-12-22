/**
 * bot.js —— 常驻 bot：连接、重连、聊天监听、事件队列、控制接口
 *
 * 与星露谷的对应关系：
 *   星露谷模组 = 游戏内的 mod（执行层 + 观察层 + MCP 服务器）
 *   这里 = ctrl-bot.js（执行层 + 观察层 + TCP/HTTP 控制接口）
 *
 * 关键设计（解决原来「说一句做一次」「走一步思考一大段」）：
 *  - 聊天不是「阻塞轮询」，而是**事件推入队列**：bot 一收到消息立刻入队
 *    并（在有 HTTP 时）推给等待方，不再靠 10 秒一轮的轮询。
 *  - 动作与聊天解耦：动作执行期间消息照样入队，不丢。
 */

import mineflayer from 'mineflayer'
import { pathfinder } from 'mineflayer-pathfinder'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createActions } from './actions.js'
import { createSense, senseHelp } from './sense.js'
import { createSnapshotter } from './snapshot.js'
import { createMessenger, isInstant, translateSystemMessage } from './messaging.js'
import { runRaw, rawHelp } from './raw.js'
import { makeHelp } from './help.js'
import { buildState, stateFingerprint, mobThreat } from './world.js'

const OWNER = process.env.MC_OWNER || 'master'
const HOST = process.env.MC_HOST || '127.0.0.1'
const PORT = Number(process.env.MC_PORT || 25565)
const USERNAME = process.env.MC_USERNAME || 'DeepSeek'
const VERSION = process.env.MC_VERSION || '1.21.1'
const STATE_DIR = process.env.MC_STATE_DIR || join(process.cwd(), 'state')

mkdirSync(STATE_DIR, { recursive: true })
const INBOX_FILE = join(STATE_DIR, 'chat-inbox.jsonl')
const NOTES_FILE = join(STATE_DIR, 'notes.md')

/** 系统事件白名单：[正则, 事件名] */
const SYSTEM_PATTERNS = [
  [/(\w+) joined the game/i, 'join'],
  [/(\w+) left the game/i, 'leave'],
  [/(\w+) was slain by/i, 'death'],
  [/(\w+) was shot by/i, 'death'],
  [/(\w+) drowned/i, 'death'],
  [/(\w+) blew up/i, 'death'],
  [/(\w+) fell from a high place/i, 'death'],
  [/(\w+) burned to death/i, 'death'],
  [/(\w+) starved to death/i, 'death'],
  [/(\w+) suffocated/i, 'death'],
  [/(\w+) has made the advancement/i, 'advancement'],
  [/(\w+) has completed the challenge/i, 'advancement'],
  [/(\w+) is now AFK/i, 'presence'],
  [/(\w+) is no longer AFK/i, 'presence'],
]

/**
 * 解析一行聊天。返回 null 表示不关心。
 * 兼容 <master> 和 <[AFK] master> 两种前缀（踩过的坑）。
 */
export function parseChat(line) {
  if (typeof line !== 'string') return null
  if (line.startsWith('You whisper') || line.startsWith('To ')) return null
  const m = line.match(/^<(?:\[[^\]]*\]\s*)*([A-Za-z0-9_]{2,16})>\s+(.+)$/)
  if (m) {
    const who = m[1]
    const text = m[2].trim()
    if (!text || text.startsWith('/')) return null
    return { kind: 'chat', who, text }
  }
  for (const [re, event] of SYSTEM_PATTERNS) {
    const mm = line.match(re)
    if (mm) return { kind: 'system', who: mm[1] ?? 'server', event, text: line }
  }
  return null
}

/** 系统事件 → 中文标签（给状态里那一节用） */
function eventLabel(event) {
  return {
    join: '进入游戏', leave: '离开游戏', death: '死亡', advancement: '达成成就',
    presence: 'AFK 变化', low_health: '生命偏低', bot_death: '我死了', spawn: '上线',
    mob_near: '怪物靠近', mob_danger: '怪物逼近（危险）',
  }[event] ?? event ?? '事件'
}

/**
 * 「游戏内动态」那一节，一行该怎么写。
 *
 * 🔴 2026-12-06 修两个显示问题（使用者指出）：
 *   ① 「· 我死了：我死了」—— 标签和原文一模一样，重复一整句。
 *   ② 死亡只说「谁死了」，把原因丢了（原文里其实有 `was slain by Zombie`）。
 *
 * 规则（按优先级）：
 *   · 原文能翻译出东西（含原因）→ 直接用翻译后的整句，不再拼标签
 *   · 原文没有 / 翻译不出，但和标签不同 → 「标签：原文」
 *   · 两者一样 → 只写一次
 */
function localizeSystemLine(ev, label) {
  const raw = String(ev?.text ?? '').trim()
  const zh = translateSystemMessage(ev)

  // 翻译结果可用，且不是「退回固定标签」那种兜底 → 直接用它（它已经含原因了）
  if (zh && zh !== raw) return zh
  // 原文和标签不同：拼起来（比如 low_health 的「生命偏低：生命只剩 8/20」）
  if (raw && raw !== label) return `${label}：${raw}`
  // 一样 / 没有原文：只说一次
  return label
}

export function createBot({ logger = () => {} } = {}) {
  const events = []          // 系统事件队列（join/death/low_health…），不含玩家发言
  const listeners = new Set() // 给插件层（agent）用的订阅者
  let bot = null
  let actions = null
  let sense = null
  let snapper = null
  let ready = false
  let lastFingerprint = ''
  let reconnectTimer = null
  let inflight = null
  let chatSeq = 0
  let lastHealthBucket = 'ok'
  // 怪物靠近预警：entityId → 'near' | 'critical'，用来去抖（只在升级时报一次）
  // 和 lastHealthBucket 同样的思路：不是「怪物在不在」而是「有没有变得更危险」
  const mobAlertState = new Map()
  // 2026-11-30 改成威胁加权：这两个数字是「威胁系数=1（普通僵尸）」时的基准半径，
  // 威胁系数更高的怪（苦力怕=5、监守者=6）会按 sqrt(威胁) 放大半径更早预警——
  // 之前这里是固定半径，和 perceive()/hunt() 早就在用的威胁排序不一致：
  // 苦力怕隔着 8 格本该比旁边 3 格的僵尸更危险，固定半径却完全不预警，直到它凑近 5 格才报，
  // 可能已经点燃引线了。sqrt 而不是线性放大，避免威胁 6 的怪把半径拉到离谱的距离。
  const MOB_WARN_RADIUS = 10    // 基准「靠近」半径（威胁系数=1 时）
  const MOB_DANGER_RADIUS = 5   // 基准「危险」半径（威胁系数=1 时）
  const startedAt = Date.now()

  const log = (m) => logger(String(m))

  /**
   * 消息调度器：把「玩家说话」按 ①②③④ 规则交给工具调用。
   * 具体规则见 messaging.js 顶部注释。
   */
  const messenger = createMessenger({ logger: log })

  // ── 事件队列 ────────────────────────────────────────────────
  /**
   * 推一条事件进队列。
   *
   * 🔴 关键区分（2026-11-30 使用者反馈后改的）：
   *   `kind: 'chat'`  = **有玩家在游戏里对我说话** → 值得单独触达一次对话
   *   `kind: 'system'`= 世界事件（生命预警/死亡/进出/成就）→ **只在上下文里出现**
   *
   *   系统事件绝不能单独当成一条「有人在跟我说话」投递出去：
   *     · 它没有「该回谁」的信息，投出去只会让会话莫名启动一轮；
   *     · 实测被投到了**别的会话**，那边一直收到「·【游戏内】我死了」，
   *       反复触发回复，完全没法用。
   *   现在它们进同一条队列（`/events` 一起返回、`/state` 一起显示），
   *   但插件那一侧只把 `kind:'chat'` 的投递成消息，其余靠 state 带出。
   */
  const pushEvent = (ev) => {
    ev.id = ++chatSeq
    ev.ts = Date.now()
    ev.handled = false
    events.push(ev)
    if (events.length > 500) events.splice(0, events.length - 500)
    try { appendFileSync(INBOX_FILE, JSON.stringify(ev) + '\n') } catch {}
    for (const l of listeners) { try { l(ev) } catch {} }
  }

  const takeEvents = () => events.filter((e) => !e.handled)
  const ack = (ids) => {
    const set = new Set((ids ?? events.map((e) => e.id)).map(Number))
    for (const e of events) if (set.has(e.id)) e.handled = true
    // 清掉已处理且总队列过长
    if (events.length > 200) {
      const keep = events.filter((e) => !e.handled)
      events.length = 0
      events.push(...keep)
    }
    return ack_count()
  }
  const ack_count = () => events.filter((e) => !e.handled).length

  // ── 连接 ────────────────────────────────────────────────────
  const connect = () => {
    log(`连接 ${HOST}:${PORT} 作为 ${USERNAME} …`)
    bot = mineflayer.createBot({
      host: HOST, port: PORT, username: USERNAME,
      auth: 'offline', version: VERSION,
      hideErrors: false,
    })
    bot.loadPlugin(pathfinder)
    actions = createActions(bot, {
      // 规则 ②：长动作（mine/chop/fell/attack…）在循环里问这个，
      // 一有**玩家发言**就「做完当前这一步」然后中止。
      // ⚠ 用 hasChat 而不是 has：系统事件（谁上线了）不该把正在挖的矿打断。
      hasIncomingMessage: () => messenger.hasChat(),
      // wait 用它把「有人说话了」连同**内容**一起返回。
      // 这是「我这一轮结束、但用户还在游戏里」时唯一能拿到消息的路。
      takeMessages: () => messenger.take(),
      // 系统事件和玩家发言用不同符号，一眼分开（💬 要回 / ·【游戏内】只需知道）
      formatMessages: (list) => messenger.format(list),
    })
    sense = createSense(bot)
    snapper = createSnapshotter(bot, { port: Number(process.env.MC_VIEW_PORT || 3111) })

    bot.once('spawn', () => {
      ready = true
      lastFingerprint = ''
      mobAlertState.clear() // 重连后 entity id 会变，旧的预警状态作废，避免误判
      const p = bot.entity.position
      log(`READY (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`)
      pushEvent({ kind: 'system', who: 'server', event: 'spawn', text: `bot 已上线（${USERNAME}）` })
    })

    bot.on('message', (jsonMsg) => {
      const line = jsonMsg.toString()
      const ev = parseChat(line)
      if (!ev) return
      // 只关心 owner 的聊天 + 系统事件
      if (ev.kind === 'chat' && OWNER && ev.who !== OWNER) return

      // 🔴 2026-12-01 起：玩家发言只走 messenger 一条路（不再双写）。
      // 🔴 2026-12-02 起：**值得知道的系统事件也走 messenger**
      //    （join/leave/death/advancement/bot_death，见 messaging.js 的 NOTIFY_EVENTS）。
      //    为什么：我在挖矿时不会去调 state，「谁上线了」「谁死了」就永远看不到。
      //    其余系统事件（low_health/mob_near/spawn…）噪声大，仍只进 events 当背景。
      //    注意：同一事件**两边都存**（messenger 负责送达，events 负责 state 里回溯），
      //    但它们各自有独立的已读标记，不会互相吃掉。
      if (ev.kind === 'chat') {
        messenger.push(ev)
      } else {
        pushEvent(ev)
        messenger.push(ev) // 内部会按 NOTIFY_EVENTS 过滤，不在名单里的直接忽略
      }
    })

    bot.on('health', () => {
      // 只在真正危险时提醒，且**去抖**：低血量只在跨过阈值时报一次，
      // 否则被打一次会刷出十几条 low_health，把聊天挤掉（踩过）。
      const hp = bot.health ?? 20
      const bucket = hp <= 4 ? 'critical' : hp <= 8 ? 'low' : 'ok'
      if (bucket === lastHealthBucket) return
      const prev = lastHealthBucket
      lastHealthBucket = bucket
      if (bucket === 'ok') return
      // 只在变差时提醒（回血不刷屏）
      if (prev === 'critical' || (prev === 'low' && bucket === 'critical')) return
      pushEvent({ kind: 'system', who: 'server', event: 'low_health', text: `生命只剩 ${Math.round(hp)}/20` })
    })

    bot.on('death', () => {
      // 🔴 2026-12-02：先通知动作层「我死了」，让正在跑的 mine/chop/goto 立刻中止。
      //    否则会出现使用者说的那种怪事：在远处挖矿被打死、复活到出生点，
      //    命令还在执行，bot 又傻乎乎跑回矿洞继续挖（路上可能再死一次），
      //    而且死的时候东西已经掉在原地了，跑回去也白搭。
      try { actions?.noteDeath?.() } catch { /* 动作层还没初始化 */ }
      // 顺手把寻路和控制状态清掉，别让尸体还在地上打转
      try { bot.pathfinder?.setGoal(null) } catch { /* 没在寻路 */ }
      try { bot.clearControlStates?.() } catch { /* 同上 */ }
      pushEvent({ kind: 'system', who: 'server', event: 'bot_death', text: '我死了' })
      setTimeout(() => { try { bot.chat('/respawn') } catch {} }, 800)
    })

    bot.on('kicked', (reason) => {
      ready = false
      log(`KICKED ${JSON.stringify(reason)}`)
      scheduleReconnect()
    })

    bot.on('error', (e) => log(`ERR ${e?.message ?? e}`))

    bot.on('end', (reason) => {
      ready = false
      log(`END ${reason}`)
      scheduleReconnect()
    })
  }

  const scheduleReconnect = () => {
    if (reconnectTimer) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, 5000)
    log('5 秒后重连')
  }

  /**
   * 怪物靠近预警：每 2 秒扫一次附近的怪，只在「变得更危险」时推事件
   * （和 low_health 同样的去抖思路：一直有怪在附近不会刷屏，只有新靠近/变危险才报一次）。
   *
   * 🔴 为什么用一个常驻的 setInterval 而不是每次 connect() 里开一个：
   *   bot 断线重连会反复调用 connect()，如果在 connect() 里 setInterval，
   *   每次重连都会多开一个定时器、同一只怪会被重复预警 N 次（和旧的「插件像没装一样」
   *   是同一类坑——状态散落在会被重复初始化的地方）。这里只建一次定时器，
   *   每次 tick 自己检查 bot?.entity 是否存在即可，天然兼容断线重连。
   */
  const checkMobProximity = () => {
    if (!bot?.entity) return
    const me = bot.entity.position
    const seenIds = new Set()
    const newDanger = []
    const newNear = []
    for (const e of Object.values(bot.entities ?? {})) {
      if (e === bot.entity) continue
      if (e.type !== 'mob' && e.type !== 'hostile') continue
      const d = e.position.distanceTo(me)
      const threat = mobThreat(e.name ?? e.type)
      const scale = Math.sqrt(threat) // sqrt 放大：威胁翻 4 倍，半径只翻 2 倍，不会离谱
      const warnR = MOB_WARN_RADIUS * scale
      const dangerR = MOB_DANGER_RADIUS * scale
      if (d > warnR) continue
      seenIds.add(e.id)
      const bucket = d <= dangerR ? 'critical' : 'near'
      const prev = mobAlertState.get(e.id)
      if (bucket === 'critical' && prev !== 'critical') newDanger.push({ name: e.name ?? e.type, d })
      else if (bucket === 'near' && !prev) newNear.push({ name: e.name ?? e.type, d })
      mobAlertState.set(e.id, bucket)
    }
    // 怪跑远了/死了：清掉它的状态，下次再靠近能重新预警（不会永久哑掉）
    for (const id of [...mobAlertState.keys()]) {
      if (!seenIds.has(id)) mobAlertState.delete(id)
    }
    // 同一轮里危险优先；避免「同时报两条」刷屏
    if (newDanger.length) {
      const desc = newDanger.slice(0, 3).map((m) => `${m.name}(${m.d.toFixed(1)}格)`).join('、')
      pushEvent({ kind: 'system', who: 'server', event: 'mob_danger', text: `怪物逼近：${desc}，很危险` })
    } else if (newNear.length) {
      const desc = newNear.slice(0, 3).map((m) => `${m.name}(${m.d.toFixed(1)}格)`).join('、')
      pushEvent({ kind: 'system', who: 'server', event: 'mob_near', text: `附近出现怪物：${desc}` })
    }
  }
  setInterval(checkMobProximity, 2000)

  // ── 状态 ────────────────────────────────────────────────────
  /**
   * 当前状态 + 未读动态。
   *
   * 未读分两类，**分开列**（混在一起会让人误以为都是「有人在跟我说话」）：
   *   · 玩家说话 → 「有人在游戏里说话」一节（这是要回的）
   *   · 世界事件（生命/死亡/进出…） → 「游戏内动态」一节（这是背景，通常不用回）
   */
  const getState = (opts = {}) => {
    if (!bot?.entity) return '（还没进入世界）'
    const notes = []
    if (opts.withChat !== false) {
      // 只从 events（系统事件）取 —— 玩家发言已经不在这个队列里了
      for (const e of takeEvents()) {
        /**
         * 「游戏内动态」这一节怎么写。
         *
         * 🔴 2026-12-06 修两个显示问题（使用者指出）：
         *   ① 「· 我死了：我死了」—— 标签和原文一样，重复了一整句。
         *   ② 死亡只说「谁死了」，把原因丢了（原文里有 `was slain by Zombie`）。
         *
         * 规则：
         *   · 原文里已经含原因（英文整句）→ 用本地化后的整句，不再拼标签
         *   · 标签和原文一样 → 只写一次
         *   · 其余 → 正常拼「标签：原文」
         */
        const label = eventLabel(e.event)
        const raw = String(e.text ?? '').trim()
        const shown = localizeSystemLine(e, label)
        notes.push('· ' + shown)
        void raw
      }
    }
    // 玩家发言从 messenger 拿「只看不取」：state 是快照，不应该消费掉待投递消息
    // （真正的投递由下一次工具调用完成）。
    const chats = opts.withChat === false ? [] : messenger.peek().map((m) => `💬 ${m.who}：${m.text}`)
    return buildState(bot, { full: opts.full, chat: chats, notes })
  }

  const fingerprint = () => (bot?.entity ? stateFingerprint(bot) : 'no-entity')

  // ── 执行一条动作 ────────────────────────────────────────────
  /** @returns {Promise<string>} 结果文字 */
  const run = async (name, args = {}) => {
    if (!ready || !actions) return '失败：bot 还没上线（等几秒或检查 25565）'
    if (inflight) return `失败：上一个动作（${inflight}）还没做完`
    const fn = actions[name]
    if (typeof fn !== 'function') return `失败：没有动作 ${name}`
    inflight = name
    try {
      const r = await fn(...(Array.isArray(args) ? args : []))
      return typeof r === 'string' ? r : JSON.stringify(r)
    } catch (e) {
      return '失败：' + (e?.message ?? e)
    } finally {
      inflight = null
    }
  }

  /** 按名字+对象参数调用（给 HTTP / 插件层用） */
  /**
   * 真正执行工具的内部实现（不含消息调度）。
   * 调度逻辑在下面的 call 里，因为「拦截」必须在**执行之前**发生。
   */
  const callInner = async (name, args = {}) => {
    if (!ready || !actions) return '失败：bot 还没上线'
    const a = args ?? {}

    /**
     * 取「物品名」参数 —— `item` 和 `name` 都认。
     *
     * 🔴 2026-12-06 修（另一个会话实测踩到的）：
     *    命令之间的参数名不统一：`inv`/`smelt` 认 `item`，
     *    `drop`/`eat`/`equip`/`craft`/`mine` 只认 `name`。
     *    于是 `{"action":"drop","args":{"item":"stone_sword"}}` 里的 item 被**静默忽略**，
     *    drop 拿到 undefined → 走了「丢掉手上的东西」分支 → 扔掉了 13 块牛排。
     *
     *    这是最难查的一类 bug：**不报错，还回一句「成功」**，
     *    只是干的事不是你想要的。所以统一成一个取值函数，
     *    两种写法都支持，谁也别猜。
     */
    const ITEM = (x) => x?.item ?? x?.name ?? x?.itemName ?? x?.block

    // ── 感知命令（只读，不进 inflight，可以和动作并发）──
    const senses = {
      pos: () => sense.pos(),
      block_at: () => sense.blockAt(a.x, a.y, a.z),
      inv: () => sense.inv(a.item ?? a.name),
      held: () => sense.held(),
      entities: () => sense.entities(a.radius),
      mobs: () => sense.mobs(a.radius),
      drops: () => sense.drops(a.radius),
      players: () => sense.players(),
      time: () => sense.time(),
      health: () => sense.health(),
      scan: () => sense.scan(a.radius, a.filter ?? a.block),
      safe: () => sense.safe(),
      route: () => sense.route(a.x, a.y, a.z),
      perceive: () => sense.perceive(a.radius),
      // events：看未处理事件队列（只读）。
      // 之前漏接了 —— help 里写了、插件也能调，但路由表里没有，
      // 一调就回「没有动作 events」（2026-12-01 全量冒烟测出来的）。
      events: () => {
        // 只列系统事件（玩家发言在 messenger 里，由工具调用按规则送达，
        // 不该从这条路被「看」出来 —— 否则等于留了个后门，绕过打断规则）。
        const list = takeEvents()
        if (!list.length) return '成功：队列是空的（没有未处理的系统事件）'
        const lines = list.map((e) =>
          `· [${e.id}] ${e.who ?? ''}${e.event ? '/' + e.event : ''}：${e.text}`)
        return `成功：${list.length} 条未处理系统事件\n${lines.join('\n')}`
      },
    }
    if (senses[name]) {
      try {
        const out = await senses[name]()
        return typeof out === 'string' ? out : JSON.stringify(out)
      } catch (e) {
        return '失败：' + (e?.message ?? e)
      }
    }
    // find 是异步的（要扫更大范围）
    if (name === 'find') {
      try { return await sense.find(a.name ?? a.block, a.radius) }
      catch (e) { return '失败：' + (e?.message ?? e) }
    }

    // ── 万能入口：调用任何还没被封装的能力 ──
    if (name === 'raw') {
      try {
        const r = await runRaw(bot, a)
        return r.text
      } catch (e) {
        return '失败：raw 出错 —— ' + (e?.message ?? e)
      }
    }

    // ── 第一视角：viewer 服务 / 截图（注意：不能用 look，look 是「转向」）──
    if (name === 'viewer') {
      if (!snapper) return '失败：截图模块没初始化（bot 还没连上？）'
      try { return await snapper.startViewer(a) }
      catch (e) { return '失败：启动 viewer 出错 —— ' + (e?.message ?? e) }
    }
    if (name === 'screenshot' || name === 'shot' || name === 'see') {
      if (!snapper) return '失败：截图模块没初始化（bot 还没连上？）'
      try { return await snapper.capture(a) }
      catch (e) { return '失败：截图出错 —— ' + (e?.message ?? e) }
    }

    const named = {
      goto: () => actions.goto(a.x, a.y, a.z, a.range),
      // 完整版 goto：可选 dig / tower / range
      go: () => actions.goTo(a.x, a.y, a.z, { range: a.range, dig: a.dig, tower: a.tower }),
      tp: () => Promise.resolve(actions.tp(a.x, a.y, a.z)),
      gate: () => Promise.resolve(actions.gate(a.x, a.y, a.z)),
      plan: () => actions.plan(a.x, a.y, a.z, { range: a.range, dig: a.dig, tower: a.tower, timeoutMs: a.timeoutMs }),
      // 建房子框架：自动砌四面墙，不用一格一格手动放
      build: () => actions.buildFrame(a),
      look: () => Promise.resolve(actions.look(a.dir)),
      look_at: () => Promise.resolve(actions.lookAt(a.x, a.y, a.z)),
      stop: () => Promise.resolve(actions.stop()),
      dig: () => actions.dig(a.x, a.y, a.z, a.force),
      fell: () => actions.fell(a.x, a.y, a.z),
      pickup: () => actions.pickup(),
      // 物品名参数：`item` 和 `name` 都认（见下面 ITEM 的注释）
      place: () => actions.place(a.x, a.y, a.z, ITEM(a)),
      craft: () => actions.craft(ITEM(a), a.count),
      attack: () => actions.attack(a.who ?? ITEM(a)),
      eat: () => actions.eat(ITEM(a)),
      say: () => Promise.resolve(actions.say(a.text)),
      cmd: () => Promise.resolve(actions.command(a.cmd ?? a.command)),
      drop: () => actions.drop(ITEM(a)),
      equip: () => actions.equip(ITEM(a)),
      // 批量语义动作（思考链短的关键）
      chop: () => actions.chop(a.count),
      mine: () => actions.mine(ITEM(a), a.count),
      pillar: () => actions.pillar(a.blocks),
      follow: () => actions.follow(a.name, a.distance),
      wait: () => actions.wait(a.seconds),
      // 复合/控制动作
      wander: () => actions.wander(a.dir, a.seconds),
      line: () => actions.line(a.dir, a.count, ITEM(a)),
      bridge: () => actions.bridge(a.count, ITEM(a)),
      tunnel: () => actions.tunnel(a.length),
      hunt: () => actions.hunt(a.seconds, a.radius),
      follow_entity: () => actions.followEntity(a.name, a.distance),
      follow_status: () => Promise.resolve(actions.followStatus()),
      sleep: () => actions.sleep(a.timeout),
      open_door: () => actions.openDoor(a.x, a.y, a.z, a.open),
      sneak: () => Promise.resolve(actions.sneak(a.on !== false)),
      sprint: () => Promise.resolve(actions.sprint(a.on !== false)),
      use: () => Promise.resolve(actions.use(a.on !== false)),
      consume: () => actions.consume(ITEM(a)),
      equip_slot: () => actions.equipSlot(ITEM(a)),
      protect: () => Promise.resolve(actions.protect(a.cmd ?? a.action ?? 'list', a)),
      tool: () => Promise.resolve(actions.tool(a.x, a.y, a.z)),
      best_tool: () => Promise.resolve(actions.bestTool(a.kind)),
      equip_best: () => Promise.resolve(actions.equipBest(a.kind)),
      logs: () => Promise.resolve(actions.logs(a.lines)),
      near: () => Promise.resolve(actions.near(a.radius)),
      craftable: () => Promise.resolve(actions.checkCraftable(true)),
      smelt: () => actions.smelt(ITEM(a), a.count),
      smeltable: () => Promise.resolve(actions.smeltable()),
    }
    if (!named[name]) return `失败：没有动作 ${name}（用 help 看动作表）`
    inflight = name
    try { return await named[name]() }
    catch (e) { return '失败：' + (e?.message ?? e) }
    finally { inflight = null }
  }

  /**
   * 对外入口：先过消息调度，再执行。
   *
   * 规则（使用者 2026-12-01 定）：
   *   ① 类型 1 正在跑时来消息 → 不打断，压着
   *   ③ 下一次仍是类型 1 → 放行，消息附在输出后面一起给
   *   ④ 下一次是类型 2 → 拦截，不执行，只回消息
   *   ② 类型 2 跑到一半来消息 → 由 actions 里的取消令牌中止，输出「现状 + 消息」
   *
   * 另外统一支持 `say` 字段：`{..., say:"好，这就去"}` → 执行前先在游戏里说出来。
   * 这样「回应 + 干活」一次调用完成，不用先 say 再 act 两步走。
   */
  const call = async (name, args = {}) => {
    const a = args ?? {}

    // ── say 字段：执行前先在游戏里说话 ──
    // 放在调度之前：即使这个工具随后被拦截，"好我听着" 这句话也该说出去。
    let saidNote = ''
    const sayText = typeof a.say === 'string' ? a.say.trim() : ''
    if (sayText) {
      try {
        bot.chat(sayText.slice(0, 250))
        saidNote = `（已在游戏里说：${sayText.slice(0, 60)}）`
      } catch { /* 说失败不影响动作 */ }
      // say 已经从 args 里拿走，别再传给底层工具
      delete a.say
    }

    // ── 消息调度：拦截 / 放行 ──
    const decision = messenger.decide(name)
    if (decision.action === 'block') {
      const msgs = decision.messages
      log(`拦截 ${name}：有 ${msgs.length} 条待处理的游戏内消息`)
      return `${saidNote}⏸ ${name} 没有执行 —— 先听你说：\n\n${messenger.format(msgs)}`
        + `\n\n（处理完再重新调用 ${name}）`
    }
    const carryMsgs = decision.action === 'run-with-message' ? decision.messages : null

    // ── 真的执行 ──
    messenger.beginRun(name)
    let out = ''
    try {
      out = await callInner(name, a)
    } finally {
      messenger.endRun()
    }

    // 类型 1 放行时，把压着的消息附在结果后面（规则 ③）
    //
    // ⚠ 但**动作内部可能已经把消息取走并写进返回了**（比如 goto 被打断时，
    //   它自己会 takeMessages() 并把内容拼进 "goto 被打断…💬 ..."）。
    //   那这里再附一次就会重复两遍 —— 实测出现过「消息出现两次」。
    //   判据：动作返回里已经出现了这些消息的原文，就不再重复附。
    if (carryMsgs?.length) {
      const fresh = carryMsgs.filter((m) => !out.includes(String(m.text ?? '')))
      if (fresh.length) {
        /**
         * 🔴 2026-12-06 修（使用者指出）：系统消息前面不该加「💬 刚才你说：」。
         *
         *    旧实现在所有待投递消息外面套一个「💬 刚才你说：」——
         *    可队列里既有玩家发言、也有系统事件（谁上线/谁死了），
         *    于是变成：
         *      💬 刚才你说：
         *      ·【游戏内】master 被 Zombie 杀了     ← 这不是我说的
         *
         *    现在按类型分开：
         *      · 玩家发言 → 「💬 刚才你说：」
         *      · 系统事件 → 「·【游戏内】」直接列，不加「你说」
         */
        const chats = fresh.filter((m) => m.kind !== 'system')
        const systems = fresh.filter((m) => m.kind === 'system')
        const blocks = []
        if (chats.length) blocks.push('💬 刚才你说：\n' + messenger.format(chats))
        if (systems.length) blocks.push('·【游戏内】\n' + systems.map((m) => '  ' + m.text).join('\n'))
        out = out + '\n\n' + blocks.join('\n\n')
      }
    }
    // say 回执也附上，让调用方知道话已经说出去了
    if (saidNote) out = `${out}\n${saidNote}`
    return out
  }

  const status = () => ({
    ready,
    username: USERNAME,
    owner: OWNER,
    version: bot?.version ?? VERSION,
    position: bot?.entity ? {
      x: Math.floor(bot.entity.position.x),
      y: Math.floor(bot.entity.position.y),
      z: Math.floor(bot.entity.position.z),
    } : null,
    health: bot?.health ?? null,
    food: bot?.food ?? null,
    inventoryCount: bot?.inventory?.items?.().length ?? 0,
    pending: ack_count(),
    inflight,
    // 持续任务（跟随）：「正在跟随谁」—— 以前只有 inflight，跟随是隐形状态，
    // 表现为「看着没在动，但 stop 之前什么也做不了」
    persistent: actions?.persistentInfo?.() ?? null,
    uptimeMs: Date.now() - startedAt,
    playersOnline: Object.keys(bot?.players ?? {}).filter((n) => n !== USERNAME),
  })

  const notes = {
    read: () => { try { return readFileSync(NOTES_FILE, 'utf8') } catch { return '' } },
    write: (text) => {
      const t = String(text ?? '').slice(0, 4000)
      writeFileSync(NOTES_FILE, t, 'utf8')
      return t.length
    },
  }

  return {
    connect,
    get bot() { return bot },
    get ready() { return ready },
    get actions() { return actions },
    getState, fingerprint, run, call, status,
    takeEvents, ack, pushEvent,
    /**
     * 打断当前正在跑的动作（不关进程）。
     * 用途：调用方（插件/模型）那边把请求取消了，bot 这边不能继续干活 ——
     * 否则下一次调用会撞上「XXX 还在进行中」，卡住几十秒。
     */
    interrupt: (why = '外部取消') => {
      try { actions?.stop?.() } catch { /* 没初始化 */ }
      log(`interrupt: ${why}`)
      return true
    },
    onEvent: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    notes,
    help: () => makeHelp() + '\n\n' + senseHelp() + '\n\n' + rawHelp(),    log,
  }
}

export { STATE_DIR, INBOX_FILE, NOTES_FILE }
