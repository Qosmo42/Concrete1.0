import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const tmp = mkdtempSync(join(tmpdir(), 'roundtable-test-'))
Object.assign(process.env, {
  ROUNDTABLE_DATA: join(tmp, 'data'), CODEX_HOME: join(tmp, 'codex'), ROUNDTABLE_PROJECTS: join(tmp, 'projects'),
  ROUNDTABLE_CLAUDE_BIN: join(import.meta.dirname, 'fake-claude.mjs'),
  ROUNDTABLE_CODEX_BIN: join(import.meta.dirname, 'fake-codex.mjs'),
  ROUNDTABLE_AGY_BIN: join(import.meta.dirname, 'fake-agy.mjs'),
})
const store = await import('../src/store.js')
const { act, cancel, draftOf, isBusy, memberName, MERGE_SCHEMA, questionsIn, send, setFolder } = await import('../src/engine.js')
const { buildArgs: claudeArgs, onlyReads, default: claude } = await import('../src/adapters/claude.js')
const { buildArgs: codexArgs, sessionInfo, default: codex } = await import('../src/adapters/codex.js')
const { buildArgs: agyArgs, default: antigravity } = await import('../src/adapters/antigravity.js')
const { getFlow, normalize, problem, saveFlow, deleteFlow } = await import('../src/flows.js')
await store.load()

const project = join(tmp, 'project')
mkdirSync(project)
const fresh = () => store.create(project)
async function idle(conv) {
  for (let i = 0; i < 500 && isBusy(conv.id); i++) await new Promise(r => setTimeout(r, 20))
  assert.ok(!isBusy(conv.id), '没有在限定时间内结束')
}
async function ask(conv, body) { const t = await send(conv, body); await idle(conv); return t }
const council = (text, extra) => ({ mode: 'council', text, participants: ['claude', 'codex'], chair: 'claude', min: 1, max: 1, ...extra })
const of = (t, p, r = 0) => t.rounds[r].answers.find(a => a.provider === p)

test('多问：同一个问题发给几个 AI（同一家可以加两次），接着问各自接着原会话，也能单独问一个', async () => {
  const c = fresh()
  await ask(c, { mode: 'single', provider: 'codex', text: '之前的话题' })
  const t = await ask(c, { mode: 'multi', text: '哪个好', members: [{ provider: 'claude', model: 'sonnet' }, { provider: 'claude' }, { provider: 'codex' }, { provider: 'claude', model: 'nope' }] })
  assert.equal(t.status, 'done'); assert.equal(t.chair, undefined); assert.equal(t.merge, undefined)
  const [a, b, x] = t.rounds[0].answers
  assert.deepEqual(t.rounds[0].answers.map(s => s.status), ['done', 'done', 'done', 'done'])
  assert.match(a.text, /--model sonnet/); assert.doesNotMatch(b.text, /--model sonnet/); assert.equal(t.members[3].model, undefined, '不认识的模型不用')
  assert.match(a.text, /之前的话题/, '新会话带上之前的对话'); assert.match(x.text, /哪个好/)
  assert.equal(memberName(t, '2'), 'Claude 2'); assert.equal(memberName(t, '3'), 'GPT')
  // 一起追问：每个都接着自己的会话
  await act(c, t.id, { type: 'more', text: '再说说缺点' }); await idle(c)
  const r1 = t.rounds[1]
  assert.equal(r1.answers.length, 4); assert.ok(r1.answers.every(s => s.status === 'done'))
  assert.match(r1.answers[0].text, /--resume claude-session/); assert.doesNotMatch(r1.answers[0].text, /之前的话题/)
  // 单独问一个
  await act(c, t.id, { type: 'more', text: '只问你', member: '3' }); await idle(c)
  assert.equal(t.rounds[2].to, '3'); assert.deepEqual(t.rounds[2].answers.map(s => s.label), ['3']); assert.match(t.rounds[2].answers[0].text, /只问你/)
  await assert.rejects(act(c, t.id, { type: 'more', text: 'x', member: '9' }), /没有这个 AI/)
  await assert.rejects(act(c, t.id, { type: 'chat', text: 'x', member: '1' }), /不认识的操作/)
  // 之后单问别的，能看到这一组的问答
  const next = await ask(c, { mode: 'single', provider: 'claude', text: '总结一下' })
  assert.match(next.answers[0].text, /用户追问 GPT：只问你/)
  await assert.rejects(send(c, { mode: 'multi', text: 'x', members: [] }), /选 1 到 6 个 AI/)
})

test('多问：有一个没答成，重试只重跑它', async () => {
  const c = fresh()
  const t = await ask(c, { mode: 'multi', text: 'CLAUDE_FAIL 一下', members: [{ provider: 'claude' }, { provider: 'codex' }] })
  assert.deepEqual(t.rounds[0].answers.map(s => s.status), ['error', 'done']); assert.equal(t.status, 'done')
  const gpt = t.rounds[0].answers[1].text
  await act(c, t.id, { type: 'retry' }); await idle(c)
  assert.equal(t.rounds[0].answers[0].status, 'error'); assert.equal(t.rounds[0].answers[1].text, gpt, '答好的不重跑')
})

test('单问：第二次接着原会话', async () => {
  const c = fresh()
  const a = await ask(c, { mode: 'single', provider: 'codex', text: '你好' })
  assert.equal(a.status, 'done')
  const b = await ask(c, { mode: 'single', provider: 'codex', text: '继续' })
  assert.match(b.answers[0].text, /app-server resume/)
  assert.doesNotMatch(b.answers[0].text, /此前的对话/)
})

test('换一家接着问，会带上之前的对话', async () => {
  const c = fresh()
  await ask(c, { mode: 'single', provider: 'codex', text: '暗号是芒果' })
  const b = await ask(c, { mode: 'single', provider: 'claude', text: '暗号是什么' })
  assert.match(b.answers[0].text, /此前的对话[\s\S]*暗号是芒果[\s\S]*现在的问题/)
})

test('会商：各答各的，主持人看不到名字，也不接原会话', async () => {
  const c = fresh()
  const t = await ask(c, council('选甲还是乙'))
  assert.equal(t.status, 'done')
  assert.doesNotMatch(of(t, 'claude').text, /codex收到/)
  assert.doesNotMatch(of(t, 'codex').text, /claude收到/)
  const prompt = t.merge.result._prompt
  assert.match(prompt, /<专家 A>/); assert.match(prompt, /<专家 B>/)
  assert.doesNotMatch(prompt.replace(/(claude|codex)收到/g, ''), /Claude|GPT/)
  assert.equal(c.sessions.claude.id, 'claude-session')
})

test('会商：拍板后，结论带进下一次提问', async () => {
  const c = fresh()
  const t = await ask(c, council('选甲还是乙'))
  await act(c, t.id, { type: 'decide', index: 0, choice: '乙' })
  const n = await ask(c, { mode: 'single', provider: 'codex', text: '那怎么做' })
  assert.match(n.answers[0].text, /用户拍板：乙/)
})

test('会商：一家失败时说清楚，重试只补失败的', async () => {
  const c = fresh()
  const t = await ask(c, council('CODEX_FAIL'))
  assert.equal(of(t, 'codex').error, '模型不可用')
  assert.match(t.error, /只有一家/)
  assert.equal(t.merge.result, undefined)
})

test('会商：讲清楚了就停，但不少于最少轮数；观点互相交换', async () => {
  const t = await ask(fresh(), council('题目', { min: 2, max: 5 }))
  assert.equal(t.rounds.length, 2)
  assert.match(of(t, 'codex', 1).text, /app-server resume[\s\S]*第 2 轮[\s\S]*claude收到[\s\S]*重点回应：\n- 价格/)
  assert.match(of(t, 'claude', 1).text, /codex收到/)
  assert.match(t.merge.result._prompt, /讨论了 2 轮/)
  // 总结要看到每位专家每一轮说的，不能只有最后一轮
  assert.equal(t.merge.result._prompt.match(/【第 1 轮】/g).length, 2)
  assert.equal(t.merge.result._prompt.match(/【第 2 轮，最后的观点】/g).length, 2)
  assert.ok(!t.merge.result._args.includes('--resume'), '总结用全新会话')
})

test('会商：一直有争议就到最多轮数为止', async () => {
  const t = await ask(fresh(), council('ARGUE', { min: 2, max: 3 }))
  assert.equal(t.rounds.length, 3); assert.equal(t.rounds[2].check.result, undefined); assert.equal(t.status, 'done')
})

test('会商：先和主持人梳理，补充后再分发', async () => {
  const c = fresh()
  const t = await ask(c, council('芒果', { brief: true }))
  assert.equal(t.status, 'waiting'); assert.equal(t.rounds, undefined); assert.equal(t.brief.topic, '梳理:芒果')
  await act(c, t.id, { type: 'brief', text: '改成西瓜' }); await idle(c)
  assert.deepEqual(t.brief.messages.map(m => m.from), ['ai', 'user', 'ai']); assert.equal(t.brief.topic, '梳理:西瓜')
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.equal(t.status, 'done'); assert.match(of(t, 'codex').text, /主持人梳理后的议题：\n梳理:西瓜/)
})

test('会商：不用讨论的，主持人直接写好；接着改时带上这一版；也可以改成让大家讨论', async () => {
  const c = fresh()
  const t = await ask(c, council('WRITEIT 把刚才的整理成提示词', { brief: true }))
  assert.equal(t.status, 'done'); assert.equal(t.rounds, undefined); assert.equal(t.brief.topic, undefined)
  assert.equal(t.brief.answer, '# 成品\n写好的提示词')
  const next = await ask(c, { mode: 'single', provider: 'codex', text: '第一段再短一点' })
  assert.match(next.answers[0].text, /主持人直接写好了：\n# 成品\n写好的提示词/)
  const d = await ask(c, council('WRITEIT 再来一份', { brief: true }))
  await act(c, d.id, { type: 'discuss' }); await idle(c)
  assert.equal(d.status, 'done'); assert.ok(d.merge.result); assert.match(of(d, 'codex').text, /主持人先写了一版[\s\S]*写好的提示词/)
})

test('会商：主持人想拿去讨论时，用户可以让它直接写', async () => {
  const c = fresh()
  const t = await ask(c, council('芒果', { brief: true }))
  assert.equal(t.status, 'waiting')
  await act(c, t.id, { type: 'direct', text: '' }); await idle(c)
  assert.equal(t.status, 'done'); assert.equal(t.rounds, undefined); assert.match(t.brief.answer, /成品/)
  assert.equal(t.brief.messages[1].text, '不用讨论了，直接写给我'); assert.equal(t.brief.direct, undefined)
  await assert.rejects(act(c, t.id, { type: 'direct' }))
})

test('过程：思考、动作都留下，正式回答不重复；知道窗口用了多少', async () => {
  const t = await ask(fresh(), council('题目'))
  assert.deepEqual(of(t, 'claude').trace.map(x => [x.kind, x.text]), [['think', '先想一想'], ['do', '搜索 豆浆']])
  assert.deepEqual(of(t, 'claude').usage, { used: 50110, window: 200000 })
  assert.deepEqual(of(t, 'codex').trace.map(x => [x.kind, x.text]), [['think', '先比较价格'], ['say', '我先权衡一下'], ['do', '搜索 豆浆机']])
  assert.match(of(t, 'codex').text, /进度说明/)
})

test('过程：很长的话不截断，写完前也能完整复制', async () => {
  const t = await ask(fresh(), council('LONGSAY'))
  assert.equal(of(t, 'codex').trace.find(x => x.kind === 'say').text, '长'.repeat(20_000))
})

test('到 85% 自动压缩，并告诉用户', async () => {
  const t = await ask(fresh(), { mode: 'single', provider: 'claude', text: 'COMPACT' })
  assert.match(t.answers[0].text, /压缩线 85/); assert.match(t.answers[0].trace.find(x => x.kind === 'note').text, /自动压缩/)
  assert.equal(t.answers[0].usage.used, 900)
  assert.ok(codexArgs({}, undefined, 100000).includes('model_auto_compact_token_limit=85000'))
  // Codex 的窗口大小从它自己的会话记录里读
  const now = new Date(), two = n => String(n).padStart(2, '0')
  const id = now.getTime().toString(16).padStart(12, '0').replace(/(.{8})/, '$1-') + '-7abc-8abc-123456789abc'
  const dir = join(process.env.CODEX_HOME, 'sessions', String(now.getFullYear()), two(now.getMonth() + 1), two(now.getDate()))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `rollout-x-${id}.jsonl`), [{ type: 'compacted', payload: {} }, { type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { total_tokens: 7 }, model_context_window: 10 } } }].map(x => JSON.stringify(x)).join('\n'))
  assert.deepEqual(await sessionInfo(id), { compacted: 1, used: 7, window: 10 })
  assert.equal(await sessionInfo('nope'), null)
})

