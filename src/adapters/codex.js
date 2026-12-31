import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { COMPACT_AT, failure, findBinary, parseJson, runProcess, sourceOf } from '../proc.js'

const model = 'gpt-6.3-astra'
const reasoning = {
  models: { [model]: '6.3 Astra' }, defaultModel: model, defaultEffort: 'medium',
  efforts: { medium: 'Medium', high: 'High', xhigh: 'XHigh', max: 'Max', ultra: 'Ultra' },
}

const bin = () => findBinary('codex', {
  env: 'ROUNDTABLE_CODEX_BIN',
  preferred: ['/Applications', join(homedir(), 'Applications')].map(dir =>
    join(dir, 'ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex')),
  fallbacks: ['/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'],
})
// 仅对 Codex 子进程移除可能覆盖订阅登录的环境变量。
const accountEnv = { CODEX_API_KEY: undefined, OPENAI_API_KEY: undefined, OPENAI_BASE_URL: undefined }
async function account(path, signal) {
  let output = ''
  const status = await runProcess({ bin: path, args: ['login', 'status'], env: accountEnv, signal,
    timeoutMs: 15_000, onLine: line => { output += line + '\n' } })
  if (status.aborted) throw failure(status)
  const loggedIn = status.code === 0 && /^Logged in using ChatGPT\s*$/im.test(output + status.stderr)
  return { loggedIn, hint: loggedIn ? undefined : '未确认 ChatGPT 登录，请运行 codex login 并选择 ChatGPT，登录后刷新' }
}
const home = () => process.env.CODEX_HOME || join(homedir(), '.codex')
const imageDir = id => join(home(), 'generated_images', id)

// 命令行输出里没有窗口大小，也不说有没有压缩，只能看它自己的会话记录。
// 会话编号的开头就是创建时间，据此找到那天的文件夹
export async function sessionInfo(id) {
  try {
    const day = new Date(parseInt(id.replaceAll('-', '').slice(0, 12), 16)), two = n => String(n).padStart(2, '0')
    const dir = join(home(), 'sessions', String(day.getFullYear()), two(day.getMonth() + 1), two(day.getDate()))
    const name = (await readdir(dir)).find(f => f.endsWith(`${id}.jsonl`))
    const info = { compacted: 0 }
    for (const line of (await readFile(join(dir, name), 'utf8')).split('\n')) {
      if (line.includes('"type":"compacted"')) info.compacted += parseJson(line)?.type === 'compacted' ? 1 : 0
      if (!line.includes('"token_count"')) continue
      const t = parseJson(line)?.payload
      if (t?.type === 'token_count' && t.info?.model_context_window) Object.assign(info, { used: t.info.last_token_usage.total_tokens, window: t.info.model_context_window })
    }
    return info
  } catch { return null }
}

// Codex 自带的这几个能控制整台电脑或执行任意代码，不提供给任务用
const INTERNAL_MCP = new Set(['codex_app', 'computer-use', 'cua_repl', 'node_repl'])
let mcpCache, mcpNames, lastWindow
const mcpList = async (path, args = []) => {
  let out = ''
  await runProcess({ bin: path, args: [...args, 'mcp', 'list', '--json'], timeoutMs: 15_000, onLine: l => { out += l } })
  const list = parseJson(out)
  return Array.isArray(list) ? list.filter(s => /^[\w-]+$/.test(s.name)) : []
}
async function listMcp(path) {
  // 不算插件带来的，剩下的都写在用户的 config.toml 里，运行时可以逐个关掉
  const [list, own] = await Promise.all([mcpList(path), mcpList(path, ['--disable', 'plugins'])])
  mcpNames = own.filter(s => s.enabled).map(s => s.name)
  return list
    .filter(s => s.enabled && !INTERNAL_MCP.has(s.name)).map(s => ({ id: s.name, name: s.name, note: sourceOf(s.transport?.url ?? s.transport?.command ?? '') }))
}

