#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
if (process.argv[2] === 'app-server') {
  // 和真的一样：一行一条 JSON-RPC，回答一点一点地发
  const { createInterface } = await import('node:readline')
  const say = o => console.log(JSON.stringify(o)), wait = ms => new Promise(r => setTimeout(r, ms))
  const conf = process.argv.slice(3)
  const record = event => {
    if (process.env.FAKE_THREADS) appendFileSync(process.env.FAKE_THREADS, JSON.stringify(event) + '\n')
  }
  let thread, mode
  for await (const line of createInterface({ input: process.stdin })) {
    const m = JSON.parse(line), p = m.params ?? {}
    // 改项目文件夹外面的文件：OUTSIDE:<路径> 先问，回答写进结果
    if (m.id === 98 && !m.method) {
      say({ method: 'item/completed', params: { item: { id: 'o', type: 'agentMessage', text: `outside:${m.result?.decision}` } } })
      say({ method: 'turn/completed', params: { threadId: thread, turn: { id: 't1', status: 'completed' } } }); process.exit()
    }
    if (m.id === 99 && !m.method) {
      say({ method: 'item/completed', params: { item: { id: 'e', type: 'agentMessage', text: `elicit:${m.result?.action}` } } })
      say({ method: 'turn/completed', params: { threadId: thread, turn: { id: 't1', status: 'completed' } } }); process.exit()
    }
    if (m.method === 'initialize') say({ id: m.id, result: {} })
    if (m.method === 'app/list') {
      say({ method: 'app/list/updated', params: { data: [{ id: 'connector_drive', name: 'Google Drive', isAccessible: true }, { id: 'connector_openai_x', name: '内部', isAccessible: true }] } })
      if (p.forceRefetch) say({ id: m.id, result: { data: [{ id: 'connector_drive', name: 'Google Drive', isAccessible: true }, { id: 'connector_gmail', name: 'Gmail', isAccessible: true }, { id: 'other', name: '没连', isAccessible: false }] } })
    }
    if (['thread/name/set', 'thread/archive', 'thread/unarchive'].includes(m.method)) {
      record({ method: m.method, ...p })
      if (m.method === 'thread/archive' && process.env.FAKE_ARCHIVE_ERROR) say({ id: m.id, error: { message: 'archive failed' } })
      else say({ id: m.id, result: {} })
      process.exit()
    }
    if (m.method === 'thread/start' || m.method === 'thread/resume') {
      if (process.env.FAKE_NO_SERVER) { say({ id: m.id, error: { code: -32601, message: 'method not found' } }); continue }
      mode = m.method === 'thread/resume' ? 'resume' : 'start'
      thread = p.threadId ?? randomUUID()
      record({ method: m.method, threadId: thread, ephemeral: p.ephemeral })
      say({ id: m.id, result: { thread: { id: thread } } })
    }
    if (m.method !== 'turn/start') continue
    say({ id: m.id, result: { turn: { id: 't1' } } })
    const prompt = p.input.find(i => i.type === 'text').text, images = p.input.filter(i => i.type === 'localImage').map(i => `--image=${i.path}`)
    const item = (type, extra) => ({ id: randomUUID(), type, ...extra })
    // 等写完再退出，不然忙的时候后半段会丢
    const done = (status, error) => new Promise(() => { say({ method: 'turn/completed', params: { threadId: thread, turn: { id: 't1', status, error } } }); process.stdout.write('', () => process.exit()) })
    const schema = p.outputSchema?.required ?? []
    const plan = { change: false, agents: [], steps: [], why: '' }
    const fixtures = {
      settled: { settled: true, focus: [], note: '' },
      consensus: { summary: '总结', consensus: [], supplements: [], disagreements: [] },
      questions: { message: '梳理', questions: [], topic: '议题', ...(schema.includes('next') && { next: 'discuss', answer: '' }), ...(schema.includes('plan') && { plan, folder: '' }) },
      pass: { pass: true, comment: '完成', feedback: '' },
      redo: { message: '答复', redo: [], plan },
    }
    const result = fixtures[schema.find(k => Object.hasOwn(fixtures, k))]
    if (result) {
      say({ method: 'item/completed', params: { item: item('agentMessage', { text: JSON.stringify(result) }) } })
      await done('completed')
    }
    if (prompt.includes('CODEX_FAIL')) await done('failed', { message: '模型不可用' })
    if (prompt.includes('image_gen') && !prompt.includes('NO_IMAGE')) {
      const dir = join(process.env.CODEX_HOME, 'generated_images', thread)
      mkdirSync(dir, { recursive: true })
      const file = join(dir, `ig-${randomUUID()}.png`)
      writeFileSync(file, 'png')
      say({ method: 'item/completed', params: { item: item('imageGeneration', { savedPath: file, status: 'completed' }) } })
    }
    const stream = async (type, text, delta) => {
      const it = item(type)
      say({ method: 'item/started', params: { item: { ...it, text: '' } } })
      for (let i = 0; i < text.length; i += 4) {
        say({ method: delta, params: { itemId: it.id, delta: text.slice(i, i + 4), summaryIndex: 0 } })
        if (process.env.FAKE_SLOW && i < 120) await wait(60) // 只慢前面一段，长提示词不至于等太久
      }
      say({ method: 'item/completed', params: { item: { ...it, text, summary: [text] } } })
    }
    await stream('reasoning', '先比较价格', 'item/reasoning/summaryTextDelta')
    await stream('agentMessage', prompt.includes('LONGSAY') ? '长'.repeat(20_000) : '我先权衡一下', 'item/agentMessage/delta')
    say({ method: 'item/started', params: { item: item('webSearch', { query: '豆浆机' }) } })
    if (process.env.FAKE_SLOW) await wait(1500)
    say({ method: 'item/completed', params: { item: item('webSearch', { query: '豆浆机' }) } })
    const need = prompt.includes('GPTASK') && !prompt.includes('用户的回答')
    if (need) await stream('agentMessage', '<ask_user>{"questions":[{"question":"住在哪个城市？","why":"","options":[]}]}</ask_user>', 'item/agentMessage/delta')
    else await stream('agentMessage', `codex收到[app-server ${mode} ${conf.join(' ')} -m ${p.model} effort=${p.effort}${p.outputSchema ? ' schema' : ''} ${images.join(' ')}] ${prompt}`, 'item/agentMessage/delta')
    if (prompt.includes('APP_WRITE')) say({ method: 'item/completed', params: { item: item('mcpToolCall', { server: 'codex_apps', tool: 'google_drive.update_file', status: 'failed', error: { message: 'MCP tool call requires approval, but approval policy is never' } }) } })
    // 后台里没人能点同意：Roundtable 应该拒绝，不能卡住
    const outside = prompt.match(/OUTSIDE:(\S+)/)?.[1]
    if (outside) {
      const change = item('fileChange', { changes: [{ path: outside, kind: 'add' }] })
      say({ method: 'item/started', params: { item: change } })
      say({ id: 98, method: 'item/fileChange/requestApproval', params: { itemId: change.id, threadId: thread, turnId: 't1', startedAtMs: 0 } })
    } else if (prompt.includes('ELICIT')) say({ id: 99, method: 'mcpServer/elicitation/request', params: {} })
    else await done('completed')
  }
  await new Promise(() => {})
}
const args = process.argv.slice(2), prompt = readFileSync(0, 'utf8')
if (args[0] === 'login') {
  console.error(process.env.FAKE_LOGIN || 'Logged in using ChatGPT')
  process.exit(process.env.FAKE_LOGIN === 'offline' ? 1 : 0)
}
if (args.includes('mcp')) { console.log(JSON.stringify([{ name: 'maxcut-ai', enabled: true }, ...(args.includes('plugins') ? [] : [{ name: 'cua_repl', enabled: true }]), { name: 'off', enabled: false }])); process.exit() }
const out = o => console.log(JSON.stringify(o))
const id = args[1] === 'resume' ? args.at(-2) : randomUUID()
out({ type: 'thread.started', thread_id: id })
if (prompt.includes('CODEX_FAIL')) { out({ type: 'turn.failed', error: { message: '模型不可用' } }); process.exit(1) }
if (prompt.includes('image_gen') && !prompt.includes('NO_IMAGE')) {
  const dir = join(process.env.CODEX_HOME, 'generated_images', id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `exec-${randomUUID()}.png`), 'png')
}
out({ type: 'item.completed', item: { type: 'agent_message', text: '我先权衡一下', phase: 'commentary' } })
if (process.env.FAKE_SLOW) await new Promise(r => setTimeout(r, 1500))
out({ type: 'item.completed', item: { type: 'web_search', query: '豆浆机' } })
const need = prompt.includes('GPTASK') && !prompt.includes('用户的回答')
if (need) out({ type: 'item.completed', item: { type: 'agent_message', text: '<ask_user>{"questions":[{"question":"住在哪个城市？","why":"","options":[]}]}</ask_user>' } })
else out({ type: 'item.completed', item: { type: 'agent_message', text: `codex收到[${args.join(' ')}] ${prompt}` } })
if (prompt.includes('APP_WRITE')) out({ type: 'item.completed', item: { type: 'mcp_tool_call', server: 'codex_apps', tool: 'google_drive.update_file', status: 'failed', error: { message: 'MCP tool call requires approval, but approval policy is never' } } })
out({ type: 'turn.completed' })
