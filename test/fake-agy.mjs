#!/usr/bin/env node
const args = process.argv.slice(2)
const out = o => console.log(JSON.stringify(o))
const at = k => { const i = args.indexOf(k); return i < 0 ? '' : args[i + 1] }

if (args.includes('--version')) { console.log('1.6.1'); process.exit(0) }
if (args[0] === 'models') {
  console.log('gemini-4-neon-medium          Gemini Neon (Medium)\ngemini-4-neon-high            Gemini Neon (High)\ngemini-4-neon-xhigh           Gemini Neon (XHigh)')
  process.exit(0)
}

const printArg = args.find(a => a.startsWith('--print=')) ?? ''
const prompt = printArg.slice('--print='.length)
const convId = at('--conversation') || 'agy-session'
const model = at('--model')
const effort = at('--effort')
const schema = at('--json-schema')

out({ event: 'init', conversation_id: convId, init: { model, cwd: process.cwd() } })
out({ event: 'step_update', step_update: { conversation_id: convId, step_index: 1, state: 'ACTIVE', step_type: 'agent_response', thought_delta: '先分析问题' } })
out({ event: 'step_update', step_update: { conversation_id: convId, step_index: 2, state: 'ACTIVE', step_type: 'tool', tool_name: 'search_web', tool_info: { name: 'search_web', parameters: { query: 'neon' } } } })

if (prompt.includes('AGY_FAIL')) {
  out({ event: 'result', result: { conversation_id: convId, status: 'ERROR', response: '', error: '模拟失败' } })
  process.exit(1)
}

// 工具没得到允许：回答是空的，状态仍是 SUCCESS
if (prompt.includes('AGY_EMPTY_ALWAYS') || at('--conversation') === 'agy-empty' || (prompt.includes('AGY_EMPTY') && !at('--conversation'))) {
  out({ event: 'result', result: { conversation_id: prompt.includes('AGY_EMPTY_ALWAYS') ? 'agy-empty' : convId, status: 'SUCCESS', response: '' } })
  process.exit(0)
}

const response = schema ? JSON.stringify({ answer: 'ok' }) : `agy收到[${model} ${effort} ${at('--conversation') ? 'resume' : 'new'}] ${prompt}`
out({ event: 'step_update', step_update: { conversation_id: convId, step_index: 3, state: 'ACTIVE', step_type: 'agent_response', text_delta: response } })
out({
  event: 'result',
  result: {
    conversation_id: convId,
    status: 'SUCCESS',
    response,
    structured_output: schema ? { answer: 'ok' } : undefined,
  },
})