// ChatGPT 账号里连的应用（云端硬盘、Gmail 等）。只有 app-server 能列出来。
// 它会马上通知一份上次的列表；fresh 时等它重新查完整目录，要二十多秒
const APP = 'app_'
async function listApps(path, fresh) {
  const done = new AbortController(), line = o => `${JSON.stringify(o)}\n`
  let stdin, apps = []
  const take = list => { if (Array.isArray(list)) { apps = list; done.abort() } }
  await runProcess({
    bin: path, args: ['app-server'], env: accountEnv, timeoutMs: fresh ? 50_000 : 8_000, signal: done.signal,
    input: line({ id: 1, method: 'initialize', params: { clientInfo: { name: 'roundtable', title: 'Roundtable', version: '0.1.0' }, capabilities: { experimentalApi: true } } }),
    onStart: s => { stdin = s },
    onLine: l => {
      const m = parseJson(l)
      // 已经连上的排在最前面，看第一页就够
      if (m?.id === 1) stdin.write(line({ method: 'initialized' }) + line({ id: 2, method: 'app/list', params: { limit: 100, forceRefetch: Boolean(fresh) } }))
      if (m?.id === 2) take(m.result?.data ?? [])
      if (!fresh && m?.method === 'app/list/updated') take(m.params?.data)
    },
  })
  // connector_openai_ 开头的是 ChatGPT 自己的内部功能
  return apps.filter(a => a.isAccessible && /^[\w-]+$/.test(a.id) && !a.id.startsWith('connector_openai_'))
    .map(a => ({ id: APP + a.id, name: a.name, account: true, note: '你的 ChatGPT 账号，只能查看' }))
}
const listTools = async (path, fresh) => (await Promise.all([listMcp(path), listApps(path, fresh).catch(() => [])])).flat()

async function listImages(id) {
  if (!id) return []
  try {
    return (await readdir(imageDir(id))).filter(f => /\.(png|webp|jpe?g|gif)$/i.test(f)).map(f => join(imageDir(id), f))
  } catch { return [] }
}

// 只对这一次运行放行，不改用户的 config.toml。没放行的 MCP 调用会被拒绝
// 账号里的应用默认全开，所以先全关，再开选中的。writes：改动要先问，而后台里问不了，等于只能查看
export function configArgs(req, window) {
  const c = ['model_provider="openai"', `sandbox_mode="${req.access === 'write' ? 'workspace-write' : 'read-only'}"`, `approval_policy="${req.access === 'write' && req.onFolder && !req.exec ? 'on-request' : 'never'}"`, 'apps._default.enabled=false']
  for (const s of req.mcpServers ?? []) {
    if (s.startsWith(APP)) c.push(`apps.${s.slice(APP.length)}.enabled=true`, `apps.${s.slice(APP.length)}.default_tools_approval_mode="writes"`)
    else c.push(`mcp_servers.${s}.default_tools_approval_mode="approve"`)
  }
  if (window) c.push(`model_auto_compact_token_limit=${Math.round(window * COMPACT_AT)}`)
  if (req.params?.model && req.params.model !== model) throw new Error('Roundtable 的 GPT 固定使用 GPT-6.3-Astra')
  const effort = req.effort ?? reasoning.defaultEffort
  if (typeof effort !== 'string' || !Object.hasOwn(reasoning.efforts, effort)) throw new Error('不支持的思考强度')
  c.push(`model_reasoning_effort=${JSON.stringify(effort)}`)
  return c
}

export function buildArgs(req, schemaPath, window) {
  const args = ['exec']
  if (req.sessionId) args.push('resume')
  else if (req.ephemeral) args.push('--ephemeral')
  if (!req.mcpServers?.length) args.push('--ignore-user-config')
  // resume 没有 -s 参数，所以统一用 -c
  args.push('--json', '--skip-git-repo-check', ...configArgs(req, window).flatMap(c => ['-c', c]), '-m', model)
  if (schemaPath) args.push('--output-schema', schemaPath)
  for (const img of req.images ?? []) args.push(`--image=${img}`)
  if (req.sessionId) args.push(req.sessionId)
  args.push('-') // 提示词走标准输入
  return args
}

