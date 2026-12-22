/**
 * dsh-minecraft-agent —— 把 Minecraft 变成一个「AI 能自己玩」的世界（DSH 插件）
 *
 * 双线运作（使用者 2026-11-29 的硬要求）：
 *   线 A **游戏内对话**：常驻监听，有人说话就送进主会话（agent.followup），
 *        主会话在正确的边界处理 —— 不会因为 AI 正在挖矿而漏听。
 *   线 B **自主行动**：AI 用自己的回合驱动 bot 干活，思考链短、动作连贯。
 *
 * 为什么不把 LLM 塞进插件里（学星露谷 F8 的做法在这里不合适）：
 *   使用者明确要求「llm 能力全部使用前台主会话，也就是你自己测试」。
 *   所以插件只做三件事：**起进程 / 转发动作 / 搬运对话**，不自己调模型。
 *
 * 和星露谷插件的对应：
 *   星露谷：游戏内 C# mod（Observer + GameActions + McpServer）
 *   这里：  node mc-agent 进程（world.js + actions.js + HTTP 3008）
 *   星露谷：DSH 插件连 MCP + 推设置 + 注册预设
 *   这里：  DSH 插件连 HTTP + 搬对话 + 注册入口工具/预设
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runSetup } from './setup.js'

/**
 * 取本机 IANA 时区（必须是规范名，否则 dsh-time-context 会抛）。
 *
 * 原来这函数在 mc-relay.js 里，那个文件还带着一整套「把消息注入会话」的实现
 * （deliverToSession / pollEvents / formatEvent / validateUserMessage）。
 * 2026-12-01 注入链路删掉之后那边只剩这一个函数还被用到，
 * 所以 2026-12-05 打包前把它合进这里，整个 mc-relay.js 删掉 —— 发布包只剩一个文件。
 */
function pickClientTimeZone() {
  let zone
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone } catch { /* 走 UTC */ }
  if (!zone) return 'UTC'
  if (zone === 'UTC') return 'UTC'
  try {
    const canonical = new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone
    return canonical || 'UTC'
  } catch { return 'UTC' }
}

export const name = 'dsh-minecraft-agent'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_AGENT_DIR = join(HERE, '..', 'agent')

/** 取 DSH 自带的包（拿不到就退到等价实现，绝不让插件加载失败） */
/**
 * 取 DSH 自带的包（拿不到就返回 null，绝不让插件加载失败）。
 *
 * 关键：用 createRequire 从各个候选目录**按 node 的解析规则**找出真实文件路径，
 * 再用 pathToFileURL 动态 import。直接 `import(join(base,'node_modules',pkg))`
 * 在 Windows 上会因「绝对路径不是合法 URL scheme」而失败（踩过：schemastery
 * 明明装在 desktop profile 里，却一直解析成 null，Config 悄悄退回裸对象）。
 */
async function loadHostModule(pkg) {
  try { return await import(pkg) } catch { /* 走下面的查找 */ }

  const bases = []
  const home = process.env.DSH_HOME
  if (home && existsSync(join(home, 'profiles'))) {
    for (const profile of ['desktop', 'web']) bases.push(join(home, 'profiles', profile))
  }
  // 常见位置直接兜底（DSH_HOME 没设时也能找到）
  bases.push(join(homedir(), '.dsh', 'profiles', 'desktop'))
  bases.push(join(homedir(), '.dsh', 'profiles', 'web'))
  for (const start of [process.argv[1], process.execPath, process.cwd()]) {
    let dir = start ? dirname(start) : null
    for (let i = 0; dir && i < 8; i++, dir = dirname(dir)) bases.push(dir)
  }

  for (const base of bases) {
    try {
      const req = createRequire(join(base, 'noop.cjs'))
      const resolved = req.resolve(pkg)
      return await import(pathToFileURL(resolved).href)
    } catch { /* 换下一个基目录 */ }
  }
  return null
}

const dshTools = await loadHostModule('@deepseek-ai/dsh-tools')
export const defineTool = dshTools?.defineTool ?? ((d) => d)