test('对话放不下时换到新对话，带上之前的内容接着做', async () => {
  const c = fresh()
  await ask(c, { mode: 'single', provider: 'claude', text: '暗号是芒果' })
  const t = await ask(c, { mode: 'single', provider: 'claude', text: 'FULL' })
  assert.equal(t.status, 'done'); assert.doesNotMatch(t.answers[0].text, /--resume/); assert.match(t.answers[0].text, /暗号是芒果/)
  assert.match(t.answers[0].trace[0].text, /新对话/)
})

test('会议：总结后可以同时单独追问几家，接各自的会话，带上结论', async () => {
  const c = fresh()
  const t = await ask(c, council('题目'))
  const label = p => t.members.find(m => m.provider === p).label
  const say = (p, text) => act(c, t.id, { type: 'chat', member: label(p), text })
  await say('claude', '为什么'); await say('codex', '多少钱')
  await assert.rejects(say('codex', '再问'), /还在回答/)
  await assert.rejects(send(c, { mode: 'single', provider: 'claude', text: 'x' }), /还在跑/)
  await idle(c)
  const [a] = t.chats[label('claude')], [b] = t.chats[label('codex')]
  assert.equal(a.status, 'done'); assert.match(a.text, /--resume[\s\S]*共识[\s\S]*为什么/); assert.match(b.text, /app-server resume[\s\S]*多少钱/)
  assert.equal(t.status, 'done')
  await say('codex', '第二问'); await idle(c)
  assert.doesNotMatch(t.chats[label('codex')][1].text, /共识/)
  const n = await ask(c, { mode: 'single', provider: 'claude', text: '下一个' })
  assert.match(n.answers[0].text, /单独追问 GPT：多少钱/)
})

const node = (id, extra) => ({ id, title: id, prompt: `做${id}`, provider: 'claude', x: 0, y: 0, ...extra })
const flow = (nodes, ...edges) => ({ name: '测试', nodes, edges: edges.map(([from, to]) => ({ from, to })) })
// 每个任务各开一个对话（用户或监工特意分开的）
const solo = f => ({ ...f, agents: f.nodes.map(n => ({ id: `ai-${n.id}`, provider: n.provider, model: n.model, effort: n.effort, x: 0, y: 0, split: 'parallel' })), nodes: f.nodes.map(n => ({ ...n, agent: `ai-${n.id}` })) })
let n = 0
async function runFlow(conv, f, text = '') {
  const id = `t${n++}`
  await saveFlow(id, f)
  return ask(conv, { mode: 'pipeline', pipeline: id, text })
}
const step = (t, id) => t.steps.find(s => s.id === id)

test('流水线：出图、重画、确认后图片交给下一个任务', async () => {
  const c = fresh()
  const t = await ask(c, { mode: 'pipeline', pipeline: 'image-to-design', text: '一只猫' })
  const img = step(t, 'image'), design = step(t, 'design')
  assert.equal(t.status, 'waiting'); assert.equal(img.status, 'waiting'); assert.equal(design.status, 'pending')
  const [first] = img.files
  await act(c, t.id, { type: 'revise', step: 'image', feedback: '换成狗' }); await idle(c)
  assert.match(img.text, /app-server resume[\s\S]*换成狗/)
  assert.equal(img.files.length, 1, '只拿这次新画的')
  assert.notEqual(img.files[0], first)
  assert.deepEqual(img.history[0].files, [first])
  await act(c, t.id, { type: 'approve', step: 'image' }); await idle(c)
  assert.ok(design.text.includes(img.files[0]), 'Claude 拿到的是确认过的图')
  assert.match(design.text, /mcp__figma/)
  await act(c, t.id, { type: 'approve', step: 'design' })
  assert.equal(t.status, 'done'); assert.ok(!isBusy(c.id))
})

test('流水线：分叉同时跑，汇合要等全部完成并拿到各家结果', async () => {
  const t = await runFlow(fresh(), flow(
    [node('起点'), node('左', { provider: 'codex' }), node('右'), node('汇合')],
    ['起点', '左'], ['起点', '右'], ['左', '汇合'], ['右', '汇合']), '总需求')
  assert.equal(t.status, 'done')
  const [a, l, r, z] = ['起点', '左', '右', '汇合'].map(id => step(t, id))
  assert.ok(l.startedAt >= a.endedAt && r.startedAt >= a.endedAt)
  assert.ok(l.startedAt < r.endedAt && r.startedAt < l.endedAt, '左右应该重叠')
  assert.ok(z.startedAt >= Math.max(l.endedAt, r.endedAt))
  // 左是 GPT 做的，结果要贴过来；右是同一个 Claude 对话里做的，不用再贴；整体需求这个对话里说过了
  assert.match(z.text, /对话里已经有的结果：「右」[\s\S]*来自="左"/); assert.doesNotMatch(z.text.split('来自="左"')[0], /整体需求：/); assert.doesNotMatch(z.text, /来自="右"/)
  assert.match(a.text, /整体需求：\n总需求/); assert.match(l.text, /整体需求：\n总需求/)
})

test('流水线：一个失败不影响别的分支，重试只补没完成的', async () => {
  const c = fresh()
  const t = await runFlow(c, flow([node('坏', { prompt: 'CLAUDE_FAIL' }), node('坏后'), node('好')], ['坏', '坏后']))
  assert.equal(t.status, 'error')
  assert.deepEqual(['坏', '坏后', '好'].map(id => step(t, id).status), ['error', 'pending', 'done'])
  const { endedAt } = step(t, '好')
  step(t, '坏').def.prompt = '好了'
  await act(c, t.id, { type: 'retry' }); await idle(c)
  assert.equal(t.status, 'done'); assert.equal(step(t, '好').endedAt, endedAt)
})

test('流水线：回头改前面的任务，后面的会重做', async () => {
  const c = fresh()
  const t = await runFlow(c, flow([node('甲'), node('乙', { provider: 'codex' }), node('无关')], ['甲', '乙']))
  const untouched = step(t, '无关').endedAt
  await act(c, t.id, { type: 'revise', step: '甲', feedback: '短一点' }); await idle(c)
  assert.equal(t.status, 'done')
  assert.match(step(t, '乙').text, /app-server resume[\s\S]*请重新做「乙」[\s\S]*旧版本作废[\s\S]*短一点/)
  assert.equal(step(t, '乙').history.length, 1); assert.equal(step(t, '无关').endedAt, untouched)
})

test('流水线：另一条分支还在跑时可以确认；停止后能接着跑', async () => {
  const c = fresh()
  await saveFlow('slow', solo(flow([node('快', { confirm: true }), node('快后'), node('慢', { prompt: 'SLOW' })], ['快', '快后'])))
  const t = await send(c, { mode: 'pipeline', pipeline: 'slow', text: '' })
  const until = async f => { for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(f()) }
  await until(() => step(t, '快').status === 'waiting')
  await act(c, t.id, { type: 'approve', step: '快' })
  await until(() => step(t, '快后').status === 'done')
  assert.equal(t.status, 'running')
  cancel(c.id); await idle(c)
  assert.equal(t.status, 'cancelled'); assert.equal(step(t, '慢').status, 'cancelled')
  step(t, '慢').def.prompt = '好'
  await act(c, t.id, { type: 'retry' }); await idle(c)
  assert.equal(t.status, 'done')
})

test('流水线：没出图算失败，修改意见在重试时还在', async () => {
  const c = fresh()
  const t = await runFlow(c, flow([node('图', { provider: 'codex', image: true, prompt: 'NO_IMAGE' })]))
  assert.match(step(t, '图').error, /没有生成图片/)
  await act(c, t.id, { type: 'revise', step: '图', feedback: 'CODEX_FAIL 意见' }); await idle(c)
  assert.equal(step(t, '图').feedback, 'CODEX_FAIL 意见')
})

test('流水线：改图时没画出新的，留着上一张等用户决定，后面的不往下走', async () => {
  const c = fresh()
  const t = await runFlow(c, flow([node('图', { provider: 'codex', image: true }), node('页')], ['图', '页']))
  const [old] = step(t, '图').files
  await act(c, t.id, { type: 'revise', step: '图', feedback: 'NO_IMAGE 改个名字' }); await idle(c)
  assert.equal(step(t, '图').status, 'waiting'); assert.deepEqual(step(t, '图').files, [old])
  assert.match(step(t, '图').text, /没有画出新图/); assert.equal(step(t, '页').status, 'pending')
  await act(c, t.id, { type: 'approve', step: '图' }); await idle(c)
  assert.equal(t.status, 'done')
})

test('流水线：没画新图，但交来的是电脑上已有的图，也收进结果', async () => {
  const c = fresh()
  const old = join(tmp, 'old-pic.png'); writeFileSync(old, 'png')
  const t = await runFlow(c, flow([node('图', { provider: 'codex', image: true, prompt: `NO_IMAGE 三个人物之前画好了：${old}` })]))
  assert.equal(step(t, '图').status, 'done'); assert.equal(step(t, '图').files.length, 1)
  assert.equal(step(t, '图').error, undefined)
})

test('用户后来改的要求一直有效：监工检查和重做都按它，不被检查意见覆盖', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('图'), node('稿')], ['图', '稿']), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  await act(c, t.id, { type: 'followup', text: 'REDOLAST 人物要分开画' }); await idle(c)
  assert.deepEqual(step(t, '稿').wants, ['插画照效果图画'])
  assert.equal(step(t, '稿').asks, undefined)
  // 用户自己再改一次：前面的要求还在，新的排在后面，下次干活都看得到
  await act(c, t.id, { type: 'revise', step: '稿', feedback: '三个人物各一张' }); await idle(c)
  assert.deepEqual(step(t, '稿').wants, ['插画照效果图画', '三个人物各一张'])
  assert.match(step(t, '稿').text, /三个人物各一张/)
})