// 做了什么，给人看的一句话
const didOf = item => ({
  webSearch: item.query && `搜索 ${item.query}`, commandExecution: `运行 ${item.command}`,
  fileChange: `改文件 ${(item.changes ?? []).map(c => c.path).join('、')}`, imageGeneration: '画图',
  mcpToolCall: `使用 ${item.server === 'codex_apps' ? String(item.tool).replace('.', ' · ') : `${item.server} · ${item.tool}`}`,
})[item.type]
const doingOf = item => ({ imageGeneration: '正在画图', webSearch: '正在搜索', commandExecution: '正在处理文件', fileChange: '正在改文件', mcpToolCall: `正在用 ${item.server} · ${item.tool}` })[item.type]
// 改项目文件夹外面的文件、在沙箱外运行命令：可以改文件的任务先问用户，
// 允许一次 → accept，这次会话都允许 → acceptForSession，拒绝 → decline
const DECISION = { once: 'accept', session: 'acceptForSession' }
const within = (path, dir) => `${path}/`.startsWith(`${dir.replace(/\/+$/, '')}/`)
async function approve(req, m, changes, ok) {
  if (m.method === 'item/fileChange/requestApproval') {
    const files = (changes.get(m.params.itemId) ?? []).map(f => resolve(req.cwd ?? '/', f))
    const outside = files.filter(f => !req.cwd || !within(f, req.cwd))
    if (files.length && !outside.length) return 'accept'
    if (outside.length && outside.every(f => req.granted?.(f))) return 'acceptForSession'
    // 同一次改动有时会连着来两次请求，刚同意过的不再问
    if (outside.length && outside.every(f => ok.has(f))) return 'accept'
    const folder = m.params.grantRoot ?? (outside.length ? dirname(outside[0]) : undefined)
    if (!folder) return 'decline'
    const choice = await req.onFolder?.({ folder, path: outside.join('\n') || folder, action: 'edit', reason: m.params.reason ?? undefined }).catch(() => 'deny')
    if (DECISION[choice]) outside.forEach(f => ok.add(f))
    return DECISION[choice] ?? 'decline'
  }
  const command = Array.isArray(m.params.command) ? m.params.command.join(' ') : String(m.params.command ?? '')
  const choice = await req.onFolder?.({ command, where: m.params.cwd ?? req.cwd, reason: m.params.reason ?? undefined, action: 'command' }).catch(() => 'deny')
  return DECISION[choice] ?? 'decline'
}

// 后台里没人能点同意，这些请求一律拒绝
const refuse = {
  'mcpServer/elicitation/request': { action: 'decline' },
  'item/commandExecution/requestApproval': { decision: 'decline' },
  'item/fileChange/requestApproval': { decision: 'decline' },
}

