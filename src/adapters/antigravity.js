import { dirname } from 'node:path'
import { failure, findBinary, parseJson, runProcess } from '../proc.js'

const model = 'gemini-4-neon'
const reasoning = {
  models: { [model]: 'Neon' },
  defaultModel: model,
  efforts: { medium: 'Medium', high: 'High', xhigh: 'XHigh' },
  defaultEffort: 'medium',
}

const bin = () => findBinary('agy', { env: 'ROUNDTABLE_AGY_BIN' })

const FOLDER_RULES = `

你可以在当前工作目录（项目文件夹）里新建、修改文件。不要改动工作目录以外的文件。读文件不用问。`
const READONLY_RULES = `

这次只允许查看和回答，不要新建、修改或删除任何文件，也不要执行会改动系统或文件的命令。`

// 后台运行时没法弹窗问用户：agy 会拒绝没提前允许的工具，连同这次回答一起取消，却仍报 SUCCESS，回答是空的
const CONTINUE = `刚才有个工具没有得到允许，你的回答被中断了。不要再用那个工具，也不要换别的办法绕过。已经做完的操作不要重复，根据已经查到的内容直接回答我刚才的问题；缺哪些信息就说明。`

const clip = (v, n = 160) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v) ?? ''
  return s.length > n ? `${s.slice(0, n)}……` : s
}

function describeTool(name, params = {}) {
  const what = {
    search_web: ['搜索', params.query],
    view_file: ['查看', params.AbsolutePath ?? params.Path],
    read_file: ['查看', params.Path],
    grep_search: ['在文件里找', params.Query],
    find_by_name: ['找文件', params.Pattern],
    list_dir: ['查看目录', params.DirectoryPath],
    write_to_file: ['写入', params.TargetFile],
    write_file: ['写入', params.Path],
    replace_file_content: ['修改', params.TargetFile],
    multi_replace_file_content: ['修改', params.TargetFile],
    edit_file: ['修改', params.Path],
    run_command: ['运行', params.CommandLine],
  }[name]
  return what ? `${what[0]} ${clip(what[1] ?? '')}`.trim() : `使用 ${name}`
}

function doingOf(name) {
  return {
    search_web: '正在搜索',
    view_file: '正在处理文件',
    read_file: '正在处理文件',
    grep_search: '正在处理文件',
    find_by_name: '正在处理文件',
    list_dir: '正在处理文件',
    write_to_file: '正在改文件',
    write_file: '正在改文件',
    replace_file_content: '正在改文件',
    multi_replace_file_content: '正在改文件',
    edit_file: '正在改文件',
    run_command: '正在处理文件',
  }[name] ?? `正在用 ${name}`
}

export function buildArgs(req, prompt = '') {
  if (req.params?.model && req.params.model !== model) throw new Error('Roundtable 的 Antigravity 固定使用 Gemini 4 Neon')
  const effort = req.effort ?? reasoning.defaultEffort
  if (typeof effort !== 'string' || !Object.hasOwn(reasoning.efforts, effort)) throw new Error('不支持的思考强度')

  const args = [
    '--output-format', 'stream-json',
    '--model', model,
    '--effort', effort,
    '--disable-slash-commands',
    '--sandbox',
  ]
  if (req.access === 'write') args.push('--mode', 'accept-edits')
  if (req.sessionId) args.push('--conversation', req.sessionId)
  if (req.schema) args.push('--json-schema', JSON.stringify(req.schema))

  const dirs = [...new Set([...(req.images ?? []).map(p => dirname(p)), ...(req.dirs ?? [])])]
  for (const d of dirs) args.push('--add-dir', d)

  args.push(`--print=${prompt}`)
  return args
}