test('用户换了任务要做的东西：任务简介换成新的，写回画布，之前的零碎要求作废', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('图'), node('稿', { prompt: '画整页效果图' })], ['图', '稿']), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  await act(c, t.id, { type: 'revise', step: '稿', feedback: '颜色深一点' }); await idle(c)
  assert.deepEqual(step(t, '稿').wants, ['颜色深一点'])
  await act(c, t.id, { type: 'followup', text: 'REDOLAST NEWTASK 不要整页了，人物分开画' }); await idle(c)
  assert.equal(step(t, '稿').def.prompt, '3 个人物分开画，每人一张')
  assert.equal(step(t, '稿').wants, undefined)
  assert.equal(step(t, '稿').history.at(-1).task, '画整页效果图')
  assert.ok(t.canvasAt)
  assert.equal((await getFlow(t.flowId)).nodes.find(n => n.id === '稿').prompt, '3 个人物分开画，每人一张')
  // 只是在原来基础上改：任务简介不变
  await act(c, t.id, { type: 'followup', text: 'REDOLAST 再亮一点' }); await idle(c)
  assert.equal(step(t, '稿').def.prompt, '3 个人物分开画，每人一张')
})

test('监工：先梳理需求，不合格打回重做，最后写总结', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('好'), node('差', { prompt: '做坏的' })], ['好', '差']), supervisor: 'claude' }, '芒果')
  assert.equal(t.status, 'waiting'); assert.equal(t.phase, 'brief'); assert.ok(t.steps.every(s => s.status === 'pending'))
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.equal(t.status, 'done')
  assert.match(step(t, '好').text, /整体需求：\n梳理:芒果/)
  assert.equal(step(t, '差').history.length, 1); assert.equal(step(t, '差').history[0].review.pass, false)
  assert.match(step(t, '差').text, /补上内容/); assert.equal(step(t, '差').review.pass, true)
  assert.equal(t.report.status, 'done'); assert.match(t.report.text, /打回次数="1"/)
})

test('监工：打回两次还不行，就停下来交给用户', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('难', { prompt: 'ALWAYSBAD' }), node('后')], ['难', '后']), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.equal(t.status, 'waiting'); assert.equal(step(t, '难').history.length, 2); assert.equal(step(t, '后').status, 'pending')
  await act(c, t.id, { type: 'approve', step: '难' }); await idle(c)
  assert.equal(t.status, 'done')
})

test('监工改流程：梳理完就把卡片摆到画布上连好线，开始时以画布为准；也可以撤回', async () => {
  const c = fresh()
  const two = { ...flow([node('图'), node('稿')], ['图', '稿']), supervisor: 'claude' }
  const t = await runFlow(c, two, 'ADDSTEP')
  assert.equal(t.status, 'waiting')
  const { plan } = t.brief
  assert.equal(plan.why, '需求里还要做网页')
  assert.deepEqual(plan.steps.map(s => [s.id, s.change]), [['图', 'changed'], ['稿', 'changed'], ['web', 'new']])
  assert.deepEqual(plan.steps[2].after, ['稿']); assert.deepEqual(plan.removed, [])
  assert.ok(plan.savedAt, '还没开始就摆到画布上了')
  const saved = await getFlow(t.flowId)
  assert.deepEqual(saved.nodes.map(n => n.id), ['图', '稿', 'web']); assert.equal(saved.nodes[0].prompt, '图，写得更清楚')
  assert.deepEqual(saved.edges, [{ from: '图', to: '稿' }, { from: '稿', to: 'web' }])
  assert.equal(saved.agents.length, 1, '同一家的任务都在一条队列里'); assert.ok(saved.nodes.every(n => n.agent === saved.agents[0].id))
  // 用户自己在画布上又改了：开始时按画布上的样子
  await saveFlow(t.flowId, { ...saved, nodes: saved.nodes.map(n => n.id === 'web' ? { ...n, title: '做成 HTML 页面' } : n) })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.equal(t.status, 'done'); assert.deepEqual(t.steps.map(s => s.title), ['图', '稿', '做成 HTML 页面'])
  assert.match(step(t, 'web').text, /把前面的结果做成网页/); assert.equal(plan.applied, true)

  // 撤回：画布换回监工改之前的样子，照原样开始；还能再改回来
  const keep = await runFlow(c, two, 'ADDSTEP')
  await act(c, keep.id, { type: 'plan', use: false })
  assert.deepEqual((await getFlow(keep.flowId)).nodes.map(n => n.id), ['图', '稿']); assert.equal(keep.brief.plan.off, true)
  await act(c, keep.id, { type: 'plan', use: true })
  assert.deepEqual((await getFlow(keep.flowId)).nodes.map(n => n.id), ['图', '稿', 'web']); assert.equal(keep.brief.plan.off, false)
  await act(c, keep.id, { type: 'plan', use: false })
  await act(c, keep.id, { type: 'approve' }); await idle(c)
  assert.deepEqual(keep.steps.map(s => s.id), ['图', '稿']); assert.equal(keep.brief.plan.applied, undefined)
})

test('每个任务的确认方式：监工确认、等我确认、不用确认', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('图', { check: 'none', prompt: 'ALWAYSBAD' }), node('稿', { check: 'me' }), node('尾')], ['图', '稿'], ['稿', '尾']), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.equal(step(t, '图').status, 'done'); assert.equal(step(t, '图').review, undefined, '不用确认就不检查')
  assert.equal(step(t, '稿').status, 'waiting'); assert.equal(step(t, '稿').review.pass, true)
  await act(c, t.id, { type: 'approve', step: '稿' }); await idle(c)
  assert.equal(step(t, '尾').status, 'done'); assert.equal(step(t, '尾').review.pass, true); assert.equal(t.status, 'done')
  // 旧数据只有 confirm，也认
  assert.equal((await getFlow(t.flowId)).nodes[1].check, 'me')
  await saveFlow('old', flow([node('旧', { confirm: true })]))
  assert.equal((await getFlow('old')).nodes[0].check, 'me')
  // 监工安排的任务也带确认方式
  const p = await runFlow(fresh(), { ...flow([node('图')]), supervisor: 'claude' }, 'ADDSTEP ASKME')
  assert.equal(p.brief.plan.flow.nodes.find(n => n.id === 'web').check, 'me')
})

test('监工改流程：给的流程用不了就不改，告诉用户原因', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('图')]), supervisor: 'claude' }, 'BADPLAN')
  assert.equal(t.brief.plan, undefined); assert.match(t.brief.planError, /做成网页/)
})

test('监工权限：自动批准就直接按新流程开始；每步等我就检查完停下来', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('图'), node('稿')], ['图', '稿']), supervisor: 'claude', approval: 'auto' }, 'ADDSTEP NOQ')
  await waitFor(() => t.status === 'done')
  assert.equal(t.status, 'done'); assert.equal(t.phase, 'run'); assert.deepEqual(t.steps.map(s => s.id), ['图', '稿', 'web'])
  // 有问题要问的，自动批准也先等用户回答
  const asks = await runFlow(fresh(), { ...flow([node('图')]), supervisor: 'claude', approval: 'auto' }, 'ADDSTEP')
  assert.equal(asks.status, 'waiting'); assert.equal(asks.phase, 'brief')

  const d = fresh()
  const s = await runFlow(d, { ...flow([node('图'), node('稿')], ['图', '稿']), supervisor: 'claude', approval: 'step' })
  await act(d, s.id, { type: 'approve' }); await idle(d)
  assert.equal(s.status, 'waiting'); assert.equal(step(s, '图').status, 'waiting'); assert.equal(step(s, '图').review.pass, true); assert.equal(step(s, '稿').status, 'pending')
  await act(d, s.id, { type: 'approve', step: '图' }); await idle(d)
  assert.equal(step(s, '稿').status, 'waiting')
})

test('跑完后对监工说哪里不对：只重做该重做的，确认过的前一步不动', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('图', { confirm: true }), node('稿')], ['图', '稿']), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.equal(step(t, '图').status, 'waiting')
  await act(c, t.id, { type: 'approve', step: '图' }); await idle(c)
  assert.equal(t.status, 'done'); assert.equal(step(t, '图').approved, true)
  const picture = step(t, '图').text
  // 只是问一句：什么都不重做
  await act(c, t.id, { type: 'followup', text: '图里的人物是谁画的？' }); await idle(c)
  assert.equal(t.status, 'done'); assert.equal(t.followups[0].message, '图没问题，你想改哪里？'); assert.equal(step(t, '稿').history, undefined)
  // 说后面没做好：只重做「稿」，接着它原来的会话改，「图」不动
  await act(c, t.id, { type: 'followup', text: 'REDOLAST 人物画得不对' }); await idle(c)
  assert.match(t.followups[1].message, /前面已确认/)
  assert.deepEqual(t.followups[1].redo.map(r => r.step), ['稿'])
  assert.equal(step(t, '图').text, picture); assert.equal(step(t, '图').history, undefined); assert.equal(step(t, '图').status, 'done')
  assert.equal(step(t, '稿').history.length, 1); assert.match(step(t, '稿').text, /插画照效果图画/)
  assert.equal(t.status, 'done'); assert.equal(t.report.status, 'done')
})

