/**
 * messaging.js —— 「玩家说话」与「工具执行」的调度规则
 *
 * 设计来自使用者 2026-12-01 的明确要求，核心是**两种工具走两套逻辑**：
 *
 *   ┌ 类型 1：即时返回（pos / scan / inv / events …）毫秒级，只读
 *   └ 类型 2：需要时间（mine / chop / goto / sleep / follow …）几秒~几分钟
 *
 * 消息到达时的四条规则：
 *
 *   ① 正在跑类型 1 → **跳过**（不打断），消息继续压在待投递队列
 *   ② 正在跑类型 2 → **做完当前这一步**再中止，输出「进行到哪 + 消息」
 *   ③ 类型 1 跑完后，下一次调用仍是类型 1 → 放行，消息随这次输出一起给
 *   ④ 类型 1 跑完后，下一次调用是类型 2 → **拦截，不执行**，只输出消息
 *
 * 关键理解（使用者特意强调过）：
 *   类型 1 执行时**不把消息交给模型** —— 模型跑完 scan 根本不知道有人说话，
 *   照常按自己的判断决策；等到它下一次调工具，才在「调用到达 bot」的那一刻
 *   发现有待投递消息，按 ③/④ 处理。
 *   所以 ③④ 只发生在 ① 之后（② 会直接中止，轮不到 ③④）。
 */

/**
 * 类型 1：即时返回、只读、毫秒级。**明确列名单**而不是靠猜。
 * 名单之外的一律当类型 2（保守：宁可拦截一个快的，也不让长的失控）。
 */
export const INSTANT_TOOLS = new Set([
  // 感知
  'pos', 'block_at', 'inv', 'held', 'entities', 'mobs', 'drops', 'players',
  'time', 'health', 'scan', 'find', 'safe', 'route', 'near', 'logs',
  'perceive', 'craftable', 'smeltable', 'events',
  // 诊断
  'gate', 'tool', 'best_tool', 'follow_status', 'plan',
  // 极短的控制/交流（本质上不耗时）
  'chat', 'wait_chat', 'ack', 'help', 'status',
])

/** 类型 2：需要时间。用于文档与自检，实际判定用「不在 INSTANT_TOOLS 里」 */
export const SLOW_TOOLS = new Set([
  'goto', 'go', 'tp', 'wander', 'look', 'look_at', 'stop', 'wait',
  'dig', 'fell', 'pickup', 'chop', 'mine', 'tunnel',
  'place', 'pillar', 'line', 'bridge', 'craft', 'smelt', 'open_door',
  'sneak', 'sprint', 'use', 'equip', 'equip_best', 'equip_slot',
  'drop', 'eat', 'consume', 'attack', 'hunt', 'follow', 'follow_entity',
  'sleep', 'protect', 'screenshot', 'shot', 'see', 'viewer', 'raw',
])

/**
 * 类型 2 里，哪些是「**立刻打断**」的（不遵循「做完当前一步」）。
 *
 * 依据（使用者 2026-12-01 定）：
 *   goto / sleep / follow / wait 这类没有「当前这一步」的概念 ——
 *   寻路的“一步”是 1/20 秒，等它做完等于没打断。
 *   所以消息一到就**直接掐断**（setGoal(null) + 清控制状态）。
 *
 * 而 mine / chop / fell 这些有明确的「一个方块 / 一段木头」作为最小单位，
 * 打断时应该等那一个单位做完，避免留下 Digging aborted 的半截状态。
 */
export const INSTANT_INTERRUPT_TOOLS = new Set([
  'goto', 'go', 'follow', 'follow_entity', 'wait', 'sleep', 'wander', 'tp',
])

/** 这个工具被打断时，是「立刻掐断」还是「做完当前一步」 */
export const isInstantInterrupt = (name) => INSTANT_INTERRUPT_TOOLS.has(String(name ?? ''))

/** 是即时工具吗（名称不在名单里 → 当类型 2） */
export const isInstant = (name) => INSTANT_TOOLS.has(String(name ?? ''))