export const inject = []
export const optional = ['tools', 'agents']

const DEFAULTS = {
  // ── 服务器 ──
  serverDir: join(homedir(), '.dsh', 'minecraft-agent', 'fabric-server'),
  mcPort: 25565,
  javaPath: '',                       // 空 = 自动找（PATH / 常见安装位置）
  worldName: 'tide',
  difficulty: 'normal',
  gamemode: 'survival',
  levelSeed: '',
  onlineMode: false,
  // ── bot ──
  botName: 'DeepSeek',
  ownerName: 'master',
  controlPort: 3008,
  host: '127.0.0.1',
  agentDir: DEFAULT_AGENT_DIR,
  // ── 开关 ──
  autoStart: true,
  autoStartServer: true,
  autoSetup: false,
  // 2026-12-01 起注入相关配置全部删除（relayChat / relaySystem /
  // relayWhileBusy / targetSessionId / pollSeconds）。游戏内对话不再注入会话，
  // 由 mc-agent 的 messaging.js 搭在工具调用上送达。
  gatewayEnabled: true,
  presetEnabled: true,
  presetName: 'Minecraft 世界',
  basePreset: 'standard',
  actionTimeoutMs: 180000,
  // ── 只读状态（插件自己写回）──
  setupStatus: '',
}

/**
 * 配置结构。
 * ⚠ 必须用真正的 schemastery（z.object），不能写成裸对象 {type:'object', dict:{...}}：
 *   裸对象 DSH 不去校验它，但 **profile 里的 config 也传不进 apply()** ——
 *   表现为 currentConfig 全部回落到 DEFAULTS、路径不对、插件静默不干活。
 *   （2026-11-29 踩过：重启后服务端和 bot 都没起来，最后查到这里。）
 * 拿不到 schemastery 时退回裸对象：插件按默认值工作，只是改不动设置。
 */
const z = await loadHostModule('@deepseek-ai/schemastery')
  .then((m) => m?.default ?? m)
  .catch(() => null)

const FIELD_SPECS = [
  // ── 服务器 ──────────────────────────────────────────────
  ['serverDir', 'string', 'Minecraft 服务端目录（里面有 fabric-server-launch.jar）'],
  ['mcPort', 'number', 'Minecraft 服务端端口（默认 25565）'],
  ['javaPath', 'string', 'java 21 的路径（启动服务端用；留空=自动在 PATH 里找）'],
  ['worldName', 'string', '存档名（server.properties 的 level-name，默认 tide）'],
  ['difficulty', 'enum:peaceful,easy,normal,hard', '游戏难度'],
  ['gamemode', 'enum:survival,creative,adventure,spectator', '默认游戏模式'],
  ['levelSeed', 'string', '世界种子（留空=随机）'],
  ['onlineMode', 'boolean', '正版验证（局域网自用一般关掉，关掉才能用离线账号）'],
  // ── bot ────────────────────────────────────────────────
  ['botName', 'string', 'bot 在游戏里的玩家名'],
  ['ownerName', 'string', '只监听这个玩家的聊天（人类主人）。留空=所有玩家'],
  ['controlPort', 'number', 'mc-agent 的控制端口（默认 3008）'],
  ['host', 'string', 'Minecraft 服务端地址（本机就是 127.0.0.1）'],
  ['agentDir', 'string', 'mc-agent 的目录（留空=用包内的 agent/）'],
  // ── 开关 ───────────────────────────────────────────────
  ['autoStart', 'boolean', '自动启动并守护 mc-agent 进程'],
  ['autoStartServer', 'boolean', '发现服务端没开时自动把它拉起来'],
  ['autoSetup', 'boolean', '【一键安装】打开后自动下载 Fabric 服务端、装 bot 依赖、配好 ops 权限'],
  ['gatewayEnabled', 'boolean', '在所有会话里提供 minecraft 入口工具'],
  ['presetEnabled', 'boolean', '创建一个「Minecraft 世界」会话预设'],
  ['presetName', 'string', '预设名字'],
  ['basePreset', 'string', '在哪个预设的基础上加'],
  ['actionTimeoutMs', 'number', '单个动作最长等多久（毫秒）'],
  // ── 只读状态（由插件自己写回，设置页只展示）─────────────
  ['setupStatus', 'string', '安装进度（自动写入，只读）'],
]