const waitFor = async f => { for (let i = 0; i < 300 && !f(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(f()) }
test('Chrome：每次操作都先问，同意才放行；别的越权请求直接拒绝', async () => {
  const c = fresh()
  const t = await send(c, { mode: 'single', provider: 'claude', text: 'x', browser: true })
  const [slot] = t.answers
  await waitFor(() => slot.asks?.length === 1)
  assert.deepEqual(slot.asks[0].steps, ['打开 https://example.com', '点击（AI 说明：点链接）'])
  const first = slot.asks[0].id
  await act(c, t.id, { type: 'answer', ask: first, yes: true })
  await waitFor(() => slot.asks?.length === 1 && slot.asks[0].id !== first)
  assert.deepEqual(slot.asks[0].steps, ['输入「你好」']); assert.equal(slot.asks[0].page, 'https://example.com')
  await assert.rejects(act(c, t.id, { type: 'answer', ask: first, yes: true }), /已经结束/)
  await assert.rejects(act(fresh(), t.id, { type: 'answer', ask: slot.asks[0].id, yes: true }), /没有这条/)
  await act(c, t.id, { type: 'answer', ask: slot.asks[0].id, yes: false }); await idle(c)
  assert.match(slot.text, /^allow deny deny \[/); assert.equal(slot.asks, undefined)
})

test('Chrome：同时只给一个任务用；等待同意时可以停止', async () => {
  const c = fresh()
  await saveFlow('chrome', solo(flow([node('a', { browser: true }), node('b', { browser: true })])))
  const t = await send(c, { mode: 'pipeline', pipeline: 'chrome', text: '' })
  await waitFor(() => t.steps.some(s => s.asks?.length))
  await new Promise(r => setTimeout(r, 150))
  assert.equal(t.steps.filter(s => s.asks?.length).length, 1)
  assert.match(t.steps.find(s => !s.asks?.length).progress, /等另一个任务/)
  cancel(c.id); await idle(c)
  assert.equal(t.status, 'cancelled')
  const d = fresh()
  const again = await send(d, { mode: 'single', provider: 'claude', text: 'x', browser: true })
  await waitFor(() => again.answers[0].asks?.length) // 停止后 Chrome 会还回来
  cancel(d.id); await idle(d)
})

test('Chrome：GPT 做不到每次先问，直接说明', async () => {
  await assert.rejects(send(fresh(), { mode: 'single', provider: 'codex', text: 'x', browser: true }), /请换成 Claude/)
  assert.match(problem(normalize(flow([node('a', { provider: 'codex', browser: true })]))), /要用 Chrome/)
  const args = claudeArgs({ access: 'read', browser: true })
  assert.match(args[args.indexOf('--settings') + 1], /navigate/); assert.ok(!claudeArgs({ access: 'read' }).includes('--chrome'))
})

test('流程画布：每个任务都能改项目文件夹，没有先后关系的同时跑', async () => {
  const t = await runFlow(fresh(), flow([node('写1'), node('写2', { provider: 'codex' })]))
  const [a, b] = t.steps
  assert.ok(a.startedAt < b.endedAt && b.startedAt < a.endedAt)
  assert.match(step(t, '写1').text, /acceptEdits/); assert.match(step(t, '写2').text, /workspace-write/)
  assert.match(step(t, '写1').text, /可能和你同时在做.*「写2」/)
})

test('流程画布：没选项目文件夹就自动新建一个，有监工的由监工起名，每次运行各用各的', async () => {
  const projects = join(tmp, 'projects')
  await saveFlow('auto', flow([node('a')]))
  const a = store.create(store.defaultCwd)
  await ask(a, { mode: 'pipeline', pipeline: 'auto', text: '画一只猫\n要橘色的' })
  assert.equal(a.cwd, join(projects, '画一只猫'))
  const b = store.create(store.defaultCwd)
  await ask(b, { mode: 'pipeline', pipeline: 'auto', text: '画一只猫' })
  assert.equal(b.cwd, join(projects, '画一只猫 2'))
  // 有监工：梳理完按它起的名字改名（去掉斜杠这类不能用的字符），选过文件夹的不动
  await saveFlow('named', { ...flow([node('a')]), supervisor: 'claude' })
  const c = store.create(store.defaultCwd)
  const t = await ask(c, { mode: 'pipeline', pipeline: 'named', text: '芒果' })
  assert.equal(t.phase, 'brief'); assert.equal(c.cwd, join(projects, '芒果 项目 画图'))
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.equal(c.cwd, join(projects, '芒果 项目 画图'))
  const d = fresh()
  await ask(d, { mode: 'pipeline', pipeline: 'named', text: '芒果' })
  assert.equal(d.cwd, project)
})

test('空画布：有监工就让它把任务排出来，没监工才提示', async () => {
  await saveFlow('empty', { ...flow([]), supervisor: 'claude' })
  const c = fresh()
  const t = await ask(c, { mode: 'pipeline', pipeline: 'empty', text: '重新设计首页' })
  assert.equal(t.status, 'waiting'); assert.equal(t.brief.planError, undefined)
  assert.deepEqual((await getFlow('empty')).nodes.map(n => n.id), ['draw', 'web'])
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.deepEqual(t.steps.map(s => s.status), ['done', 'done']); assert.equal(t.status, 'done')
  // 监工没排出任务：开始时说清楚，不会空跑
  await saveFlow('empty2', { ...flow([]), supervisor: 'claude' })
  const c2 = fresh()
  const t2 = await ask(c2, { mode: 'pipeline', pipeline: 'empty2', text: 'NOPLAN' })
  await assert.rejects(act(c2, t2.id, { type: 'approve' }), /让它把任务排出来/)
  assert.equal(t2.status, 'waiting')
  // 没有监工：提示可以放一个监工
  await saveFlow('empty3', flow([]))
  await assert.rejects(send(fresh(), { mode: 'pipeline', pipeline: 'empty3', text: 'x' }), /放一个监工/)
})

test('流程画布：补选项目文件夹', async () => {
  await saveFlow('nofolder', flow([node('a')]))
  const c = store.create(store.defaultCwd)
  c.sessions.claude = { id: 'old', seen: 1 }
  setFolder(c, project)
  assert.equal(c.cwd, project); assert.deepEqual(c.sessions, {})
  assert.throws(() => setFolder(c, tmp), /已经有项目文件夹/)
  const t = await ask(c, { mode: 'pipeline', pipeline: 'nofolder', text: '' })
  assert.equal(t.status, 'done')
})

test('改项目文件夹外面的文件：允许一次、这次会话都允许、拒绝', async () => {
  const outside = join(tmp, 'outside'), file = join(outside, 'a.txt')
  const answer = async (c, t, choice) => {
    await waitFor(() => t.steps.some(s => s.asks?.length))
    const s = t.steps.find(x => x.asks?.length), a = s.asks[0]
    assert.equal(a.folder, outside); assert.equal(a.path, file)
    assert.match(s.progress, /等你同意改项目文件夹外的文件/)
    await act(c, t.id, { type: 'answer', ask: a.id, choice })
  }
  // Claude：拒绝 → deny；允许一次 → allow，下次还要问
  const c = fresh()
  await saveFlow('outside', flow([node('a', { prompt: `OUTSIDE:${file}` })]))
  let t = await send(c, { mode: 'pipeline', pipeline: 'outside', text: '' })
  await answer(c, t, 'deny'); await idle(c)
  assert.match(step(t, 'a').text, /^deny /)
  t = await send(c, { mode: 'pipeline', pipeline: 'outside', text: '' })
  await answer(c, t, 'once'); await idle(c)
  assert.match(step(t, 'a').text, /^allow /)
  // 这次会话都允许：同一个对话里不再问，Claude 和 GPT 都算；换一个对话要重新问
  t = await send(c, { mode: 'pipeline', pipeline: 'outside', text: '' })
  await answer(c, t, 'session'); await idle(c)
  await saveFlow('outside2', flow([node('a', { prompt: `OUTSIDE:${file}` }), node('b', { provider: 'codex', prompt: `OUTSIDE:${file}` })]))
  t = await ask(c, { mode: 'pipeline', pipeline: 'outside2', text: '' })
  assert.match(step(t, 'a').text, /^allow /); assert.match(step(t, 'b').text, /outside:acceptForSession/)
  const d = fresh()
  t = await send(d, { mode: 'pipeline', pipeline: 'outside', text: '' })
  await answer(d, t, 'once'); await idle(d)
  // GPT：允许一次 → accept；拒绝 → decline；停止时当作拒绝
  await saveFlow('outside3', flow([node('b', { provider: 'codex', prompt: `OUTSIDE:${file}` })]))
  const e = fresh()
  t = await send(e, { mode: 'pipeline', pipeline: 'outside3', text: '' })
  await answer(e, t, 'once'); await idle(e)
  assert.match(step(t, 'b').text, /outside:accept$/)
  t = await send(e, { mode: 'pipeline', pipeline: 'outside3', text: '' })
  await answer(e, t, 'deny'); await idle(e)
  assert.match(step(t, 'b').text, /outside:decline/)
  // 项目文件夹里面的不用问
  await saveFlow('inside', flow([node('a', { prompt: `OUTSIDE:${join(project, 'b.txt')}` })]))
  t = await ask(fresh(), { mode: 'pipeline', pipeline: 'inside', text: '' })
  assert.match(step(t, 'a').text, /^allow /)
})

test('Codex 的 MCP：放行选中的，没配置的和能控制电脑的会拒绝', async () => {
  const t = await ask(fresh(), { mode: 'single', provider: 'codex', text: 'x', mcpServers: ['maxcut-ai'] })
  assert.match(t.answers[0].text, /mcp_servers\.maxcut-ai\.default_tools_approval_mode="approve"/)
  assert.doesNotMatch(t.answers[0].text, /maxcut-ai\.enabled=false/)
  // 没选的外接工具这次关掉；插件带来的（包括能控制电脑的）整个关掉，不能逐个关
  const none = await ask(fresh(), { mode: 'single', provider: 'codex', text: 'x' })
  assert.match(none.answers[0].text, /--disable plugins .*mcp_servers\.maxcut-ai\.enabled=false/)
  assert.doesNotMatch(none.answers[0].text, /cua_repl/)
  for (const s of ['cua_repl', 'nope']) {
    const bad = await ask(fresh(), { mode: 'single', provider: 'codex', text: 'x', mcpServers: [s] })
    assert.match(bad.error, /没有配置/)
  }
})

test('账号里的服务：Claude 查看直接放行，发送要先问，没选的一律拒绝', async () => {
  const c = fresh(), t = await send(c, { mode: 'single', provider: 'claude', text: 'x', mcpServers: ['claude_ai_Gmail', 'figma'] })
  const [slot] = t.answers
  await waitFor(() => slot.asks?.length === 1)
  assert.equal(slot.asks[0].app, 'Gmail')
  assert.deepEqual(slot.asks[0].steps, ['发送邮件', '收件人：["a@example.com"]', '主题：你好', '正文：正文内容'])
  await act(c, t.id, { type: 'answer', ask: slot.asks[0].id, yes: false }); await idle(c)
  assert.match(slot.text, /^allow deny deny deny \[/)
  const args = claudeArgs({ access: 'read', mcpServers: ['claude_ai_Gmail', 'figma'] })
  assert.doesNotMatch(args[args.indexOf('--allowedTools') + 1], /Gmail/); assert.match(args[args.indexOf('--allowedTools') + 1], /mcp__figma/)
  assert.ok(JSON.parse(args[args.indexOf('--settings') + 1]).permissions.ask.includes('mcp__claude_ai_Gmail')); assert.ok(!args.includes('--chrome'))
  for (const [s, tool, yes] of [['Gmail', 'get_thread', 1], ['Slack', 'slack_read_channel', 1], ['Notion', 'notion-search', 1], ['Slack', 'slack_send_message', 0], ['Gmail', 'create_draft', 0], ['X', 'get_or_create_page', 0], ['X', 'whatever', 0], ['X', 'reader', 0]]) assert.equal(onlyReads(`claude_ai_${s}`, tool), Boolean(yes), tool)
})

test('账号里的服务：GPT 默认全关，选中的只许查看', async () => {
  assert.ok(codexArgs({}).includes('apps._default.enabled=false'))
  const t = await ask(fresh(), { mode: 'single', provider: 'codex', text: 'APP_WRITE', mcpServers: ['app_connector_drive'] })
  assert.match(t.answers[0].text, /apps\.connector_drive\.enabled=true .*apps\.connector_drive\.default_tools_approval_mode="writes"/)
  assert.match(t.answers[0].warnings[0], /没有执行/)
  const bad = await ask(fresh(), { mode: 'single', provider: 'codex', text: 'x', mcpServers: ['app_connector_openai_x'] })
  assert.match(bad.error, /没有配置/)
})

test('外接工具列表：说清楚哪来的，哪个要重新登录', async () => {
  const c = await claude.detect()
  assert.deepEqual(c.mcpServers.map(m => [m.id, m.name, m.account, m.note]), [['claude_ai_Gmail', 'Gmail', true, '你的 Claude 账号'], ['figma', 'figma', false, 'mcp.figma.com'], ['maxcut-ai', 'maxcut-ai', false, '这台电脑上的「MaxCut」']])
  assert.deepEqual(c.needLogin, ['Slack'])
  assert.deepEqual((await codex.detect()).mcpServers.map(m => m.id), ['maxcut-ai', 'app_connector_drive'])
  assert.ok((await codex.detect({ fresh: true })).mcpServers.some(m => m.id === 'app_connector_gmail')) // 刚连上的，重新检查能看到
})

test('流程检查：说清楚哪个任务有什么问题', () => {
  const p = (...a) => problem(normalize(flow(...a)))
  assert.match(p([]), /还没有任务/)
  assert.match(p([node('a', { provider: null })]), /「a」还没有分配 AI/)
  assert.match(p([node('a', { prompt: ' ' })]), /还没写任务简介/)
  assert.match(p([node('a', { image: true })]), /Claude 不能出图/)
  assert.match(p([node('a'), node('b')], ['a', 'b'], ['b', 'a']), /一个圈/)
  assert.equal(p([node('a'), node('b')], ['a', 'b']), null)
})

test('流程保存：去掉坏数据；自带的流程可以改，也能还原', async () => {
  const f = normalize({ nodes: [node('a'), { id: '../x' }, node('b', { mcpServers: ['figma', 'a b;'] })], edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }, { from: 'a', to: 'zz' }, { from: 'a', to: 'a' }] })
  assert.equal(f.nodes.length, 2); assert.deepEqual(f.edges, [{ from: 'a', to: 'b' }]); assert.deepEqual(f.nodes[1].mcpServers, ['figma'])
  const before = await getFlow('image-to-design')
  await saveFlow('image-to-design', { ...before, name: '改过' })
  assert.equal((await getFlow('image-to-design')).name, '改过')
  await deleteFlow('image-to-design')
  assert.equal((await getFlow('image-to-design')).name, before.name)
  assert.equal(await saveFlow('../x', f), null)
})

test('取消会真的停下，之后可以重试', async () => {
  const c = fresh()
  const t = await send(c, { mode: 'single', provider: 'claude', text: 'SLOW' })
  await assert.rejects(send(c, { mode: 'single', provider: 'claude', text: '再来' }), /还在跑/)
  setTimeout(() => cancel(c.id), 200)
  await idle(c)
  assert.equal(t.status, 'cancelled')
})

test('错误和被拒的工具都会显示出来', async () => {
  const a = await ask(fresh(), { mode: 'single', provider: 'claude', text: 'CLAUDE_FAIL' })
  assert.equal(a.error, '额度用完了')
  const b = await ask(fresh(), { mode: 'single', provider: 'claude', text: 'DENY' })
  assert.match(b.answers[0].warnings[0], /Bash/)
})

test('权限参数：只读时不放行写入和命令', () => {
  const read = claudeArgs({ access: 'read', images: ['/a/b/c.png'] })
  assert.equal(read[read.indexOf('--tools') + 1], 'Read,Grep,Glob,WebSearch')
  assert.equal(read[read.indexOf('--add-dir') + 1], '/a/b')
  const none = claudeArgs({ access: 'none' })
  assert.equal(none[none.indexOf('--tools') + 1], '')
  const mcp = claudeArgs({ access: 'read', mcpServers: ['figma'] })
  assert.doesNotMatch(mcp[mcp.indexOf('--tools') + 1], /Edit|Write|Bash/); assert.ok(!mcp.includes('--strict-mcp-config'))
  assert.match(mcp[mcp.indexOf('--allowedTools') + 1], /mcp__figma/)
  assert.doesNotMatch(claudeArgs({ access: 'write' }).join(' '), /Bash/)
  assert.ok(codexArgs({}).includes('sandbox_mode="read-only"'))
})

const files = await import('../src/files.js')
const { execFileSync } = await import('node:child_process')
const put = (name, data) => { const p = join(tmp, name); writeFileSync(p, data); return p }
// 用系统自带的 zip 拼出最小的 Office 文件
function office(name, parts) {
  const dir = mkdtempSync(join(tmp, 'zip-'))
  for (const [f, xml] of Object.entries(parts)) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), xml) }
  execFileSync('zip', ['-qr', join(tmp, name), '.'], { cwd: dir })
  return join(tmp, name)
}
const textOf = async f => (await files.forPrompt([f])).text

