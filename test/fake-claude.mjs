#!/usr/bin/env node
// 假的 claude：按提示词里的暗号决定行为
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
const args = process.argv.slice(2), talk = args.includes('--input-format')
if (args[0] === '--version') { console.log('fake'); process.exit() }
if (args[0] === 'mcp') {
  console.log('claude.ai Gmail: https://gmailmcp.googleapis.com/mcp/v1 - ✔ Connected\nclaude.ai Slack: https://mcp.slack.com/mcp - ! Needs authentication\nfigma: https://mcp.figma.com/mcp (HTTP) - ✔ Connected\nmaxcut-ai: /Applications/MaxCut.app/Contents/MacOS/MaxCut /x/server.mjs - - Not checked (folder not trusted)\nvoice: http://127.0.0.1:3900/mcp/ (HTTP) - ✘ Failed to connect — x')
  process.exit()
}
const lines = talk && createInterface({ input: process.stdin })[Symbol.asyncIterator]()
const next = async () => JSON.parse((await lines.next()).value)
const prompt = talk ? (await next()).message.content : readFileSync(0, 'utf8')
const at = f => args[args.indexOf(f) + 1]
const out = o => console.log(JSON.stringify(o))
if (prompt.includes('SLOW')) await new Promise(r => setTimeout(r, 30_000))
if (prompt.includes('CLAUDE_FAIL')) { out({ type: 'result', subtype: 'error', is_error: true, result: '额度用完了' }); process.exit(1) }
if (prompt.includes('FULL') && args.includes('--resume')) { out({ type: 'result', subtype: 'error', is_error: true, result: 'Prompt is too long' }); process.exit(1) }
const ev = event => out({ type: 'stream_event', event })
ev({ type: 'content_block_start', content_block: { type: 'thinking' } })
for (const thinking of ['先想', '一想']) { ev({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking } }); if (process.env.FAKE_SLOW) await new Promise(r => setTimeout(r, 600)) }
out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: '豆浆' } }], usage: { input_tokens: 100, cache_read_input_tokens: 50000, output_tokens: 10 } } })
if (prompt.includes('COMPACT')) out({ type: 'system', subtype: 'compact_boundary', compact_metadata: { post_tokens: 900 } })
ev({ type: 'content_block_start', content_block: { type: 'text' } })
ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: '正式回答' } })
if (process.env.FAKE_SLOW) await new Promise(r => setTimeout(r, 700))
let said = ''
const gmail = [['mcp__claude_ai_Gmail__search_threads', { query: 'x' }], ['mcp__claude_ai_Gmail__send_message', { to: ['a@example.com'], subject: '你好', body: '正文内容' }], ['mcp__claude_ai_Slack__send', {}], ['mcp__claude-in-chrome__navigate', { url: 'https://example.com' }]]
const asked = args.includes('--chrome') || /claude_ai_/.test(at('--settings'))
// 改项目文件夹外面的文件：OUTSIDE:<路径>
for (const file of talk ? prompt.match(/OUTSIDE:\S+/g) ?? [] : []) {
  out({ type: 'control_request', request_id: file, request: { subtype: 'can_use_tool', tool_name: 'Write', input: { file_path: file.slice(8), content: 'x' } } })
  said += `${(await next()).response.response.behavior} `
}
if (talk && asked) for (const [tool_name, input] of !args.includes('--chrome') ? gmail : [['mcp__claude-in-chrome__browser_batch', { actions: [{ name: 'navigate', input: { url: 'https://example.com' } }, { name: 'computer', input: { action: 'left_click', action_summary: '点链接' } }] }], ['mcp__claude-in-chrome__computer', { action: 'type', text: '你好' }], ['Write', {}]]) {
  out({ type: 'control_request', request_id: tool_name, request: { subtype: 'can_use_tool', tool_name, input } })
  said += `${(await next()).response.response.behavior} `
}
const base = { modelUsage: { m: { outputTokens: 5, contextWindow: 200000 } }, type: 'result', subtype: 'success', is_error: false, session_id: args.includes('--resume') ? at('--resume') : 'claude-session', permission_denials: prompt.includes('DENY') ? [{ tool_name: 'Bash' }] : [] }
// 监工改流程：ADDSTEP 在最后加一个「做成网页」，BADPLAN 给一个用不了的 AI
const plan = () => {
  const old = [...prompt.matchAll(/^- \[([\p{L}\w-]+)\]「([^」]*)」由 (.+?) 做/gmu)].map(m => ({ id: m[1], title: m[2] }))
  const ais = [...prompt.matchAll(/^- \[([\p{L}\w-]+)\] .+?（(\w+)）.*队列：(.*)$/gmu)].map(m => ({ id: m[1], provider: m[2], split: '', why: '', has: m[3] }))
  const doer = o => ais.find(a => a.has.includes(`「${o.title}」`)).id
  const empty = prompt.includes('流水线现在还是空的')
  if (!empty && (!/ADDSTEP|BADPLAN/.test(prompt) || !old.length)) return { change: false, why: '', agents: [], steps: [] }
  // MOREAI：没说原因就想再开一个 Claude；REVIEWER：为了审查另开一个
  const second = prompt.includes('MOREAI') ? { id: 'extra', provider: 'claude', split: '', why: '' } : prompt.includes('REVIEWER') ? { id: 'extra', provider: 'claude', split: 'review', why: '检查的人不能是做的人' } : null
  const agents = [...ais.map(({ has, ...a }) => a), ...(prompt.includes('BADPLAN') ? [{ id: 'bad', provider: 'nobody', split: '', why: '' }] : second ? [second] : [])]
  if (empty) agents.push({ id: 'one', provider: 'claude', split: '', why: '' })
  const step = (id, title, after, text, agent = agents.at(-1).id) => ({ id, title, agent, after, prompt: text, image: false, write: false, check: id === 'web' && prompt.includes('ASKME') ? 'me' : id === 'web' && prompt.includes('NOCHECK') ? 'none' : 'auto', browser: false, mcpServers: [] })
  if (empty) return prompt.includes('NOPLAN') ? { change: false, why: '', agents: [], steps: [] } : { change: true, why: '按需求排好了', agents, steps: [step('draw', '画效果图', [], '画首页效果图'), step('web', '做成网页', ['draw'], '把效果图做成网页')] }
  return { change: true, why: '需求里还要做网页', agents, steps: [...old.map((o, i) => step(o.id, o.title, i ? [old[i - 1].id] : [], `${o.title}，写得更清楚`, doer(o))),
    step('web', '做成网页', [old.at(-1).id], '把前面的结果做成网页')] }
}
if (args.includes('--json-schema')) {
  const keys = JSON.parse(at('--json-schema')).required
  const reply = {
    consensus: () => ({ summary: prompt.includes('LONGSUM') ? '第一段：A 的看法更稳妥。\n\n第二段：先试 "小" 范围。' : '差不多', consensus: ['同意'], supplements: [], disagreements: [{ topic: '选哪个', positions: [{ from: 'A', view: '甲' }, { from: 'B', view: '乙' }] }] }),
    // 跑完后用户说哪里不对：REDOLAST 让最后一个任务重做，否则只回答
    redo: () => {
      const ids = [...prompt.matchAll(/<任务 id="([^"]+)"/g)].map(m => m[1])
      return /REDOLAST/.test(prompt.split('<用户的话>').at(-1)) ? { message: `是后面没做到位，让它重做${prompt.includes('状态="用户已确认"') ? '（前面已确认）' : ''}`, redo: [{ step: ids.at(-1), task: /NEWTASK/.test(prompt.split('<用户的话>').at(-1)) ? '3 个人物分开画，每人一张' : '', feedback: '插画照效果图画' }, { step: 'nope', task: '', feedback: 'x' }] } : { message: '图没问题，你想改哪里？', redo: [] }
    },
    settled: () => ({ note: 'A 和 B 接近了', settled: !prompt.includes('ARGUE'), focus: ['价格'] }),
    questions: () => ({ ...keys.includes('next') && (/WRITEIT|next 必须填 answer/.test(prompt.split('<用户的话>').at(-1)) ? { next: 'answer', answer: '# 成品\n写好的提示词' } : { next: 'discuss', answer: '' }), message: args.includes('--resume') ? '更新了' : '理解了', topic: `梳理:${prompt.match(/芒果|西瓜/g)?.at(-1) ?? ''}`, questions: prompt.includes('NOQ') ? [] : ['预算多少？'],
      ...keys.includes('plan') && { plan: plan() }, ...keys.includes('folder') && { folder: prompt.includes('自动新建') ? '芒果:项目/画图' : '' } }),
    pass: () => {
      const result = prompt.split('<结果>')[1]
      return /ALWAYSBAD/.test(prompt) || /做坏的/.test(result) ? { pass: false, comment: '不行', feedback: '补上内容' } : { pass: true, comment: '合格', feedback: '' }
    },
  }
  const data = { ...keys.includes("redo") && { plan: plan() }, ...reply[Object.keys(reply).find(k => keys.includes(k))](), _prompt: prompt, _args: args }
  // 和真的一样，固定格式的回答先作为 StructuredOutput 的参数一点一点发出来
  ev({ type: 'content_block_start', content_block: { type: 'tool_use', name: 'StructuredOutput' } })
  const json = JSON.stringify(data)
  for (let i = 0; i < json.length; i += 7) {
    ev({ type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: json.slice(i, i + 7) } })
    if (process.env.FAKE_SLOW && i < 140) await new Promise(r => setTimeout(r, prompt.includes('LONGSUM') ? 150 : 40))
  }
  out({ ...base, result: '', structured_output: data })
} else if ((prompt.includes('NEEDASK') && !prompt.includes('用户的回答')) || (args.includes('--resume') && prompt.includes('再问我'))) out({ ...base, result: '<ask_user>{"questions":[{"question":"预算多少？","why":"决定买哪款","options":["500 元","1000 元"]},{"question":"几个人用？","why":"","options":[]}]}</ask_user>' })
else out({ ...base, result: `${said}[压缩线 ${process.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE}] claude收到[${args.join(' ')}] ${prompt}` })
out({ type: 'system', subtype: 'task_summary' })