// 用 app-server 跑一轮：回答和思考一个字一个字地来。codex exec 要等全部写完才给
// mcp：用户 config.toml 里的外接工具。这次没选的关掉，插件也关掉（包括能控制电脑的那几个），
// 和 exec 的 --ignore-user-config 效果一样。插件带来的外接工具被选中时，插件就不能关
async function serve(path, req, prompt, window, mcp) {
  const line = o => `${JSON.stringify(o)}\n`
  const out = { sessionId: req.sessionId, text: '', error: '', completed: false, blocked: false, started: false, saved: [] }
  const streamed = new Set(), sandbox = req.access === 'write' ? 'workspace-write' : 'read-only'
  let stdin, draft = ''
  const send = o => stdin.writable && stdin.write(line(o))
  const finish = () => stdin.end() // 关掉输入它就退出
  const fail = m => { out.error ||= m?.message || 'Codex 运行失败'; finish() }
  const ask = req.access === 'write' && Boolean(req.onFolder), changes = new Map(), ok = new Set()
  const thread = { model, cwd: req.cwd, sandbox, approvalPolicy: ask ? 'on-request' : 'never' }
  const input = [{ type: 'text', text: prompt, text_elements: [] }, ...(req.images ?? []).map(p => ({ type: 'localImage', path: p }))]
  const off = mcp.filter(name => !req.mcpServers?.includes(name)).map(name => `mcp_servers.${name}.enabled=false`)
  const plugins = (req.mcpServers ?? []).some(name => !name.startsWith(APP) && !mcp.includes(name)) ? [] : ['--disable', 'plugins']
  out.proc = await runProcess({
    bin: path, env: accountEnv, cwd: req.cwd, signal: req.signal, timeoutMs: req.timeoutMs,
    args: ['app-server', ...plugins, ...[...configArgs(req, window), ...off].flatMap(c => ['-c', c])],
    input: line({ id: 1, method: 'initialize', params: { clientInfo: { name: 'roundtable', title: 'Roundtable', version: '0.1.0' }, capabilities: { experimentalApi: true } } }),
    onStart: s => { stdin = s },
    onLine: l => {
      const m = parseJson(l)
      if (!m) return
      if (ask && m.id !== undefined && ['item/fileChange/requestApproval', 'item/commandExecution/requestApproval'].includes(m.method)) {
        approve(req, m, changes, ok).then(decision => send({ id: m.id, result: { decision } }))
        return
      }
      if (m.method && m.id !== undefined) return send(refuse[m.method] ? { id: m.id, result: refuse[m.method] } : { id: m.id, error: { code: -32601, message: '后台运行，没法回应这个请求' } })
      if (m.id === 1) {
        if (m.error) return fail(m.error)
        send({ method: 'initialized' })
        if (req.sessionId) return send({ id: 2, method: 'thread/resume', params: { threadId: req.sessionId, excludeTurns: true, ...thread } })
        return send({ id: 2, method: 'thread/start', params: { ...thread, ephemeral: Boolean(req.ephemeral) } })
      }
      if (m.id === 2) {
        if (m.error || !m.result?.thread?.id) return fail(m.error)
        out.sessionId = m.result.thread.id
        out.started = true
        return send({ id: 3, method: 'turn/start', params: { threadId: out.sessionId, input, model, effort: req.effort ?? reasoning.defaultEffort, summary: 'auto', ...(req.schema && { outputSchema: req.schema }) } })
      }
      if (m.id === 3 && m.error) return fail(m.error)
      const p = m.params ?? {}, item = p.item ?? {}
      switch (m.method) {
        case 'item/started':
          if (item.type === 'fileChange') changes.set(item.id, (item.changes ?? []).map(c => c.path))
          if (item.type === 'agentMessage') { draft = ''; if (!req.schema) req.onTrace?.('say', '') }
          else if (item.type === 'reasoning') req.onTrace?.('think', '')
          else if (doingOf(item)) req.onProgress?.(doingOf(item))
          break
        case 'item/agentMessage/delta':
          streamed.add(p.itemId)
          // 要求固定格式时出来的是 JSON，不放进过程里，交给 onDraft 挑出能看的部分
          if (req.schema) req.onDraft?.(draft += p.delta)
          else req.onTrace?.('say', p.delta, true)
          break
        case 'item/reasoning/summaryTextDelta':
          streamed.add(p.itemId)
          req.onTrace?.('think', p.delta, true)
          break
        case 'item/reasoning/summaryPartAdded':
          if (streamed.has(p.itemId)) req.onTrace?.('think', '\n\n', true)
          break
        case 'item/completed':
          if (item.type === 'agentMessage') {
            out.text = item.text ?? ''
            if (!streamed.has(item.id) && !req.schema) req.onTrace?.('say', out.text)
          }
          if (item.type === 'reasoning' && !streamed.has(item.id) && item.summary?.length) req.onTrace?.('think', item.summary.join('\n\n'))
          if (item.type === 'mcpToolCall' && /requires approval/.test(item.error?.message ?? '')) out.blocked = true
          if (item.type === 'imageGeneration' && item.savedPath) out.saved.push(item.savedPath)
          if (didOf(item)) req.onTrace?.('do', didOf(item).slice(0, 300))
          break
        case 'turn/completed':
          out.completed = p.turn?.status === 'completed'
          if (!out.completed) out.error ||= p.turn?.error?.message || (p.turn?.status === 'interrupted' ? '运行被中断' : 'Codex 运行失败')
          finish()
          break
        case 'error':
          if (!p.willRetry) out.error ||= p.error?.message
          break
      }
    },
  })
  return out
}