test('附件：Word、Excel、PPT、中文编码都能变成文字', async () => {
  const word = await files.fromPath(office('计划.docx', { 'word/document.xml': '<w:p><w:r><w:t>预算 &lt;两万&gt;</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:t>房租</w:t></w:p></w:tc><w:tc><w:p><w:t>3800</w:t></w:p></w:tc></w:tr></w:tbl>', 'word/media/a.png': 'x' }))
  assert.match(await textOf(word), /预算 <两万>\n房租\t3800/); assert.match(word.note, /1 张图没有读/)
  const sheet = await files.fromPath(office('账.xlsx', {
    'xl/workbook.xml': '<sheets><sheet name="流水" r:id="r1"/></sheets>', 'xl/_rels/workbook.xml.rels': '<Relationship Id="r1" Target="worksheets/sheet1.xml"/>',
    'xl/sharedStrings.xml': '<sst><si><t>日期</t></si><si><r><t>备</t></r><r><t>注,1</t></r></si></sst>', 'xl/styles.xml': '<cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs>',
    'xl/worksheets/sheet1.xml': '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2" s="1"><v>46357</v></c><c r="B2" s="1"/><c r="C2"><f>1+1</f><v>2</v></c></row>' }))
  assert.match(await textOf(sheet), /工作表：流水】\n日期,,"备注,1"\n2026-12-01,,2/)
  const deck = await files.fromPath(office('稿.pptx', { 'ppt/slides/slide10.xml': '<a:p><a:t>最后</a:t></a:p>', 'ppt/slides/slide2.xml': '<a:p><a:t>先</a:t></a:p>' }))
  assert.match(await textOf(deck), /第 1 页】\n先[\s\S]*第 2 页】\n最后/)
  assert.equal(files.decodeText(Buffer.from([0xb6, 0xb9, 0xbd, 0xac])), '豆浆')
  assert.equal((await files.fromPath(put('a.bin', Buffer.from([1, 0, 2])))).kind, 'other')
  assert.match((await files.fromPath(put('坏.docx', '不是压缩包'))).note, /打不开/)
  assert.match((await files.fromPath(put('坏.png', '不是图片'))).note, /打不开/)
})

test('附件：路径的几种写法；放登录信息的地方不给', async () => {
  const p = put('我的 笔记.txt', '内容')
  for (const way of [p, p.replace(/ /g, '\\ '), `file://${encodeURI(p)}`]) assert.equal((await files.fromPath(way))?.name, '我的 笔记.txt')
  assert.equal(await files.fromPath('/no/such'), null); assert.equal(await files.fromPath('../package.json'), null)
  mkdirSync(join(tmp, '.ssh')); await assert.rejects(files.fromPath(put('.ssh/id', 'x')), /登录信息/)
  await assert.rejects(files.fromPath('~'), /范围太大/); await assert.rejects(files.load(['../../x']), /没有这个附件/)
  assert.equal((await files.fromPath(tmp)).kind, 'folder')
})

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
test('附件：会议里主持人和各家都看得到，只给一次；换一家还能打开', async () => {
  const c = fresh(), [doc, pic] = [await files.fromPath(put('说明.txt', '暗号蓝鲸')), await files.fromPath(put('图.png', PNG))]
  const t = await ask(c, { ...council('看看', { brief: true, min: 2, max: 2 }), files: [doc.id, pic.id] })
  const extra = await files.fromPath(put('补充.txt', '暗号红狐'))
  await act(c, t.id, { type: 'brief', text: '', files: [extra.id] }); await idle(c)
  assert.equal(t.brief.messages[1].files[0].name, '补充.txt')
  await act(c, t.id, { type: 'approve' }); await idle(c)
  for (const p of ['claude', 'codex']) {
    assert.match(of(t, p).text, /<附件 名称="说明.txt">\n暗号蓝鲸[\s\S]*暗号红狐/); assert.match(of(t, p).text, /原件\.png/)
    assert.doesNotMatch(of(t, p, 1).text.split('第 2 轮讨论')[0], /原件\.png/)
  }
  assert.match(of(t, 'codex').text, /--image=/)
  const n = await ask(c, { mode: 'single', provider: 'claude', text: '' , files: [pic.id] })
  assert.equal(n.text, '请看附件'); assert.match(n.answers[0].text, new RegExp(`--add-dir .*${doc.id}`)); assert.match(n.answers[0].text, /"deny":\["Edit\(\/\//)
})

test('附件：流水线每个任务都能看到，重做时只给新的', async () => {
  const c = fresh(), a = await files.fromPath(put('需求.txt', '暗号蓝鲸')), b = await files.fromPath(put('改.txt', '暗号红狐'))
  await saveFlow('att', flow([node('甲'), node('乙', { provider: 'codex' })], ['甲', '乙']))
  const t = await ask(c, { mode: 'pipeline', pipeline: 'att', text: '做', files: [a.id] })
  assert.match(step(t, '甲').text, /暗号蓝鲸/); assert.match(step(t, '乙').text, /暗号蓝鲸/)
  await act(c, t.id, { type: 'revise', step: '乙', feedback: '改', files: [b.id] }); await idle(c)
  assert.match(step(t, '乙').text, /暗号红狐/); assert.doesNotMatch(step(t, '乙').text, /暗号蓝鲸/)
})

after(() => { for (const c of store.list()) cancel(c.id) })

test('GPT 只接受 ChatGPT 登录，版本命令成功也不能替代登录', async () => {
  const { default: codex } = await import('../src/adapters/codex.js')
  try {
    for (const mode of ['offline', 'Logged in using an API key']) {
      process.env.FAKE_LOGIN = mode
      assert.equal((await codex.detect()).loggedIn, false)
      await assert.rejects(codex.run({ prompt: '你好' }), /ChatGPT/)
    }
  } finally { delete process.env.FAKE_LOGIN }
  assert.equal((await codex.detect()).subscription, true)
  assert.ok(codexArgs({ sessionId: 'x' }).includes('--ignore-user-config'))
  assert.ok(!codexArgs({ mcpServers: ['maxcut-ai'] }).includes('--ignore-user-config'))
})

test('GPT 固定 Astra 6.3，首次和续聊默认 Medium，允许五档选择', async () => {
  for (const request of [{}, { sessionId: 'old', mcpServers: ['maxcut-ai'] }]) {
    const args = codexArgs(request)
    assert.equal(args[args.indexOf('-m') + 1], 'gpt-6.3-astra')
    assert.ok(args.includes('model_reasoning_effort="medium"'))
  }
  for (const effort of ['medium', 'high', 'xhigh', 'max', 'ultra']) {
    assert.ok(codexArgs({ effort }).includes(`model_reasoning_effort="${effort}"`))
  }
  assert.throws(() => codexArgs({ params: { model: 'other' } }), /GPT-6.3-Astra/)
  await assert.rejects(send(fresh(), { mode: 'single', provider: 'codex', text: '测试', tune: { codex: { effort: 'low' } } }), /思考强度/)
  await assert.rejects(send(fresh(), { mode: 'single', provider: 'claude', text: '测试', tune: { claude: { model: 'gpt' } } }), /没有这个模型/)
  await assert.rejects(send(fresh(), { mode: 'single', provider: 'claude', text: '测试', tune: { nobody: {} } }), /不能选/)
  const c = fresh()
  const first = await ask(c, { mode: 'single', provider: 'codex', text: '测试' })
  assert.match(first.answers[0].text, /model_reasoning_effort="medium".* -m gpt-6\.3-astra effort=medium/)
  assert.match((await ask(fresh(), { mode: 'single', provider: 'claude', text: '测试' })).answers[0].text, /--model opus --effort medium/)
  const next = await ask(c, { mode: 'single', provider: 'codex', text: '继续', tune: { codex: { effort: 'max' } } })
  assert.match(next.answers[0].text, /app-server resume .*model_reasoning_effort="max"/)
})

test('会议和流水线用各家自己选的模型和强度', async () => {
  const t = await ask(fresh(), council('议题', { tune: { codex: { effort: 'xhigh' }, claude: { model: 'sonnet', effort: 'low' } } }))
  assert.match(of(t, 'codex').text, /model_reasoning_effort="xhigh"/)
  assert.match(of(t, 'claude').text, /--model sonnet --effort low/)
  assert.deepEqual([t.merge.model, t.merge.effort], t.merge.provider === 'claude' ? ['sonnet', 'low'] : ['gpt-6.3-astra', 'xhigh'])
  const c = fresh()
  const p = await ask(c, { mode: 'pipeline', pipeline: 'image-to-design', text: '画猫', tune: { codex: { effort: 'max' } } })
  assert.match(step(p, 'image').text, /model_reasoning_effort="max"/)
  await act(c, p.id, { type: 'revise', step: 'image', feedback: '画狗' }); await idle(c)
  assert.match(step(p, 'image').text, /app-server resume .*model_reasoning_effort="max"/)
})

test('画布上每个任务和监工可以自己选模型和强度，没选的跟着会议室', async () => {
  const node = (id, provider, more) => ({ id, title: id, provider, prompt: '写', x: 0, y: 0, ...more })
  const flow = normalize({ name: '选模型', supervisor: 'claude', supervisorTune: { model: 'haiku', effort: 'ultra' }, edges: [],
    nodes: [node('a', 'claude', { model: 'sonnet', effort: 'max' }), node('b', 'claude', { model: 'gpt-6.3-astra' }), node('c', null, { model: 'opus' })] })
  assert.deepEqual(flow.nodes.map(n => [n.model, n.effort]), [['sonnet', 'max'], [undefined, undefined], [undefined, undefined]])
  assert.deepEqual(flow.supervisorTune, { model: 'haiku', effort: undefined })
  flow.nodes.pop(); await saveFlow('tune-test', flow)
  const c = fresh(), t = await ask(c, { mode: 'pipeline', pipeline: 'tune-test', text: '做', tune: { claude: { model: 'fable', effort: 'medium' } } })
  assert.deepEqual([t.brief.model, t.brief.effort], ['haiku', 'medium'])
  await act(c, t.id, { type: 'approve' }); await idle(c)
  assert.match(step(t, 'a').text, /--model sonnet --effort max/); assert.match(step(t, 'b').text, /--model fable --effort medium/)
  assert.equal(t.report.model, 'haiku')
})

test('删除会话：记录、图片、附件副本一起删，别处还在用的附件留着，不会又写回来', async () => {
  const { existsSync, mkdirSync } = await import('node:fs')
  const up = id => join(store.DATA, 'uploads', id), only = crypto.randomUUID(), both = crypto.randomUUID()
  for (const id of [only, both]) mkdirSync(up(id), { recursive: true })
  const a = fresh(), b = fresh(), json = join(store.DATA, 'conversations', `${a.id}.json`)
  a.turns.push({ id: 'x', status: 'done', files: [{ id: only }, { id: both }] }); b.turns.push({ id: 'y', status: 'done', files: [{ id: both }] })
  mkdirSync(store.filesDir(a.id), { recursive: true }); store.changed(a); await store.flush(); assert.ok(existsSync(json))
  store.changed(a); await store.remove(a); store.changed(a); await new Promise(r => setTimeout(r, 200))
  assert.ok(!store.get(a.id) && !existsSync(json) && !existsSync(store.filesDir(a.id)) && !existsSync(up(only)))
  assert.ok(existsSync(up(both)) && store.get(b.id))
})

// ---------- 中途问用户 ----------

async function until(fn) { for (let i = 0; i < 300; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 20)) } assert.fail('等不到') }