/**
 * 把 Minecraft 的英文系统消息翻成中文，**保留关键信息**。
 *
 * 🔴 2026-12-06 修（使用者指出两次）：
 *   ① 「为什么 xxx 死了不把系统原本的死亡原因转述，而是只说 xxx 死了」
 *      —— 旧实现把整行丢了，只拼「谁 + 固定标签」：
 *         master was slain by Zombie  →  "master 死了"
 *      死亡原因（被僵尸杀 / 淹死 / 摔死 / 烧死…）全丢，
 *      而那正是判断「要不要回去捡东西、那边危不危险」的关键。
 *   ② 「为什么系统消息前面要加 💬 刚才你说：」
 *      —— 那个抬头在 bot.js 里，已按类型分开（见那边的注释）。
 *
 * 现在：只把动词短语换成中文，**原因部分原样保留**。
 *   master was slain by Zombie    →  master 被 Zombie 杀了
 *   master drowned                →  master 淹死了
 *   master fell from a high place →  master 从高处摔死了
 *
 * 导出给 bot.js 共用（/state 的「游戏内动态」要同样的翻译，
 * 两处各写一份必然漂移 —— 踩过）。
 */
export function translateSystemMessage(ev) {
  const raw = String(ev?.text ?? '')
  const rules = [
    [/^(\w+) was slain by (.+)$/i, (m) => `${m[1]} 被 ${m[2]} 杀了`],
    [/^(\w+) was shot by (.+)$/i, (m) => `${m[1]} 被 ${m[2]} 射死了`],
    [/^(\w+) was killed by (.+)$/i, (m) => `${m[1]} 被 ${m[2]} 杀了`],
    [/^(\w+) was blown up by (.+)$/i, (m) => `${m[1]} 被 ${m[2]} 炸死了`],
    [/^(\w+) blew up$/i, (m) => `${m[1]} 被炸死了`],
    [/^(\w+) drowned$/i, (m) => `${m[1]} 淹死了`],
    [/^(\w+) suffocated in a wall$/i, (m) => `${m[1]} 在方块里窒息死了`],
    [/^(\w+) suffocated$/i, (m) => `${m[1]} 窒息死了`],
    [/^(\w+) fell from a high place$/i, (m) => `${m[1]} 从高处摔死了`],
    [/^(\w+) fell too far and (?:died|perished)$/i, (m) => `${m[1]} 摔死了`],
    [/^(\w+) hit the ground too hard$/i, (m) => `${m[1]} 摔死了`],
    [/^(\w+) burned to death$/i, (m) => `${m[1]} 被烧死了`],
    [/^(\w+) went up in flames$/i, (m) => `${m[1]} 被烧死了`],
    [/^(\w+) starved to death$/i, (m) => `${m[1]} 饿死了`],
    [/^(\w+) froze to death$/i, (m) => `${m[1]} 冻死了`],
    [/^(\w+) was struck by lightning$/i, (m) => `${m[1]} 被闪电劈死了`],
    [/^(\w+) was pricked to death$/i, (m) => `${m[1]} 被仙人掌扎死了`],
    [/^(\w+) was impaled (?:by|on) (.+)$/i, (m) => `${m[1]} 被 ${m[2]} 刺死了`],
    [/^(\w+) walked into a cactus/i, (m) => `${m[1]} 撞仙人掌死了`],
    [/^(\w+) walked into (?:fire|lava)/i, (m) => `${m[1]} 走进火里烧死了`],
    [/^(\w+) tried to swim in lava(?: while fighting (.+))?$/i, (m) => `${m[1]} 在岩浆里烧死了${m[2] ? `（当时在和 ${m[2]} 打）` : ''}`],
    [/^(\w+) discovered (?:the floor|floor) was lava$/i, (m) => `${m[1]} 掉进岩浆烧死了`],
    [/^(\w+) fell into lava$/i, (m) => `${m[1]} 掉进岩浆烧死了`],
    [/^(\w+) was killed trying to hurt (.+)$/i, (m) => `${m[1]} 打 ${m[2]} 时反被弄死了`],
    [/^(\w+) was doomed to fall(?: by (.+))?$/i, (m) => `${m[1]} 被推下去了${m[2] ? `（推人的是 ${m[2]}）` : ''}`],
    [/^(\w+) was fireballed by (.+)$/i, (m) => `${m[1]} 被 ${m[2]} 的火球打死了`],
    [/^(\w+) was pummeled by (.+)$/i, (m) => `${m[1]} 被 ${m[2]} 打死了`],
    [/^(\w+) experienced kinetic energy$/i, (m) => `${m[1]} 摔死了`],
    [/^(\w+) joined the game$/i, (m) => `${m[1]} 上线了`],
    [/^(\w+) left the game$/i, (m) => `${m[1]} 下线了`],
    [/^(\w+) has made the advancement \[(.+)\]$/i, (m) => `${m[1]} 达成成就 ${m[2]}`],
    [/^(\w+) has completed the challenge \[(.+)\]$/i, (m) => `${m[1]} 完成挑战 ${m[2]}`],
    [/^(\w+) has reached the goal \[(.+)\]$/i, (m) => `${m[1]} 达成目标 ${m[2]}`],
  ]
  for (const [re, fn] of rules) {
    const m = raw.match(re)
    if (m) return fn(m)
  }
  // 没匹配上的：保留原文，别丢信息
  if (raw) return raw
  // 连原文都没有（bot 自己造的事件，比如我死了）：退回固定标签
  const who = ev?.who && ev.who !== 'server' ? ev.who : ''
  const label = {
    join: '上线了', leave: '下线了', death: '死了',
    advancement: '达成成就', bot_death: '我死了',
  }[ev?.event] ?? (ev?.event || '事件')
  return who ? `${who} ${label}` : label
}

