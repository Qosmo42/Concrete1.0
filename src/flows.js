// 流水线 = AI（agents）+ 任务（nodes）+ 连线（edges）。
// 一个 AI 是一个对话、一条队列：任务的 agent 说明归谁做，nodes 里的先后就是队列里的先后。
// 连线表示「要等它做完」，和谁在哪条队列无关。
// pipelines/ 里是自带的；用户画的存在 data/flows/，同名时用用户的。
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { adapters } from './adapters/index.js'
import { DATA, ROOT } from './store.js'

const BUILTIN = join(ROOT, 'pipelines')
const USER = join(DATA, 'flows')
const okId = id => typeof id === 'string' && /^[\p{L}\w-]{1,64}$/u.test(id)
const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : ''
const num = v => Number.isFinite(v) ? Math.round(v) : 0

// 任务或监工自己选的模型和强度。没选的不记，跟着会议室里选的走
const tuneOf = (provider, t) => {
  const r = Object.hasOwn(adapters, provider ?? '') && adapters[provider].capabilities.reasoning, pick = (all, v) => r && Object.hasOwn(all, v ?? '') ? v : undefined
  return { model: pick(r.models, t?.model), effort: pick(r.efforts, t?.effort) }
}

// 只留认识的字段。允许没填完，画到一半也能存
export function normalize(f) {
  let raw = (Array.isArray(f?.nodes) ? f.nodes : []).filter(n => okId(n?.id)).slice(0, 60)
  // 以前是一个任务一个方块、一个对话，先后看位置。打开时归到各家 AI 名下，用户改了才按新样子保存
  if (!Array.isArray(f?.agents)) raw = byPlace(raw, f?.edges)
  const agents = agentsOf(f, raw)
  const nodes = raw.map((n, i) => ({
    id: n.id, title: str(n.title, 60), prompt: str(n.prompt, 20_000),
    // 谁来做、什么模型都跟着 AI 走，这里记一份方便用
    agent: agents.of[i].id, provider: agents.of[i].provider, ...tuneOf(agents.of[i].provider, agents.of[i]),
    image: Boolean(n.image), ...checkFields(n), write: Boolean(n.write), browser: Boolean(n.browser),
    mcpServers: (Array.isArray(n.mcpServers) ? n.mcpServers : []).filter(s => typeof s === 'string' && /^[\w-]+$/.test(s)),
  }))
  const ids = new Set(nodes.map(n => n.id))
  const seen = new Set()
  const edges = (Array.isArray(f?.edges) ? f.edges : []).filter(e => {
    const key = `${e?.from}>${e?.to}`
    return ids.has(e?.from) && ids.has(e?.to) && e.from !== e.to && !seen.has(key) && seen.add(key)
  }).map(({ from, to }) => ({ from, to }))
  return { name: str(f?.name, 60) || '未命名流程', placeholder: str(f?.placeholder, 200),
    supervisor: Object.hasOwn(adapters, f?.supervisor ?? '') ? f.supervisor : null, supervisorTune: tuneOf(f?.supervisor, f?.supervisorTune),
    // 监工的权限：ask 改流程先问用户 | auto 改完直接开始 | step 每个任务检查完都等用户
    approval: APPROVALS.includes(f?.approval) ? f.approval : 'ask', agents: agents.list, nodes, edges }
}

// 另开一个对话的原因。同一家默认只开一个
export const SPLITS = ['unrelated', 'parallel', 'review', 'too_long']
function agentsOf(f, raw) {
  const list = [], ids = new Set()
  const add = a => {
    const provider = Object.hasOwn(adapters, a.provider ?? '') ? a.provider : null
    const made = { id: a.id, provider, ...tuneOf(provider, a), x: num(a.x), y: num(a.y), ...(SPLITS.includes(a.split) && { split: a.split }), ...(str(a.why, 200) && { why: str(a.why, 200) }) }
    ids.add(made.id); list.push(made)
    return made
  }
  for (const a of (Array.isArray(f?.agents) ? f.agents : []).slice(0, 30)) if (okId(a?.id) && !ids.has(a.id)) add(a)
  const free = base => { let id = base.slice(0, 60); for (let i = 2; ids.has(id); i++) id = `${base.slice(0, 56)}-${i}`; return id }
  const of = raw.map(n => {
    const mine = list.find(a => a.id === n.agent)
    if (mine) return mine
    // 没说归谁：同一家、同模型、同强度的放进同一条队列；还没定 AI 的各自一个
    const want = tuneOf(n.provider, n)
    return (n.provider && list.find(a => a.provider === n.provider && a.model === want.model && a.effort === want.effort)) || add({ ...n, id: free(`ai-${n.id}`), split: undefined, why: undefined })
  })
  return { list, of }
}
function byPlace(raw, edges) {
  const ids = new Set(raw.map(n => n.id)), left = raw.map((n, i) => [n, i]).sort(([a, i], [b, j]) => num(a.x) - num(b.x) || num(a.y) - num(b.y) || i - j).map(([n]) => n)
  const g = { nodes: left, edges: (Array.isArray(edges) ? edges : []).filter(e => ids.has(e?.from) && ids.has(e?.to) && e.from !== e.to) }
  return sortNodes(g) ?? raw
}
// 同一家有几个对话时编号：Claude、Claude 2
export function agentName(agents, id) {
  const a = agents.find(x => x.id === id), same = agents.filter(x => x.provider === a?.provider), name = adapters[a?.provider]?.name ?? '没有 AI'
  return same.indexOf(a) > 0 ? `${name} ${same.indexOf(a) + 1}` : name
}