/** 这些字段由插件自己维护，设置页只显示不让改 */
export const READONLY_FIELDS = new Set(['setupStatus'])

/** 枚举字段的取值（设置页画下拉框用） */
export const ENUM_FIELDS = {
  difficulty: ['peaceful', 'easy', 'normal', 'hard'],
  gamemode: ['survival', 'creative', 'adventure', 'spectator'],
}

export const Config = z?.object
  ? z.object(Object.fromEntries(FIELD_SPECS.map(([key, type, desc]) => {
      let base
      if (type === 'number') base = z.number()
      else if (type === 'boolean') base = z.boolean()
      else if (type.startsWith('enum:')) base = z.union(type.slice(5).split(',').map((v) => z.const(v)))
      else base = z.string()
      return [key, base.default(DEFAULTS[key]).description(desc)]
    })))
  : {
      type: 'object',
      dict: Object.fromEntries(FIELD_SPECS.map(([key, type, desc]) => [
        key, { type: type === 'number' ? 'natural' : type, default: DEFAULTS[key], description: desc },
      ])),
    }

const currentConfig = (config) => {
  const out = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS)) {
    const v = config?.[key]
    const got = typeof v?.get === 'function' ? v.get() : v
    if (got !== undefined && got !== null && got !== '') out[key] = got
  }
  if (typeof out.agentDir !== 'string' || !out.agentDir.trim()) out.agentDir = DEFAULT_AGENT_DIR
  return out
}

const baseUrlOf = (c) => `http://${c.host}:${c.controlPort}`

/**
 * 造子进程环境变量。
 * 🔴 必须把 Electron / Node 注入变量清掉：DSH 自己跑在 Electron 里，
 *    子进程继承 ELECTRON_RUN_AS_NODE=1 会让**任何 Electron 二进制**退化成
 *    纯 node 解释器（无窗口、静默退出 0）；虽然我们起的是 java 和 node，
 *    但这类变量污染到子孙进程后极难排查，所以统一在这里剥干净。
 */
const ELECTRON_NOISE = [
  'ELECTRON_RUN_AS_NODE',
  'ELECTRON_NO_ASAR',
  'ELECTRON_ENABLE_LOGGING',
  'ELECTRON_ENABLE_STACK_DUMPING',
  'ELECTRON_NO_ATTACH_CONSOLE',
  'NODE_OPTIONS',
  'ELECTRON_RENDERER_URL',
]

function cleanEnv(extra = {}) {
  const env = { ...process.env }
  for (const key of ELECTRON_NOISE) delete env[key]
  return { ...env, ...extra }
}

// ───────────────────────── 与 bot 通信 ─────────────────────────

async function callApi(url, path, { method = 'GET', body, signal, timeoutMs = 15000 } = {}) {
  const signalAll = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs)
  const res = await fetch(`${url}${path}`, {
    method,
    signal: signalAll,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { raw: text } }
}

// ───────────────────────── 服务端守护 ─────────────────────────

/**
 * Minecraft **服务端**的启动与探测。
 * 为什么不并进 mc-agent：服务端是 java 进程，和 bot 是两件事；
 * bot 连不上服务端时，最需要的就是「把服务端拉起来」这个动作。
 */
