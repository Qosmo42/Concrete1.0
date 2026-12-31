// 对话存成 data/conversations/<id>.json，图片复制到 data/files/<id>/
import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'

export const ROOT = resolve(import.meta.dirname, '..')
export const DATA = process.env.ROUNDTABLE_DATA || join(ROOT, 'data')
export const filesDir = id => join(DATA, 'files', id)
export const defaultCwd = join(DATA, 'workspace')
// 流程画布每次运行自己新建的项目文件夹放这里
export const projectsDir = process.env.ROUNDTABLE_PROJECTS || join(ROOT, 'projects')

export class BadRequest extends Error {}

const convs = new Map()
const listeners = new Map()
const timers = new Map()

const ACTIVE = new Set(['running', 'pending'])

export async function load() {
  await Promise.all(['conversations', 'files', 'uploads', 'workspace'].map(d => mkdir(join(DATA, d), { recursive: true })))
  for (const f of await readdir(join(DATA, 'conversations'))) {
    if (!f.endsWith('.json')) continue
    try {
      const conv = JSON.parse(await readFile(join(DATA, 'conversations', f), 'utf8'))
      // 上次关掉程序时还没跑完的，标成中断
      for (const turn of conv.turns) {
        for (const part of [turn, ...(turn.answers ?? []), turn.brief, turn.report, turn.merge, ...Object.values(turn.chats ?? {}).flat(), ...(turn.rounds ?? []).flatMap(r => [...r.answers, r.check])]) {
          if (part && ACTIVE.has(part.status)) { part.status = 'error'; part.error = '程序关闭，没有跑完' }
        }
        // 流水线里还没轮到的任务保持等待，重试时接着跑
        for (const step of turn.steps ?? []) {
          if (step.status === 'running') { step.status = 'error'; step.error = '程序关闭，没有跑完' }
        }
      }
      convs.set(conv.id, conv)
    } catch (err) { console.error(`读取 ${f} 失败：${err.message}`) }
  }
}

export const get = id => convs.get(id)
export const list = () => [...convs.values()]
  .sort((a, b) => b.updatedAt - a.updatedAt)
  .map(({ id, title, cwd, createdAt, updatedAt, turns, flowId }) => ({ id, title, cwd, createdAt, updatedAt, flowId,
    hasChat: turns.some(t => t.mode !== 'pipeline'), status: turns.at(-1)?.status,
    // 流程画布的运行记录：在画布里侧栏按流程列出来
    runs: turns.filter(t => t.mode === 'pipeline').map(t => ({ id: t.id, flowId: t.flowId, text: t.text, status: t.status, createdAt: t.createdAt })) }))

export function create(cwd) {
  const now = Date.now()
  const conv = { id: randomUUID(), title: '新对话', cwd, createdAt: now, updatedAt: now, sessions: {}, turns: [] }
  convs.set(conv.id, conv)
  return conv
}

// 新画布还没发送第一句话，也要能在刷新或重启后打开同一个对话。
export async function createForFlow(flow, cwd) {
  const conv = create(cwd)
  conv.flowId = flow.id
  conv.title = flow.name
  try { await write(conv) } catch (err) { convs.delete(conv.id); throw err }
  return conv
}

// 连同 AI 画的图、只在这个对话里用过的附件副本一起删。用户自己的原文件不动
export async function remove(conv) {
  convs.delete(conv.id)
  clearTimeout(timers.get(conv.id)); timers.delete(conv.id)
  await writing.get(conv.id)
  writing.delete(conv.id); listeners.delete(conv.id)
  const mine = JSON.stringify(conv), others = [...convs.values()].map(c => JSON.stringify(c))
  const uploads = (await readdir(join(DATA, 'uploads')).catch(() => [])).filter(id => id.length > 20 && mine.includes(id) && !others.some(o => o.includes(id)))
  await Promise.all([join(DATA, 'conversations', `${conv.id}.json`), filesDir(conv.id), ...uploads.map(id => join(DATA, 'uploads', id))]
    .map(p => rm(p, { recursive: true, force: true })))
}

export function subscribe(id, fn) {
  if (!listeners.has(id)) listeners.set(id, new Set())
  listeners.get(id).add(fn)
  return () => listeners.get(id)?.delete(fn)
}

const writing = new Map()
async function write(conv) {
  if (convs.get(conv.id) !== conv) return // 已经删掉的，不能又写回来
  const path = join(DATA, 'conversations', `${conv.id}.json`)
  await writeFile(`${path}.tmp`, JSON.stringify(conv, null, 2))
  await rename(`${path}.tmp`, path) // 写到一半断电也不会损坏原文件
}
function save(conv) {
  const next = (writing.get(conv.id) ?? Promise.resolve()).then(() => write(conv))
    .catch(err => console.error(`保存失败：${err.message}`))
  writing.set(conv.id, next)
  return next
}
export const flush = () => Promise.all([...convs.values()].filter(c => timers.has(c.id)).map(save).concat([...writing.values()]))

// 对话有变化时调用：合并一小段时间内的变化，存盘并通知网页
export function changed(conv, wait = 80) {
  if (convs.get(conv.id) !== conv) return
  conv.updatedAt = Date.now()
  if (timers.has(conv.id)) return
  timers.set(conv.id, setTimeout(() => {
    timers.delete(conv.id)
    save(conv)
    for (const fn of listeners.get(conv.id) ?? []) fn(conv)
  }, wait))
}

export async function keepFiles(conv, paths) {
  await mkdir(filesDir(conv.id), { recursive: true })
  return Promise.all(paths.map(async p => {
    const name = `${randomUUID()}${extname(p).toLowerCase()}`
    await copyFile(p, join(filesDir(conv.id), name))
    return name
  }))
}