export const APPROVALS = ['ask', 'auto', 'step']
// 每个任务做完怎么确认：auto 监工检查过就往下走 | me 等用户确认 | none 不检查直接往下走
// 以前只有「做完等我确认」一个勾，confirm 留着给旧数据和旧代码用
export const CHECKS = ['auto', 'me', 'none']
export function checkOf(n) { return ['auto', 'me', 'none'].includes(n?.check) ? n.check : n?.confirm ? 'me' : 'auto' }
function checkFields(n) { const check = checkOf(n); return { check, confirm: check === 'me' } }
export const parentsOf = (g, id) => g.edges.filter(e => e.to === id).map(e => e.from)
export function descendantsOf(g, id) {
  const out = new Set(), todo = [id]
  while (todo.length) {
    const from = todo.shift()
    for (const e of g.edges) if (e.from === from && !out.has(e.to)) { out.add(e.to); todo.push(e.to) }
  }
  return out
}

// 按先后排好，没有先后关系的按队列里的顺序；有环就返回 null
export function sortNodes(g) {
  const left = [...g.nodes], out = [], done = new Set()
  while (left.length) {
    const i = left.findIndex(n => parentsOf(g, n.id).every(p => done.has(p)))
    if (i < 0) return null
    const [n] = left.splice(i, 1)
    done.add(n.id); out.push(n)
  }
  return out
}

// 运行前检查，返回第一个问题，没问题返回 null
export function problem(g) {
  // 有监工的空画布可以跑：监工梳理需求时自己把任务排出来
  if (!g.nodes.length) return adapters[g.supervisor] ? null : '画布上还没有任务。可以拖一个 AI 上来，或者放一个监工让它来排'
  for (const n of g.nodes) {
    const name = `「${n.title || '未命名任务'}」`, a = adapters[n.provider]
    if (!a) return `${name}还没有分配 AI`
    if (!n.prompt.trim()) return `${name}还没写任务简介`
    if (n.image && !a.capabilities.imageOutput) return `${name}要出图，但 ${a.name} 不能出图`
    if (n.browser && !a.capabilities.browser) return `${name}要用 Chrome，但 ${a.name} 还不支持`
    if (n.mcpServers.length && !a.capabilities.mcp) return `${name}要用 MCP，但 ${a.name} 还不支持`
    const pics = g.nodes.some(p => p.image && parentsOf(g, n.id).includes(p.id))
    if (pics && !a.capabilities.imageInput) return `${name}会收到图片，但 ${a.name} 不能读图`
  }
  if (adapters[g.supervisor] && !adapters[g.supervisor].capabilities.imageInput && g.nodes.some(n => n.image)) return `监工要检查图片，但 ${adapters[g.supervisor].name} 不能读图`
  return sortNodes(g) ? null : '连线绕成了一个圈，没法决定先做哪个'
}

async function readDir(dir) {
  const files = await readdir(dir).catch(() => [])
  return Promise.all(files.filter(f => f.endsWith('.json') && okId(f.slice(0, -5))).sort().map(async f => {
    const id = f.slice(0, -5)
    try { return { id, ...normalize(JSON.parse(await readFile(join(dir, f), 'utf8'))) } }
    catch (err) { return { id, ...normalize({ name: f }), error: `文件读不出来：${err.message}` } }
  }))
}

export async function listFlows() {
  const [builtin, user] = await Promise.all([readDir(BUILTIN), readDir(USER)])
  const ids = new Set(builtin.map(f => f.id))
  const all = new Map(builtin.map(f => [f.id, { ...f, builtin: true }]))
  for (const f of user) all.set(f.id, { ...f, builtin: ids.has(f.id), edited: ids.has(f.id) })
  return [...all.values()]
}
export const getFlow = async id => (await listFlows()).find(f => f.id === id)

export async function saveFlow(id, data) {
  if (!okId(id)) return null
  const flow = normalize(data), tmp = join(USER, `${id}.${randomUUID()}.tmp`)
  await mkdir(USER, { recursive: true })
  await writeFile(tmp, JSON.stringify(flow, null, 2))
  await rename(tmp, join(USER, `${id}.json`))
  return { id, ...flow }
}
export const createFlow = data => saveFlow(randomUUID(), data)
// 自带的流程删掉的是用户的改动，会变回原样
export const deleteFlow = async id => { if (okId(id)) await rm(join(USER, `${id}.json`), { force: true }) }