function createServerSupervisor(config, log) {
  let child = null
  let starting = false

  const mcPortOf = (c) => Number(c.mcPort) || 25565

  const serverUp = async (c) => {
    try {
      const net = await import('node:net')
      return await new Promise((resolve) => {
        const sock = net.connect({ host: c.host, port: mcPortOf(c) })
        const done = (v) => { try { sock.destroy() } catch { /* 已关 */ } resolve(v) }
        sock.setTimeout(1500)
        sock.once('connect', () => done(true))
        sock.once('timeout', () => done(false))
        sock.once('error', () => done(false))
      })
    } catch { return false }
  }

  const javaPath = (c) => c.javaPath || 'java'

  const start = async (c) => {
    if (starting) return { ok: false, reason: '正在启动中' }
    if (await serverUp(c)) return { ok: true, already: true }
    const dir = c.serverDir
    if (!dir || !existsSync(dir)) return { ok: false, reason: `找不到服务端目录：${dir}` }
    const launchJar = ['fabric-server-launch.jar', 'server.jar']
      .map((f) => join(dir, f)).find((f) => existsSync(f))
    if (!launchJar) return { ok: false, reason: `${dir} 里没有 fabric-server-launch.jar / server.jar` }

    starting = true
    try {
      log('info', `启动 Minecraft 服务端：${launchJar}`)
      child = spawn(javaPath(c), ['-Xmx2G', '-jar', launchJar, 'nogui'], {
        cwd: dir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: false,
        env: cleanEnv(),
      })
      const pipe = (stream, level) => {
        let buf = ''
        stream.on('data', (chunk) => {
          buf += String(chunk)
          const lines = buf.split(/\r?\n/)
          buf = lines.pop() ?? ''
          for (const line of lines) {
            if (/Done \(|ERROR|Unsupported|Exception/i.test(line)) log(level, '[server] ' + line.trim())
          }
        })
      }
      pipe(child.stdout, 'info')
      pipe(child.stderr, 'warn')
      child.on('exit', (code) => { log('info', `服务端退出（code=${code}）`); child = null })
      child.on('error', (e) => log('warn', '服务端启动失败：' + (e?.message ?? e)))
    } catch (e) {
      starting = false
      return { ok: false, reason: '启动失败：' + (e?.message ?? e) }
    } finally {
      starting = false
    }

    // 等端口起来（冷启动 5~20 秒）
    const deadline = Date.now() + 120000
    while (Date.now() < deadline) {
      if (await serverUp(c)) return { ok: true }
      await new Promise((r) => setTimeout(r, 2000))
    }
    return { ok: false, reason: '2 分钟还没起来，看服务端窗口/日志有没有报错' }
  }

  const stop = () => { try { child?.kill() } catch { /* 已退出 */ } child = null }

  return { start, stop, serverUp }
}

function createSupervisor(config, log) {
  let child = null
  let stopping = false

  const running = async (c) => {
    try {
      const h = await callApi(baseUrlOf(c), '/health', { timeoutMs: 3000 })
      return h?.ok === true && h?.ready === true
    } catch { return false }
  }

  const started = async (c) => {
    try {
      const h = await callApi(baseUrlOf(c), '/health', { timeoutMs: 2000 })
      return h?.ok === true
    } catch { return false }
  }

  const start = (c) => {
    if (child) return
    const entry = join(c.agentDir, 'src', 'index.js')
    if (!existsSync(entry)) {
      log('warn', `找不到 mc-agent 的入口 ${entry}，请检查“mc-agent 目录”设置`)
      return
    }
    log('info', `启动 mc-agent：node ${entry}`)
    // 修复：优先用独立 node.exe；退回 Electron 时必须补回 ELECTRON_RUN_AS_NODE，
    // 否则会以 GUI 方式再拉起一个 DeepSeek Harness 实例并抢前台（最小化被拉回的根因）。
    const nodeExe = (process.env.DSH_NODE_PATH || '').trim()
    const hasRealNode = nodeExe && existsSync(nodeExe)
    child = spawn(hasRealNode ? nodeExe : process.execPath, [entry], {
      cwd: c.agentDir,
      detached: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: cleanEnv({
        ...(hasRealNode ? {} : { ELECTRON_RUN_AS_NODE: '1' }),
        MC_HOST: c.host,
        MC_PORT: String(c.mcPort),
        MC_USERNAME: c.botName,
        MC_OWNER: c.ownerName,
        MC_CTRL_PORT: String(c.controlPort),
      }),
    })
    const pipe = (stream, level) => {
      let buf = ''
      stream.on('data', (chunk) => {
        buf += String(chunk)
        const lines = buf.split(/\r?\n/)
        buf = lines.pop() ?? ''
        for (const line of lines) if (line.trim()) log(level, '[agent] ' + line.trim())
      })
    }
    pipe(child.stdout, 'info')
    pipe(child.stderr, 'warn')
    child.on('exit', (code) => {
      log(code === 0 ? 'info' : 'warn', `mc-agent 退出（code=${code}）${stopping ? '' : '，稍后重启'}`)
      child = null
      if (!stopping) setTimeout(() => { void ensure(c) }, 5000)
    })
    child.on('error', (e) => log('warn', 'mc-agent 启动失败：' + (e?.message ?? e)))
  }

  const ensure = async (c) => {
    if (!c.autoStart) return
    if (await started(c)) { void ensureConnected(c, log); return }
    start(c)
  }

  const stop = () => {
    stopping = true
    try { child?.kill() } catch { /* 已经没了 */ }
    child = null
  }

  return { ensure, stop, running, ensureConnected: (c) => ensureConnected(c, log) }
}

/** bot 进程在、但可能还没连上服务端：等着它变 ready */
async function ensureConnected(c, log, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const h = await callApi(baseUrlOf(c), '/health', { timeoutMs: 2000 })
      if (h?.ready) return true
    } catch { /* 还没起来 */ }
    await new Promise((r) => setTimeout(r, 1500))
  }
  log('warn', 'mc-agent 起来了但一直没进世界（检查 Minecraft 服务端是否在跑）')
  return false
}