export default {
  id: 'antigravity',
  name: 'Antigravity',
  capabilities: { imageOutput: false, imageInput: true, mcp: false, browser: false, reasoning },

  async detect() {
    const path = bin()
    if (!path) return { found: false, hint: '没找到 agy 命令，请先安装 Antigravity CLI' }
    let version = '', modelsOut = ''
    const [, modelsProc] = await Promise.all([
      runProcess({ bin: path, args: ['--version'], timeoutMs: 15_000, onLine: l => { version ||= l.trim() } }),
      runProcess({ bin: path, args: ['models'], timeoutMs: 15_000, onLine: l => { modelsOut += `${l}\n` } }),
    ])
    const loggedIn = modelsProc.code === 0 && !/please sign in/i.test(modelsOut + modelsProc.stderr)
    return {
      found: true, path, version, loggedIn,
      hint: loggedIn ? undefined : '未确认 Antigravity 登录，请运行 agy login 登录后刷新',
    }
  },

  async run(req) {
    const path = bin()
    if (!path) throw new Error('没找到 agy 命令')

    let prompt = req.prompt ?? ''
    if (req.images?.length) prompt += `\n\n附带的图片，请先用 view_file 工具打开查看：\n${req.images.join('\n')}`
    if (req.access === 'write') prompt += FOLDER_RULES
    else prompt += READONLY_RULES

    let result = null, sessionId = req.sessionId, draft = ''
    let activeStep = null, activeKind = null
    const seenTools = new Set()

    const pushTrace = (stepIndex, kind, text) => {
      if (!text) return
      const more = activeStep === stepIndex && activeKind === kind
      if (!more) {
        activeStep = stepIndex
        activeKind = kind
        req.onTrace?.(kind, text)
      } else {
        req.onTrace?.(kind, text, true)
      }
    }

    const attempt = text => runProcess({
      bin: path,
      args: buildArgs({ ...req, sessionId }, text),
      cwd: req.cwd,
      signal: req.signal,
      timeoutMs: req.timeoutMs,
      onLine: line => {
        const ev = parseJson(line)
        if (!ev) return
        if (ev.event === 'init' && ev.conversation_id) sessionId = ev.conversation_id
        if (ev.event === 'step_update' && ev.step_update) {
          const u = ev.step_update
          if (u.conversation_id) sessionId = u.conversation_id
          if (u.thought_delta) pushTrace(u.step_index, 'think', u.thought_delta)
          if (u.text_delta) {
            if (req.schema) req.onDraft?.(draft += u.text_delta)
            else pushTrace(u.step_index, 'say', u.text_delta)
          }
          if (u.step_type === 'tool' && u.tool_name && !seenTools.has(u.step_index)) {
            seenTools.add(u.step_index)
            activeStep = null
            activeKind = null
            req.onProgress?.(doingOf(u.tool_name))
            req.onTrace?.('do', describeTool(u.tool_name, u.tool_info?.parameters))
          }
        }
        if (ev.event === 'result' && ev.result) {
          result = ev.result
          if (result.conversation_id) sessionId = result.conversation_id
        }
      },
    })

    const check = proc => {
      if (proc.aborted || proc.timedOut || !result || result.status !== 'SUCCESS') throw failure(proc, result?.error)
    }
    const isEmpty = () => !result.response?.trim() && !(req.schema && result.structured_output)

    check(await attempt(prompt))
    if (isEmpty() && sessionId) {
      result = null
      draft = ''
      activeStep = activeKind = null
      seenTools.clear()
      req.onTrace?.('note', '有个工具没有得到允许，回答中断了，已让它接着回答')
      check(await attempt(CONTINUE + (req.access === 'write' ? FOLDER_RULES : READONLY_RULES)))
    }
    if (isEmpty()) throw new Error('Antigravity 没有给出回答，可能是它要用的工具没有得到允许。可以重试，或者让它不要用外接工具')

    const warnings = unsupported(req.params, ['model'])
    const text = (result.response ?? '').trimEnd()
    return {
      text,
      data: req.schema ? result.structured_output ?? parseJson(text) : undefined,
      files: [],
      sessionId,
      warnings,
    }
  },
}

function unsupported(params = {}, known) {
  const extra = Object.keys(params).filter(k => !known.includes(k))
  return extra.length ? [`Antigravity 不支持这些参数，已忽略：${extra.join('、')}`] : []
}