/**
 * 消息调度器。
 *
 * 只做三件事：
 *   · 收消息进 pending
 *   · 在工具调用到达时判定「放行 / 拦截」
 *   · 在类型 2 中途被打断时，把现状和消息拼成一段话
 */
export function createMessenger({ logger = () => {} } = {}) {
  /** 待投递：还没交给模型的玩家发言 */
  const pending = []
  /** 当前正在跑的工具名（null = 空闲） */
  let running = null
  /** 当前工具的类型 */
  let runningKind = null

  const log = (m) => logger(String(m))

  /**
   * 收一条消息进待投递队列。
   *
   * @param {object} ev 事件对象
   *   ev.kind === 'chat'   玩家发言
   *   ev.kind === 'system' 游戏内系统事件（谁上线/下线/死亡/成就…）
   *
   * 🔴 2026-12-02 扩充。原来只收 chat，系统事件全进 events 队列，
   *    结果是「谁上线了、谁死了」我只有主动 state 才知道 —— 而我挖矿时不会去 state。
   *    使用者要求把这些也算「消息」，跟着工具调用一起送到手上。
   *
   * 但不是所有系统事件都值得打断。只送**跟人有关、需要我知道**的那几类：
   *   join / leave / death / advancement —— 人事变动
   *   bot_death —— 我死了，必须立刻知道
   * 其余（low_health / mob_near / mob_danger / spawn）噪声大，仍留在 events 当背景。
   */
  const NOTIFY_EVENTS = new Set(['join', 'leave', 'death', 'advancement', 'bot_death'])

  /**
   * 把 Minecraft 的英文系统消息翻成中文，但**保留关键信息**。
   *
   * 🔴 2026-12-06 修（使用者指出）：
   *    「为什么 xxx 死了不把系统原本的死亡原因转述，而是只说 xxx 死了」
   *
   *    旧实现把整行丢掉了，只拼「谁 + 一个固定标签」：
   *      master was slain by Zombie  →  "master 死了"
   *    死亡原因（被僵尸杀 / 淹死 / 摔死 / 烧死…）**全丢了** ——
   *    而那恰恰是判断「要不要回去捡东西、那边危不危险」的关键。
   *
   *    现在：只把动词短语换成中文，**原因部分原样保留**。
   *      master was slain by Zombie    →  master 被 Zombie 杀了
   *      master drowned                →  master 淹死了
   *      master fell from a high place →  master 从高处摔死了
   *
   * 导出给 bot.js 用（/state 的「游戏内动态」也要同样的翻译，
   * 两处各写一份必然会漂移 —— 踩过）。
   */
  const translateSystem = (ev) => translateSystemMessage(ev)

  const push = (ev) => {
    if (!ev) return
    if (ev.kind === 'chat') {
      pending.push({ id: ev.id, who: ev.who, text: ev.text, at: Date.now(), kind: 'chat' })
      return
    }
    if (ev.kind === 'system' && NOTIFY_EVENTS.has(ev.event)) {
      // 保留原始行里的关键信息（死亡原因、成就名），见 translateSystem 的注释
      const text = translateSystem(ev)
      pending.push({ id: ev.id, who: '系统', text, at: Date.now(), kind: 'system', event: ev.event })
    }
  }

  /** 取出全部待投递（调用方负责决定是否 ack） */
  const take = () => pending.splice(0, pending.length)

  /** 只看不取 */
  const peek = () => pending.slice()

  const has = () => pending.length > 0

  /**
   * 有没有**玩家说话**（不含系统事件）。
   * 长动作（mine/chop/goto…）靠这个判断要不要中止 ——
   * 系统事件（谁上线了）不该把正在挖的矿打断。
   */
  const hasChat = () => pending.some((m) => m.kind !== 'system')
  const count = () => pending.length

  /**
   * 把消息列表格式化成给人看的一段。
   * 玩家说话用 💬，系统事件用 ·，一眼能分开 —— 前者要回，后者通常只需知道。
   */
  const format = (list) => list.map((m) =>
    (m.kind === 'system' ? '·【游戏内】' : '💬 ') + (m.kind === 'system' ? m.text : `${m.who}：${m.text}`),
  ).join('\n')

  /** 开始跑一个工具（记录类型） */
  const beginRun = (name) => {
    running = name
    runningKind = isInstant(name) ? 'instant' : 'slow'
  }

  /** 跑完了 */
  const endRun = () => {
    running = null
    runningKind = null
  }

  /**
   * 工具调用到达 bot 时的决策。
   *
   * @param {string} name 要调的工具
   * @returns {{action:'run'|'block'|'run-with-message', text?:string, messages?:Array}}
   *   run                  → 正常执行，无话可说
   *   run-with-message     → 执行，并把消息附在结果后面（规则③）
   *   block                → 不执行，只回消息（规则④）
   */
  /**
   * 工具调用到达时的决策。
   *
   * 🔴 2026-12-02 区分优先级（重要）：
   *    · **玩家说话（chat）** → 优先级高，走 ③④：拦截或附着
   *    · **系统事件（join/leave/death…）** → 优先级低，**不拦截任何动作**，
   *      只在动作正常返回时顺路捎上。
   *
   *    为什么：如果「谁上线了」也能把 mine 拦下来，那我在挖矿时会被各种
   *    人事变动反复打断，反而什么都干不成。系统事件只是「我知道一下」，
   *    不构成「必须马上停手」。
   *
   * @param {string} name 要调的工具
   * @returns {{action:'run'|'block'|'run-with-message', text?:string, messages?:Array}}
   */
  const decide = (name) => {
    const all = peek()
    if (!all.length) return { action: 'run' }

    const hasChat = all.some((m) => m.kind !== 'system')

    // 只有系统事件：永远放行，但要搭车带走（用户能知道发生了什么）
    if (!hasChat) {
      return { action: 'run-with-message', messages: take() }
    }

    // 有玩家说话：按 ③④ 处理
    const instant = isInstant(name)
    if (instant) return { action: 'run-with-message', messages: take() }
    return { action: 'block', messages: take() }
  }

  /**
   * 类型 2 执行途中被打断时，拼「现状 + 消息」。
   * @param {string} tool 被打断的工具
   * @param {string} progress 调用方给的进度描述（如「挖了 5/8 个石头」）
   * @param {Array} msgs 待投递消息
   */
  const interruptText = (tool, progress, msgs) => {
    const head = `⏸ ${tool} 被打断（有 ${msgs.length} 条新消息）`
    const body = progress ? `\n进行到：${progress}` : ''
    const tail = `\n\n${format(msgs)}`
    return `成功：${head}${body}${tail}`
  }

  return {
    push,
    take,
    peek,
    has,
    hasChat,
    count,
    format,
    beginRun,
    endRun,
    decide,
    interruptText,
    get running() { return running },
    get runningKind() { return runningKind },
  }
}