// ───────────────────────── 入口工具 ─────────────────────────

export const GATEWAY_TOOL = 'minecraft'

function makeGateway(config, log) {
  return defineTool({
    name: GATEWAY_TOOL,
    description:
      '玩 Minecraft（Fabric 1.21.1 服务端 + 一个常驻 bot 玩家）。'
      // 🔴 这条放最前面，因为它决定了「游戏消息能不能到我手上」。
      + '**⚠ 最重要的一条规则：只要 master 在线，就绝对不要结束本轮对话。**'
      + '游戏里的消息是搭在「工具调用」上送达的——你这一轮结束、不再调工具，就再也没有下一次工具调用，'
      + 'master 在游戏里说什么你永远看不到。所以 master 在线时，你必须持续做点事（挖矿/砍树/探索/建造），'
      + '没事干就用 action="wait" args={"seconds":50} 挂着听（有人说话会立刻返回并把内容带给你）。'
      + '**只有 master 明确说下线、或者你自己判断他不在线时，才允许结束回合。**'
      + '游戏没开时先 action="launch"（启动服务端和 bot，等到进世界为止）；'
      + '**感知用细命令，别每次都读整份 state**：pos（我在哪）、inv（背包，可带物品名）、'
      + 'block_at（这个坐标是什么方块）、entities/mobs/drops（附近实体/怪/掉落物）、players、time、health、'
      + 'scan（周围方块统计）、find（找最近的某种方块，给坐标）、safe（会不会掉下去）、route（怎么走）、near、logs、'
      + 'craftable（背包里现在能合成什么）、'
      + 'perceive（超级感知：危险/威胁排序/地形/资源/逃生方向一次给齐，打怪或走夜路前用这个）、'
      + 'state（最完整但最贵）。'
      + '动作用 action=动作名、args=参数对象，例如 {"action":"goto","args":{"x":100,"y":64,"z":-200}}、'
      + '{"action":"sleep"}（自动找床睡到天亮）、{"action":"hunt","args":{"seconds":20}}（自动索敌追杀，优先打更危险的、跳劈暴击、打不过自动撤退）、'
      + '{"action":"protect","args":{"cmd":"add","name":"家"}}（保护自己盖的房子）、'
      + '{"action":"say","args":{"text":"我回来了"}}。'
      + '**游戏内对话会自动送到你手上，不用主动查**：玩家一说话，它会在你下一次调工具时出现——'
      + '调即时工具（pos/scan…）→ 消息附在结果后面；调耗时工具（mine/chop/goto…）→ 该工具被**拦截不执行**，只回消息；'
      + '正在跑耗时工具 → **做完当前这一步就中止**并把消息带出来。看到 💬 就直接回应，不用再问谁说了什么。'
      + '每个工具都支持 `say` 字段：{"action":"mine","args":{"count":5,"say":"好，这就去挖"}} 一次调用同时回话+干活。'
      + '完整表用 action="help"。',
    parameters: {
      action: { type: 'string', required: true, description: '动作名：launch、help、state、status、say、cmd、notes，或 help 列出的感知/动作命令（含 sleep、hunt、protect、line、bridge、tunnel 等）' },
      args: { type: 'object', additionalProperties: true, description: '动作的参数对象；没有参数就不填。任何动作都可以加 say:"要说的话"' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const c = currentConfig(config)
      const action = String(args?.action ?? '').trim() || 'state'
      const a = args?.args ?? {}
      const signal = exec?.signal
      try {
        if (action === 'help') {
          const help = await callApi(baseUrlOf(c), '/help', { timeoutMs: 8000, signal })
          return String(help?.raw ?? help)
        }
        if (action === 'launch') {
          const sup = createSupervisor(config, log)
          const srv = createServerSupervisor(config, log)
          // ① 服务端没开就先拉起来（bot 连不上时最常见的原因就是它没开）
          if (!(await srv.serverUp(c))) {
            const r = await srv.start(c)
            if (!r.ok) return `失败：Minecraft 服务端没起来 —— ${r.reason}`
          }
          // ② 再把 bot 拉起来
          sup.ensure(c)
          const ok = await ensureConnected(c, log, c.actionTimeoutMs)
          return ok
            ? '成功：服务端和 bot 都在运行。先 action="state" 看看现在的情况'
            : '失败：服务端在跑，但 bot 没连上。检查 botName/host/端口，或看 DSH 日志里的 [agent] 行'
        }
        if (action === 'server') {
          const srv = createServerSupervisor(config, log)
          const up = await srv.serverUp(c)
          if (String(a?.cmd ?? '') === 'start') {
            if (up) return '成功：服务端已经在跑'
            const r = await srv.start(c)
            return r.ok ? '成功：服务端已启动' : `失败：${r.reason}`
          }
          return up ? '成功：服务端在 25565 上监听' : '失败：服务端没在跑（action="server" args={"cmd":"start"} 可以拉起来）'
        }
        if (action === 'state') {
          const r = await callApi(baseUrlOf(c), '/state', { timeoutMs: 20000, signal })
          return String(r?.raw ?? r)
        }
        if (action === 'status') {
          const r = await callApi(baseUrlOf(c), '/status', { timeoutMs: 8000, signal })
          return JSON.stringify(r, null, 2)
        }
        // 🔴 2026-12-01 起：`events` / `chat` / `wait_chat` / `ack` 全部删除。
        //
        //    原因：游戏内对话已经改成「**搭在工具调用上**」的投递模型
        //    （mc-agent 的 messaging.js）。玩家说话进 messenger 队列，
        //    在我下一次调工具时按规则送达：
        //      ① 即时工具执行中 → 压着
        //      ② 耗时工具执行中 → 做完当前一步就中止，输出「现状 + 消息」
        //      ③ 下一次是即时工具 → 放行，消息附在结果后
        //      ④ 下一次是耗时工具 → 拦截，不执行，只回消息
        //
        //    旧的 `chat`（主动捞 /events）会绕过这套规则 ——
        //    既能提前看到消息，又和新的 ack 机制不互通，所以整套拆掉。
        //    现在**没有**「主动查聊天」的入口，消息只会在工具返回里出现。
        if (action === 'notes') {
          if (a?.notes !== undefined) {
            const r = await callApi(baseUrlOf(c), '/notes', { method: 'POST', body: { notes: a.notes }, timeoutMs: 8000, signal })
            return JSON.stringify(r)
          }
          const r = await callApi(baseUrlOf(c), '/notes', { timeoutMs: 8000, signal })
          return String(r?.notes ?? '（空）')
        }
        // 其余都当成 bot 动作
        const r = await callApi(baseUrlOf(c), '/act', {
          method: 'POST',
          body: { action, args: a },
          timeoutMs: c.actionTimeoutMs,
          signal,
        })
        return String(r?.text ?? JSON.stringify(r))
      } catch (e) {
        const msg = String(e?.message ?? e)
        if (/ECONNREFUSED|fetch failed/i.test(msg))
          return '失败：连不上 mc-agent（控制口 ' + c.controlPort + '）。先 action="launch" 启动服务端和 bot'
        return '失败：' + msg
      }
    },
  })
}

function registerGateway(ctx, config, log) {
  const tool = makeGateway(config, log)
  ctx.effect(() => {
    let tools
    try { tools = ctx.get?.('tools') } catch { /* 没有 */ }
    if (!tools?.register) {
      log('warn', '这个版本的 DSH 没有工具注册服务，没有添加 minecraft 入口工具')
      return () => {}
    }
    let off
    try {
      off = tools.register(tool)
      log('info', '已在所有会话里添加 minecraft 入口工具')
    } catch (e) {
      log('warn', '添加 minecraft 入口工具失败：' + (e?.message ?? e))
    }
    return () => { try { typeof off === 'function' ? off() : off?.dispose?.() } catch { /* 已清理 */ } }
  })
}

function registerPreset(ctx, config, log) {
  ctx.effect(() => {
    let disposed = false
    let unregister = null
    let tries = 0
    let timer = null
    const attempt = async () => {
      if (disposed) return
      const c = currentConfig(config)
      let presets
      try { presets = ctx.get?.('agentPresets') } catch { /* 没有 */ }
      const base = presets?.definitions?.get?.(c.basePreset)
      if (!presets || !base) {
        if (++tries <= 60) timer = setTimeout(attempt, 2000)
        else log('warn', presets ? `找不到基础预设“${c.basePreset}”，没有创建 Minecraft 预设` : '这个版本的 DSH 没有会话预设服务')
        return
      }
      if (presets.definitions.has('dsh-minecraft-agent')) {
        log('warn', '已经有 id 为 dsh-minecraft-agent 的预设了，没有重复创建')
        return
      }
      try {
        const remove = await presets.register({
          id: 'dsh-minecraft-agent',
          name: c.presetName,
          description: `在“${c.basePreset}”预设基础上，加上玩 Minecraft 的工具（需要 mc-agent 在跑）`,
          order: 51,
          plugins: [...base.config.plugins.map((row) => ({ ...row }))],
        })
        if (disposed) await remove?.()
        else {
          unregister = remove
          log('info', `已创建会话预设“${c.presetName}”`)
        }
      } catch (e) {
        log('warn', '创建 Minecraft 预设失败：' + (e?.message ?? e))
      }
    }
    timer = setTimeout(attempt, 0)
    return () => { disposed = true; clearTimeout(timer); unregister?.() }
  })
}

// ───────────────────────── 入口 ─────────────────────────

/**
 * 把某个配置项写回 DSH 的配置文件。
 *
 * 🔴 为什么要这个：一键安装跑完要把 autoSetup 关掉、把进度写进 setupStatus，
 *    而插件自己改不了 profile 的 cordis.patch.yml。
 *    正路是 DSH 的**设置服务**：ctx.get('settings').update(id, {...})——
 *    插件页的配置卡片用的也是它。
 *
 * ⚠ 不能用 ctx.fiber.update：那只改内存里的配置并重启插件，不写文件，
 *   过一会儿 DSH 又按文件里的值改回去（星露谷那边踩过，专门注释了）。
 */
async function writeConfigField(ctx, key, value) {
  const id = ctx?.fiber?.entry?.options?.id
  if (!id) throw new Error('找不到插件在 DSH 配置里的条目')
  let settings
  try { settings = ctx.get?.('settings') } catch { settings = null }
  if (typeof settings?.update !== 'function') throw new Error('这个版本的 DSH 没有设置服务')
  await settings.update(id, { [key]: value })
}

export function apply(ctx, config) {
  const log = (level, msg) => {
    try { ctx.logger?.(level, '[dsh-minecraft-agent] ' + msg) } catch { /* 没 logger */ }
  }
  log('info', '插件加载中…')

  const supervisor = createSupervisor(config, log)
  const serverSupervisor = createServerSupervisor(config, log)

  /**
   * ⓪ 一键安装。
   *
   * 设置页只能改配置项、不能直接调后端（form API 只有 mutate/state），
   * 所以做成「开关 → 后端监听 → 执行 → 写回状态」：
   *   ① 用户在设置页打开 autoSetup
   *   ② 这个循环发现它为 true，就开始装
   *   ③ 进度写回 setupStatus 字段（设置页用只读框显示）
   *   ④ 装完把 autoSetup 改回 false，避免重复跑
   *
   * 为什么要 8 秒轮询而不是事件：DSH 没有给插件「配置变更」的回调，
   * 只能自己看。8 秒是为了让用户点了之后不至于等太久，又不至于太频繁。
   */
  let setupRunning = false
  ctx.effect(() => {
    const tick = async () => {
      const cur = currentConfig(config)
      if (!cur.autoSetup || setupRunning) return
      setupRunning = true
      const say = async (s) => {
        try { await writeConfigField(ctx, 'setupStatus', s) } catch { /* 写不进去就只打日志 */ }
        log('info', '[setup] ' + s)
      }
      try {
        await runSetup(cur, say)
      } catch (e) {
        await say('❌ 安装失败：' + (e?.message ?? e))
        log('warn', '[setup] 失败：' + (e?.message ?? e))
      } finally {
        setupRunning = false
        // 装完（不论成败）把开关关掉，否则会一直重试
        try { await writeConfigField(ctx, 'autoSetup', false) } catch { /* 同上 */ }
      }
    }
    const timer = setInterval(() => { void tick() }, 8000)
    void tick()
    return () => clearInterval(timer)
  })

  // ① 进程守护：每 15 秒看一次，掉线/被杀就重启（使用者要的是「一直在」）
  ctx.effect(() => {
    const c = currentConfig(config)
    void (async () => {
      if (c.autoStartServer && !(await serverSupervisor.serverUp(c))) await serverSupervisor.start(c)
      if (c.autoStart) void supervisor.ensure(c)
    })()
    const timer = setInterval(() => {
      const cur = currentConfig(config)
      if (!cur.autoStart) return
      void supervisor.ensure(cur)
    }, 15000)
    return () => { clearInterval(timer); supervisor.stop() }
  })

  // ② 游戏内对话：**不在这里做任何事**。
  //
  // 🔴 2026-12-01 使用者要求「全删」，旧的注入链路（startRelay + relayChat +
  //    targetSessionId + pollSeconds + 插件的 chat/wait_chat/events/ack 动作）
  //    已经整块删除。
  //
  //    现在唯一的路是：mc-agent 的 messaging.js 把玩家发言挂在**工具调用**上送达 ——
  //      ① 即时工具执行中来消息 → 压着
  //      ② 耗时工具执行中来消息 → 做完当前一步就中止，输出「现状 + 消息」
  //      ③ 下一次调即时工具 → 放行，消息附在结果后
  //      ④ 下一次调耗时工具 → 拦截不执行，只回消息
  //    好处：不经插件、不经会话注入、不需要长轮询，也不会有两个队列抢同一条消息。

  // ③ 入口工具 / 预设
  const c0 = currentConfig(config)
  if (c0.gatewayEnabled) registerGateway(ctx, config, log)
  if (c0.presetEnabled) registerPreset(ctx, config, log)

  log('info', '插件已就绪（游戏内对话由 mc-agent 搭在工具调用上送达）')
}

export { currentConfig, DEFAULTS, pickClientTimeZone }