// 用官方接口管理本应用新建的任务线程。单独启动，任务取消后也能收尾。
// 不扫描历史、不根据标题匹配。旧的会话 ID 只按原样续聊。
async function manageThread(path, method, params) {
  const line = o => JSON.stringify(o) + '\n'
  let stdin, ok = false
  await runProcess({
    bin: path, args: ['app-server', '--disable', 'plugins'], env: accountEnv, timeoutMs: 6000,
    input: line({ id: 1, method: 'initialize', params: { clientInfo: { name: 'roundtable', title: 'Roundtable', version: '0.1.0' } } }),
    onStart: s => { stdin = s },
    onLine: l => {
      const m = parseJson(l)
      if (m?.id === 1 && !m.error) stdin.write(line({ method: 'initialized' }) + line({ id: 2, method, params }))
      else if (m?.id === 2 || m?.id === 1) {
        ok = m.id === 2 && Boolean(m.result)
        stdin.end()
      }
    },
  })
  return ok
}

async function finishThread(path, req, res) {
  const { recent, sessionId: previous } = req
  const { sessionId: threadId, completed } = res
  if (!recent || !threadId || req.ephemeral) return
  // 并行任务先完成的占一个位置，在任何 await 之前登记，避免两条都留下。
  if (!previous && completed && !recent.primary && !req.background) {
    recent.primary = threadId
    if (req.threadName && !await manageThread(path, 'thread/name/set', { threadId, name: req.threadName })) return 'Codex 未能更新主会话标题'
    return
  }
  if (threadId === recent.primary || (previous && !recent.background.includes(threadId))) return
  if (await manageThread(path, 'thread/archive', { threadId })) {
    if (completed && !recent.background.includes(threadId)) recent.background.push(threadId)
  } else if (completed) {
    return 'Codex 未能归档这个子任务，它可能仍显示在「最近」里'
  }
}

// 老办法：codex exec，要等它全部写完才有输出
async function exec(path, req, prompt, window) {
  const out = { sessionId: req.sessionId, text: '', error: '', completed: false, blocked: false, started: true, saved: [] }
  let tmp, schemaPath
  if (req.schema) {
    tmp = await mkdtemp(join(tmpdir(), 'roundtable-'))
    schemaPath = join(tmp, 'schema.json')
    await writeFile(schemaPath, JSON.stringify(req.schema))
  }
  try {
    out.proc = await runProcess({
      bin: path, env: accountEnv, args: buildArgs(req, schemaPath, window), cwd: req.cwd, input: prompt, signal: req.signal, timeoutMs: req.timeoutMs,
      onLine: line => {
        const ev = parseJson(line)
        if (!ev) return
        if (ev.type === 'thread.started') out.sessionId = ev.thread_id
        if (ev.type === 'turn.completed') out.completed = true
        if (ev.type === 'turn.failed') out.error = ev.error?.message || 'Codex 运行失败'
        if (ev.type === 'error') out.error ||= ev.message
        // exec 的类型名是下划线写法，换成 app-server 的写法，共用同一套说明
        const item = ev.item && { ...ev.item, type: ev.item.type.replace(/_(\w)/g, (_, c) => c.toUpperCase()) }
        if (ev.type === 'item.completed' && item) {
          if (item.type === 'mcpToolCall' && /requires approval/.test(item.error?.message ?? '')) out.blocked = true
          if (item.type === 'agentMessage') { out.text = item.text; if (!req.schema) req.onTrace?.('say', item.text) }
          if (item.type === 'reasoning' && item.text) req.onTrace?.('think', item.text)
          if (didOf(item)) req.onTrace?.('do', didOf(item).slice(0, 300))
        }
        if (ev.type === 'item.started' && item) req.onProgress?.(doingOf(item) ?? '正在处理')
      },
    })
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true })
  }
  return out
}