test('中途提问：认得出格式，正文里提到的不算', () => {
  assert.deepEqual(questionsIn('先说一句\n<ask_user>{"questions":[{"question":"多大？","options":["大",3]}]}</ask_user>'), [{ question: '多大？', why: '', options: ['大'] }])
  assert.equal(questionsIn('<ask_user>写坏了</ask_user>')[0].question, '写坏了')
  assert.equal(questionsIn(`说明 <ask_user>{}</ask_user> ${'后面还有很多正文。'.repeat(20)}`), null)
  assert.equal(questionsIn('普通回答'), null)
})

test('中途提问：单问停下来等，填完接着原会话做', async () => {
  const c = fresh(), t = await send(c, { mode: 'single', provider: 'claude', text: 'NEEDASK 买豆浆机' }), slot = t.answers[0]
  const [a] = await until(() => slot.asks?.length && slot.asks)
  assert.equal(slot.status, 'running'); assert.equal(a.questions[0].question, '预算多少？'); assert.deepEqual(a.questions[0].options, ['500 元', '1000 元'])
  await assert.rejects(act(c, t.id, { type: 'answer', ask: a.id, answers: ['', ' '] }), /先填一下/)
  await act(c, t.id, { type: 'answer', ask: a.id, answers: ['500 元', ''] }); await idle(c)
  assert.equal(slot.status, 'done'); assert.match(slot.text, /--resume claude-session[\s\S]*预算多少？\n   500 元[\s\S]*几个人用？\n   （没有填）/)
  assert.ok(slot.trace.some(x => x.kind === 'note' && /你答：500 元/.test(x.text))); assert.equal(slot.asks, undefined)
  assert.deepEqual(t.asked, [{ question: '预算多少？', answer: '500 元' }])
  // 换一家接着问，也知道用户补充过什么
  const b = await ask(c, { mode: 'single', provider: 'codex', text: '继续' })
  assert.match(b.answers[0].text, /用户在过程中补充的信息】\n- 问：预算多少？\n  答：500 元/)
})

test('中途提问：可以跳过，可以取消，不会没完没了', async () => {
  const c = fresh(), t = await send(c, { mode: 'single', provider: 'claude', text: 'NEEDASK' }), slot = t.answers[0]
  const first = (await until(() => slot.asks?.length && slot.asks))[0].id
  await act(c, t.id, { type: 'answer', ask: first, answers: ['再问我'] })
  await until(() => slot.asks?.length && slot.asks[0].id !== first)
  cancel(c.id); await idle(c)
  assert.equal(t.status, 'cancelled')
  const k = fresh(), v = await send(k, { mode: 'single', provider: 'codex', text: 'GPTASK' })
  await act(k, v.id, { type: 'answer', ask: (await until(() => v.answers[0].asks?.length && v.answers[0].asks))[0].id, skip: true }); await idle(k)
  assert.equal(v.status, 'done'); assert.match(v.answers[0].text, /住在哪个城市？\n   （没有填）/); assert.equal(v.asked, undefined)
  // 一直问就停下来报错
  const d = fresh(), u = await send(d, { mode: 'single', provider: 'claude', text: 'NEEDASK' }), s = u.answers[0]
  let last
  for (let i = 0; i < 3; i++) { last = (await until(() => s.asks?.length && s.asks[0].id !== last && s.asks))[0].id; await act(d, u.id, { type: 'answer', ask: last, answers: ['再问我'] }) }
  await idle(d); assert.equal(u.status, 'error'); assert.match(u.error, /一直在提问/)
})

test('中途提问：会议里两家各问各的，后面的轮次和总结都知道', async () => {
  const c = fresh(), t = await send(c, council('NEEDASK GPTASK', { min: 2, max: 2 }))
  await until(() => t.rounds?.[0].answers.every(a => a.asks?.length))
  for (const a of t.rounds[0].answers) await act(c, t.id, { type: 'answer', ask: a.asks[0].id, answers: a.provider === 'codex' ? ['上海'] : ['800', '两个'] })
  // 第二轮里别人的话带着暗号，假的会再问一次，跳过就行
  for (let i = 0; i < 500 && isBusy(c.id); i++) { for (const a of t.rounds[1]?.answers ?? []) if (a.asks?.length) await act(c, t.id, { type: 'answer', ask: a.asks[0].id, skip: true }); await new Promise(r => setTimeout(r, 20)) }
  assert.equal(t.status, 'done')
  assert.match(t.merge.result._prompt, /答：上海/); assert.match(t.merge.result._prompt, /答：800/)
})

test('中途提问：流水线里后面的任务也知道答案', async () => {
  const c = fresh(), n = (id, provider, prompt) => ({ id, title: id, provider, prompt, x: 0, y: 0 })
  await saveFlow('asking', { name: '问', nodes: [n('a', 'claude', 'NEEDASK'), n('b', 'codex', '写')], edges: [{ from: 'a', to: 'b' }] })
  const t = await send(c, { mode: 'pipeline', pipeline: 'asking', text: '' }), [a, b] = t.steps
  const q = await until(() => a.asks?.length && a.asks[0])
  assert.equal(b.status, 'pending')
  await act(c, t.id, { type: 'answer', ask: q.id, answers: ['500 元'] }); await idle(c)
  assert.equal(t.status, 'done'); assert.match(b.text, /答：500 元/)
})

test('GPT 边写边出字；旧版 Codex 没有 app-server 时退回 exec', async () => {
  const calls = [], drafts = []
  const res = await codex.run({ prompt: '你好', onTrace: (kind, text, more) => calls.push([kind, text, more]) })
  assert.match(res.text, /^codex收到\[app-server start/)
  const says = calls.filter(([k, , more]) => k === 'say' && more)
  assert.ok(says.length > 5, '回答应该分很多次来')
  assert.equal(says.map(c => c[1]).join(''), '我先权衡一下' + res.text)
  assert.ok(calls.some(([k, , more]) => k === 'think' && more))
  // 固定格式：JSON 不进过程，交给 onDraft
  const sch = await codex.run({ prompt: 'x', schema: { type: 'object' }, onTrace: (k, t) => calls.push(['schema-' + k, t]), onDraft: d => drafts.push(d) })
  assert.match(sch.text, / schema /); assert.ok(drafts.length > 3); assert.equal(drafts.at(-1), sch.text)
  assert.ok(!calls.some(([k]) => k === 'schema-say'))
  // 后台里没人能点同意，要回绝，不能卡住
  assert.equal((await codex.run({ prompt: 'ELICIT' })).text, 'elicit:decline')
  process.env.FAKE_NO_SERVER = '1'
  try {
    const old = await codex.run({ prompt: '你好', onTrace: (kind, text) => calls.push(['old-' + kind, text]) })
    assert.match(old.text, /^codex收到\[exec /); assert.ok(calls.some(c => c[0] === 'old-say'))
  } finally { delete process.env.FAKE_NO_SERVER }
})

test('总结和梳理边写边显示：从没写完的 JSON 里取出已经写好的文字', async () => {
  assert.equal(draftOf('{"summary": "第一段\\n\\n第二', 'summary'), '第一段\n\n第二')
  assert.equal(draftOf('{"summary":"引号\\"和\\u4e2d\\u4e', 'summary'), '引号"和中')
  assert.equal(draftOf('{"summary":"写完了", "consensus": ["x', 'summary'), '写完了')
  assert.equal(draftOf('{"summary":"半个转义\\', 'summary'), '半个转义')
  assert.equal(draftOf('{"consensus": [', 'summary'), '')
  const drafts = []
  const res = await claude.run({ prompt: 'LONGSUM', schema: MERGE_SCHEMA, onDraft: d => drafts.push(draftOf(d, 'summary')) })
  assert.equal(drafts.at(-1), res.data.summary); assert.ok(drafts.filter(Boolean).length > 3)
  // 开会时主持人写总结的过程会记在 merge.draft 上，写完清掉
  process.env.FAKE_SLOW = '1'
  const c = fresh(), seen = new Set()
  try {
    const t = await send(c, council('LONGSUM'))
    while (isBusy(c.id)) { if (t.merge.draft) seen.add(t.merge.draft); await new Promise(r => setTimeout(r, 5)) }
    await idle(c)
    assert.ok(seen.size > 1, '应该看到写到一半的总结'); assert.equal(t.merge.draft, undefined)
    assert.match(t.merge.result.summary, /第一段[\s\S]*"小"/)
  } finally { delete process.env.FAKE_SLOW }
})

test('回应分歧后再讨论一轮：专家看到用户的话，主持人按它重新总结，旧总结留着', async () => {
  const c = fresh(), t = await ask(c, council('题目'))
  assert.equal(t.status, 'done'); assert.equal(t.merge.result.disagreements.length, 1)
  await assert.rejects(act(c, t.id, { type: 'rethink' }), /先在上面选一个/)
  await act(c, t.id, { type: 'chat', member: t.members[0].label, text: '追问一句' }); await idle(c)
  // 没点「就这么定」、只写在框里的也算
  await act(c, t.id, { type: 'rethink', drafts: { 0: '其实我是想给社媒找新方向' } }); await idle(c)
  assert.equal(t.status, 'done'); assert.equal(t.rounds.length, 2); assert.ok(t.rounds[1].rethink)
  assert.equal(t.rounds[0].check.result, undefined, '已经有下一轮了，不用再判断要不要继续')
  for (const p of ['claude', 'codex']) assert.match(of(t, p, 1).text, /<上一版总结>[\s\S]*差不多[\s\S]*选哪个[\s\S]*其实我是想给社媒找新方向/)
  assert.match(t.merge.result._prompt, /用户看了讨论总结之后的回应[\s\S]*其实我是想给社媒找新方向/)
  assert.match(t.merge.result._prompt, /新的总结必须按它来写/)
  assert.deepEqual(t.feedback.map(f => [f.summary, f.items[0].choice]), [['差不多', '其实我是想给社媒找新方向']])
  assert.deepEqual(t.decisions, {})
  assert.equal(t.chats[t.members[0].label][0].round, 1)
  // 之后接着问，也知道用户的回应
  const next = await ask(c, { mode: 'single', provider: 'claude', text: '然后呢' })
  assert.match(next.answers[0].text, /其实我是想给社媒找新方向/)
})

test('监工可在运行后增补流程，坏方案不写入、不派发', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('稿')]), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  await act(c, t.id, { type: 'followup', text: 'ADDSTEP' }); await idle(c)
  assert.equal(step(t, 'web')?.status, 'done')
  assert.deepEqual((await getFlow(t.flowId)).edges, [{ from: '稿', to: 'web' }])
  const saved = await getFlow(t.flowId)
  await act(c, t.id, { type: 'followup', text: 'BADPLAN' }); await idle(c)
  assert.equal(t.followups.at(-1).status, 'error')
  assert.deepEqual(await getFlow(t.flowId), saved)
  assert.equal(step(t, 'web').history, undefined)
})

test('跳过中间等待的任务，保留已确认的图，重连并启动设计稿', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...flow([node('图', { confirm: true }), node('人物', { confirm: true }), node('稿')], ['图','人物'], ['人物','稿']), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  await act(c, t.id, { type: 'approve', step: '图' }); await idle(c)
  const pic = step(t, '图').text
  await act(c, t.id, { type: 'skipStep', step: '人物' }); await idle(c)
  assert.equal(step(t, '图').approved, true)
  assert.equal(step(t, '图').text, pic)
  assert.equal(step(t, '人物'), undefined)
  assert.equal(step(t, '稿').status, 'done')
  assert.deepEqual(t.edges, [{ from: '图', to: '稿' }])
  assert.deepEqual((await getFlow(t.flowId)).edges, t.edges)
})

async function traceThreads(run) {
  const path = join(tmp, 'threads-' + crypto.randomUUID())
  process.env.FAKE_THREADS = path
  try {
    await run(() => readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line)))
  } finally { delete process.env.FAKE_THREADS }
}

test('Codex 最近：主持检查和总结用临时会话，会议专家和之后的单问共用主会话', async () => {
  await traceThreads(async events => {
    const c = fresh()
    const t = await ask(c, council('讨论计划', { chair: 'codex', min: 2, max: 2 }))
    assert.equal(t.status, 'done')
    const id = c.sessions.codex.id
    await ask(c, { mode: 'single', provider: 'codex', text: '接着讨论' })
    const log = events()
    assert.equal(log.filter(e => e.ephemeral).length, 2)
    assert.deepEqual(log.filter(e => e.method === 'thread/start' && !e.ephemeral).map(e => e.threadId), [id])
    assert.deepEqual(log.filter(e => e.method === 'thread/resume').map(e => e.threadId), [id, id])
    assert.equal(log.find(e => e.method === 'thread/name/set').name, 'Roundtable · 讨论计划')
    assert.equal(log.filter(e => e.method === 'thread/archive').length, 0)
    assert.ok(codexArgs({ ephemeral: true }).includes('--ephemeral'))
  })
})

test('Codex 最近：并行任务只保留一个主会话，后台改图恢复同一个 ID 并再次归档', async () => {
  await traceThreads(async events => {
    const c = fresh()
    const t = await runFlow(c, solo(flow(['甲', '乙'].map(id => node(id, { provider: 'codex', image: true, check: 'me' })))))
    assert.equal(t.status, 'waiting')
    const [id] = c.recent.codex.background
    assert.ok(id && id !== c.recent.codex.primary)
    const bg = t.steps.find(s => s.sessionId === id)
    const first = bg.files[0]
    c.recent.codex = JSON.parse(JSON.stringify(c.recent.codex))
    await act(c, t.id, { type: 'revise', step: bg.id, feedback: '换个颜色' }); await idle(c)
    assert.equal(bg.sessionId, id)
    assert.notEqual(bg.files[0], first)
    assert.equal(bg.files.length, 1)
    assert.match(bg.text, /在上一张图的基础上改/)
    assert.deepEqual(events().filter(e => e.threadId === id).map(e => e.method),
      ['thread/start', 'thread/archive', 'thread/unarchive', 'thread/resume', 'thread/archive'])
    assert.deepEqual(events().filter(e => e.threadId === c.recent.codex.primary).map(e => e.method), ['thread/start', 'thread/name/set'])
  })
})

test('Codex 最近：旧会话不改名、不归档，归档失败也不重跑或丢掉结果', async () => {
  await traceThreads(async events => {
    const c = fresh()
    c.sessions.codex = { id: 'existing-thread', seen: 0 }
    await ask(c, { mode: 'single', provider: 'codex', text: '原来的问题' })
    process.env.FAKE_ARCHIVE_ERROR = '1'
    try {
      const t = await runFlow(c, flow([node('x', { provider: 'codex' })]))
      assert.equal(t.status, 'done')
      assert.match(t.steps[0].warnings[0], /未能归档/)
      assert.deepEqual(events().map(e => e.method), ['thread/resume', 'thread/start', 'thread/archive'])
      assert.deepEqual(events().filter(e => e.threadId === 'existing-thread').map(e => e.method), ['thread/resume'])
    } finally { delete process.env.FAKE_ARCHIVE_ERROR }
  })
})

test('Codex 最近：开会前的梳理能接着聊，主持人的开场白不占主会话', async () => {
  await traceThreads(async events => {
    const c = fresh()
    const t = await ask(c, council('选甲还是乙', { chair: 'codex', brief: true }))
    const id = t.brief.sessionId
    assert.equal(c.recent.codex.primary, undefined)
    await act(c, t.id, { type: 'brief', text: '补充背景' }); await idle(c)
    await act(c, t.id, { type: 'approve' }); await idle(c)
    assert.equal(t.status, 'done')
    assert.notEqual(c.sessions.codex.id, id)
    assert.equal(c.recent.codex.primary, c.sessions.codex.id)
    assert.deepEqual(events().filter(e => e.threadId === id).map(e => e.method),
      ['thread/start', 'thread/archive', 'thread/unarchive', 'thread/resume', 'thread/archive'])
  })
})

test('Codex 最近：验收、总结和监工答疑不留新条目', async () => {
  await traceThreads(async events => {
    const c = fresh()
    const t = await runFlow(c, { ...flow([node('稿')]), supervisor: 'codex' })
    await act(c, t.id, { type: 'approve' }); await idle(c)
    assert.equal(t.status, 'done')
    await act(c, t.id, { type: 'followup', text: '做完了吗？' }); await idle(c)
    assert.equal(t.followups.at(-1).message, '答复')
    assert.deepEqual(events().filter(e => e.method === 'thread/start').map(e => e.ephemeral), [false, true, true, true])
  })
})

test('流程画布：旧记录保持原样，打开新目录只更换旧项目路径', async () => {
  const { openWorkspace, workspaceFlow } = await import('../src/workspaces.js')
  const old = fresh()
  const legacy = 'legacy-flow'
  old.turns.push({ mode: 'pipeline', flowId: 'different' }, { mode: 'pipeline', flowId: legacy })
  await saveFlow(legacy, flow([node('文件', { prompt: '读 /outside/in.png，写 ' + project + '/a.png，副本到 ' + project + '，保留 ' + project + '-old' })]))
  const [a,b] = await Promise.all([openWorkspace(legacy), openWorkspace(legacy)])
  assert.equal(a.id, b.id)
  assert.notEqual(a.id, old.id)
  assert.notEqual(a.cwd, old.cwd)
  assert.deepEqual(a.sessions, {})
  assert.equal(a.turns.length, 0)
  assert.equal((await openWorkspace(legacy, { conversationId: old.id })).id, old.id)
  assert.equal((await workspaceFlow(a, legacy)).nodes[0].prompt, '读 /outside/in.png，写 ' + a.cwd + '/a.png，副本到 ' + a.cwd + '，保留 ' + project + '-old')
  assert.equal((await workspaceFlow(old, legacy)).nodes[0].prompt, (await getFlow(legacy)).nodes[0].prompt)
  assert.equal(old.turns.length, 2)
})

test('流程画布：新运行保持画布，项目里有独立图片副本，不能接其他流程的会话', async () => {
  const { openWorkspace } = await import('../src/workspaces.js')
  await saveFlow('sep', flow([node('出图', { provider: 'codex', image: true })]))
  const first = await openWorkspace('sep')
  const t = await ask(first, { mode: 'pipeline', pipeline: 'sep', text: '测试出图' })
  assert.equal(t.status, 'done')
  const file = '出图-' + t.steps[0].files[0].slice(0, 8) + '.png'
  assert.equal(readFileSync(join(first.cwd, file), 'utf8'), 'png')
  const second = await openWorkspace('sep', { fresh: true })
  assert.notEqual(first.cwd, second.cwd)
  assert.equal(second.turns.length, 0)
  assert.equal(second.recent, undefined)
  assert.throws(() => readFileSync(join(second.cwd, file)))
  assert.equal((await getFlow('sep')).nodes.length, 1)
  await assert.rejects(send(first, { mode: 'pipeline', pipeline: 'legacy-flow' }), /自己的对话/)
  await assert.rejects(send(first, { mode: 'single', provider: 'claude', text: '其他' }), /自己的对话/)
})