export default {
  id: 'codex',
  name: 'GPT',
  capabilities: { manageRecents: true, imageOutput: true, imageInput: true, mcp: true, browser: false, reasoning },

  async detect({ fresh } = {}) {
    const path = bin()
    if (!path) return { found: false, hint: '没找到 codex 命令，请安装 Codex 或 ChatGPT 桌面版' }
    let version = ''
    const [mcpServers, , login] = await Promise.all([
      listTools(path, fresh),
      runProcess({ bin: path, args: ['--version'], timeoutMs: 15_000, onLine: l => { version ||= l } }),
      account(path),
    ])
    mcpCache = mcpServers
    return { found: true, path, version, ...login, mcpServers, connect: 'https://chatgpt.com/apps', subscription: login.loggedIn }
  },

  async run(req) {
    const path = bin()
    if (!path) throw new Error('没找到 codex 命令')
    // codex exec 会直接拒绝所有需要确认的操作，做不到「每次先问用户」
    if (req.browser) throw new Error('GPT 目前不能在后台先问你再操作 Chrome，请换成 Claude')
    const login = await account(path, req.signal)
    if (!login.loggedIn) throw new Error(login.hint)
    if (req.mcpServers?.length) {
      const known = new Set((mcpCache ??= await listTools(path)).map(s => s.id))
      const missing = req.mcpServers.filter(s => !known.has(s))
      if (missing.length) throw new Error(`GPT 里没有配置这些外接工具：${missing.join('、')}`)
    }

    const prompt = req.image
      ? `$imagegen 用内置 image_gen 工具只生成一张图${req.revise ? '，在上一张图的基础上改' : ''}。不要用 CLI 备用方案，不要运行 shell 命令。画完只用一句话说明画面，不要汇报过程。\n\n${req.prompt}`
      : req.prompt + (req.narrate ? '\n\n（给出正式回答之前，先在 commentary 里分 2 到 4 次发进度说明，每次一两句话，告诉用户你正在权衡什么、倾向怎么变化。正式回答要完整独立，不要提到这些进度说明。）' : '')
    // 仅恢复之前由 Roundtable 自动归档的子任务。若用户已经恢复，直接续聊。
    if (req.sessionId && req.recent?.background.includes(req.sessionId)) {
      await manageThread(path, 'thread/unarchive', { threadId: req.sessionId })
    }
    const past = req.sessionId && await sessionInfo(req.sessionId)
    const before = new Set(await listImages(req.sessionId))
    const window = past?.window ?? lastWindow
    if (!mcpNames) await listMcp(path).catch(() => {})
    let res = await serve(path, req, prompt, window, mcpNames ?? [])
    // 旧版 Codex 没有 app-server 这套接口：还没开始就失败的，换 exec 再跑一次
    if (!res.started && !res.proc.aborted && !res.proc.timedOut) res = await exec(path, { ...req, exec: true }, prompt, window)
    const { proc, sessionId, text, error, completed, blocked } = res
    const now = completed && !req.ephemeral && await sessionInfo(sessionId)
    const historyWarning = await finishThread(path, req, res).catch(() => 'Codex 未能整理本次会话记录')
    if (proc.aborted || proc.timedOut || !completed) throw failure(proc, error)
    // 输出里没有图片路径：比较运行前后的文件夹，多出来的就是这次画的
    const files = [...new Set([...res.saved, ...(await listImages(sessionId)).filter(f => !before.has(f))])]
    if (now?.window) lastWindow = now.window
    if (now && now.compacted > (past?.compacted ?? 0)) req.onTrace?.('note', '对话快满了，已自动压缩，接着做')
    const extra = Object.keys(req.params ?? {}).filter(k => k !== 'model')
    return {
      text, data: req.schema ? parseJson(text) : undefined, files, sessionId,
      usage: now?.window ? { used: now.used, window: now.window } : undefined,
      warnings: [...(historyWarning ? [historyWarning] : []), ...(blocked ? ['有一步要改动外部服务里的东西。GPT 在后台没法先问你，所以没有执行，这类任务请交给 Claude'] : []),
        ...(extra.length ? [`订阅登录的 Codex 不支持这些参数，已忽略：${extra.join('、')}`] : [])],
    }
  },
}