test('Antigravity：固定 Neon、思考强度从 Medium 开始，支持续聊和结构化输出', async () => {
  assert.deepEqual(Object.keys(antigravity.capabilities.reasoning.models), ['gemini-4-neon'])
  assert.deepEqual(Object.keys(antigravity.capabilities.reasoning.efforts), ['medium', 'high', 'xhigh'])
  assert.equal(antigravity.capabilities.reasoning.defaultEffort, 'medium')
  assert.throws(() => agyArgs({ effort: 'low' }), /不支持的思考强度/)
  assert.throws(() => agyArgs({ params: { model: 'gemini-4-carbon' } }), /Gemini 4 Neon/)
  assert.ok(agyArgs({ effort: 'xhigh', access: 'write' }, 'hi').includes('--mode'))

  const info = await antigravity.detect()
  assert.equal(info.found, true)
  assert.equal(info.loggedIn, true)
  assert.equal(info.version, '1.6.1')

  const c = fresh()
  const a = await ask(c, { mode: 'single', provider: 'antigravity', text: '你好', tune: { antigravity: { effort: 'high' } } })
  assert.equal(a.status, 'done')
  assert.match(a.answers[0].text, /agy收到\[gemini-4-neon high new\]/)
  assert.deepEqual(a.answers[0].trace.map(x => [x.kind, x.text]), [['think', '先分析问题'], ['do', '搜索 neon']])

  const b = await ask(c, { mode: 'single', provider: 'antigravity', text: '继续' })
  assert.match(b.answers[0].text, /agy收到\[gemini-4-neon medium resume\]/)

  const structured = await antigravity.run({ prompt: '给我 JSON', cwd: project, schema: { type: 'object', properties: { answer: { type: 'string' } } } })
  assert.deepEqual(structured.data, { answer: 'ok' })
})

test('Antigravity：工具没得到允许、回答是空的，自动接着答一次，还是空的就报错', async () => {
  const notes = []
  const res = await antigravity.run({ prompt: 'AGY_EMPTY', cwd: project, effort: 'high', onTrace: (kind, text) => kind === 'note' && notes.push(text) })
  assert.match(res.text, /agy收到\[gemini-4-neon high resume\] 刚才有个工具没有得到允许/)
  assert.match(res.text, /只允许查看和回答/)
  assert.equal(notes.length, 1)

  const a = await ask(fresh(), { mode: 'single', provider: 'antigravity', text: 'AGY_EMPTY_ALWAYS' })
  assert.equal(a.answers[0].status, 'error')
  assert.match(a.answers[0].error, /没有给出回答/)
})

// ---------- 队列：一个 AI 一个对话 ----------

test('队列：同一个 AI 的任务共用一个对话，一个一个做；不同的 AI 同时做', async () => {
  const t = await runFlow(fresh(), flow([node('一', { provider: 'codex' }), node('二', { provider: 'codex' }), node('三', { provider: 'codex' }), node('别家')]), '总需求')
  assert.equal(t.status, 'done'); assert.equal(t.agents.length, 2)
  const [a, b, c, other] = ['一', '二', '三', '别家'].map(id => step(t, id))
  assert.ok(b.startedAt >= a.endedAt && c.startedAt >= b.endedAt, '同一条队列不能同时做')
  assert.ok(other.startedAt < a.endedAt, '另一家不用等')
  assert.equal(new Set([a, b, c].map(s => s.sessionId)).size, 1)
  assert.match(a.text, /app-server start/); assert.match(b.text, /app-server resume[\s\S]*接着做下一个任务：「二」/)
  assert.doesNotMatch(b.text, /总需求|可能和你同时在做.*「一」/); assert.match(b.text, /可能和你同时在做.*「别家」/)
})

test('队列：轮到的还在等别人，先做下一个能做的', async () => {
  const c = fresh()
  const t = await runFlow(c, flow([node('图', { provider: 'codex', check: 'me' }), node('稿'), node('邮件')], ['图', '稿']))
  assert.equal(t.status, 'waiting')
  assert.deepEqual(['图', '稿', '邮件'].map(id => step(t, id).status), ['waiting', 'pending', 'done'])
  await act(c, t.id, { type: 'approve', step: '图' }); await idle(c)
  assert.equal(t.status, 'done'); assert.match(step(t, '稿').text, /--resume claude-session[\s\S]*来自="图"/)
})

test('队列：回头改前面的任务，说清楚改哪一个；受影响的在原对话里重做', async () => {
  const c = fresh()
  const t = await runFlow(c, flow([node('甲', { provider: 'codex' }), node('乙', { provider: 'codex' }), node('丙', { provider: 'codex' })], ['甲', '乙']))
  const id = step(t, '甲').sessionId
  await act(c, t.id, { type: 'revise', step: '甲', feedback: '短一点' }); await idle(c)
  assert.match(step(t, '甲').text, /app-server resume[\s\S]*回到你前面做的任务「甲」[\s\S]*短一点/)
  assert.match(step(t, '乙').text, /请重新做「乙」[\s\S]*已经有的结果：「甲」/)
  assert.equal(step(t, '丙').history, undefined); assert.ok(t.steps.every(s => s.sessionId === id))
  // 刚做完的接着改，不用绕
  await act(c, t.id, { type: 'revise', step: '乙', feedback: '再长一点' }); await idle(c)
  assert.match(step(t, '乙').text, /刚才的结果需要修改/)
})

test('队列：接着画第二张是新图；返工才在原图上改，隔了别的任务就把原图带上', async () => {
  const c = fresh(), pic = id => node(id, { provider: 'codex', image: true })
  const t = await runFlow(c, flow([pic('海报'), pic('图标')]))
  const [a, b] = [step(t, '海报'), step(t, '图标')], first = a.files[0]
  assert.equal(a.sessionId, b.sessionId); assert.deepEqual([a.files.length, b.files.length], [1, 1]); assert.notEqual(a.files[0], b.files[0])
  assert.doesNotMatch(b.text, /在上一张图的基础上改/)
  await act(c, t.id, { type: 'revise', step: '海报', feedback: '换蓝色' }); await idle(c)
  assert.match(a.text, /在上一张图的基础上改/); assert.match(a.text, /要改的是附图这一张/); assert.ok(a.text.includes(first))
})

test('队列：对话放不下了就换新的，交代做过什么', async () => {
  const c = fresh()
  const t = await runFlow(c, flow([node('前'), node('后', { prompt: 'FULL 接着做' })]), '总需求')
  assert.equal(t.status, 'done')
  assert.doesNotMatch(step(t, '后').text, /--resume/); assert.match(step(t, '后').text, /做过的 名称="前"[\s\S]*整体需求：\n总需求/)
  assert.ok(step(t, '后').trace.some(x => x.text.includes('换到新对话')))
})

test('队列：跑着的时候也能加任务，排在最后，画布上也有', async () => {
  const c = fresh()
  await saveFlow('add', flow([node('一', { check: 'me' }), node('图', { provider: 'codex' })]))
  const t = await ask(c, { mode: 'pipeline', pipeline: 'add', text: '' })
  const agent = step(t, '一').def.agent
  await act(c, t.id, { type: 'enqueue', agent, text: '再写一封邮件\n语气轻松' }); await idle(c)
  const added = t.steps.at(-1)
  assert.equal(added.title, '再写一封邮件'); assert.equal(added.status, 'pending', '排在等确认的后面')
  await act(c, t.id, { type: 'approve', step: '一' }); await idle(c)
  assert.equal(added.status, 'done'); assert.match(added.text, /--resume[\s\S]*语气轻松/)
  const saved = await getFlow('add')
  assert.equal(saved.nodes.at(-1).id, added.id); assert.equal(saved.nodes.at(-1).agent, agent); assert.ok(t.canvasAt)
  await assert.rejects(act(c, t.id, { type: 'enqueue', agent: 'nope', text: 'x' }), /没有这个 AI/)
  await assert.rejects(act(c, t.id, { type: 'enqueue', agent, text: ' ' }), /写一下要做什么/)
})

test('队列：重新开始一轮，每个 AI 都是新对话', async () => {
  const c = fresh()
  await runFlow(c, flow([node('一'), node('二')]))
  const t = await ask(c, { mode: 'pipeline', pipeline: `t${n - 1}`, text: '' })
  assert.doesNotMatch(step(t, '一').text, /--resume/); assert.match(step(t, '二').text, /--resume/)
})

test('旧流程：同一家、同模型、同强度的任务归到一条队列，按原来的位置排先后', () => {
  const f = normalize({ name: '旧', edges: [{ from: 'b', to: 'c' }], nodes: [node('c', { x: 800 }), node('a', { provider: 'codex' }), node('b', { x: 400 }), node('d', { x: 900, effort: 'high' }), node('e', { x: 950, provider: null }), node('f', { x: 960, provider: null })] })
  assert.deepEqual(f.nodes.map(n => n.id), ['a', 'b', 'c', 'd', 'e', 'f'])
  assert.deepEqual(f.agents.map(a => [a.provider, f.nodes.filter(n => n.agent === a.id).map(n => n.id).join()]), [['codex', 'a'], ['claude', 'b,c'], ['claude', 'd'], [null, 'e'], [null, 'f']])
  assert.deepEqual(normalize(f), f, '再存一次不变')
  assert.equal(normalize({ ...f, agents: f.agents.map(a => ({ ...a, provider: 'codex' })) }).nodes[1].provider, 'codex', '谁来做跟着 AI 走')
})

test('旧的运行记录：没有队列，照原来的方式返工；让监工改时接上最近的会话', async () => {
  const c = fresh()
  const t = await runFlow(c, { ...solo(flow([node('图'), node('稿')], ['图', '稿'])), supervisor: 'claude' })
  await act(c, t.id, { type: 'approve' }); await idle(c)
  delete t.agents
  for (const s of t.steps) for (const k of ['agent', 'rev']) { delete s[k]; delete s.def[k] }
  await act(c, t.id, { type: 'revise', step: '稿', feedback: '改改' }); await idle(c)
  assert.equal(t.status, 'done'); assert.match(step(t, '稿').text, /--resume claude-session[\s\S]*刚才的结果需要修改/)
  await act(c, t.id, { type: 'followup', text: 'REDOLAST 再亮一点' }); await idle(c)
  assert.equal(t.status, 'done'); assert.ok(t.agents.length); assert.match(step(t, '稿').text, /--resume claude-session/)
})

test('监工分任务：没说原因的第二个对话并回去；要独立审查的可以另开', async () => {
  const one = await runFlow(fresh(), { ...flow([node('图')]), supervisor: 'claude' }, 'ADDSTEP MOREAI')
  assert.equal(one.brief.plan.flow.agents.length, 1); assert.equal(one.brief.plan.agents.length, 1)
  assert.ok(one.brief.plan.flow.nodes.every(x => x.agent === one.brief.plan.flow.agents[0].id))
  const c = fresh()
  const two = await runFlow(c, { ...flow([node('图')]), supervisor: 'claude' }, 'ADDSTEP REVIEWER')
  assert.deepEqual(two.brief.plan.agents.map(a => a.why), [undefined, '检查的人不能是做的人'])
  await act(c, two.id, { type: 'approve' }); await idle(c)
  assert.equal(two.status, 'done'); assert.doesNotMatch(step(two, 'web').text, /--resume/); assert.match(step(two, 'web').text, /来自="图"/)
})
