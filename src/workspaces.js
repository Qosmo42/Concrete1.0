// 画布定义由流程保存。运行记录、工作目录、AI 会话和授权属于各自的对话。
import { mkdir, realpath } from 'node:fs/promises'
import { join, sep } from 'node:path'
import * as store from './store.js'
import { BadRequest, projectsDir, defaultCwd } from './store.js'
import { getFlow } from './flows.js'

const opening = new Map()

async function allocate(flow) {
  const name = flow.name.replace(/[\x00-\x1f/\\:*?"<>|]+/g, ' ').replace(/^[.\s]+/, '').trim() || '流程'
  await mkdir(projectsDir, { recursive: true })
  for (let n = 1; ; n++) {
    const cwd = join(projectsDir, n === 1 ? name : name + ' ' + n)
    // mkdir 本身是原子操作，同名流程或两台设备同时新建也不会共用目录。
    try { await mkdir(cwd) } catch (err) {
      if (err.code === 'EEXIST') continue
      throw err
    }
    return store.createForFlow(flow, cwd)
  }
}

export async function openWorkspace(id, { conversationId, fresh } = {}) {
  const flow = await getFlow(id)
  if (!flow || flow.error) throw new BadRequest('没有这个流程')
  if (conversationId && fresh !== true) {
    const old = store.get(conversationId)
    // 老版本把多个流程写在一个对话里。只有点开该流程的历史记录才加载它。
    if (old?.flowId === id || (old && !old.flowId && old.turns.some(t => t.flowId === id))) return old
  }
  if (fresh === true) return allocate(flow)
  if (opening.has(id)) return opening.get(id)
  const latest = store.list().filter(c => c.flowId === id).sort((a, b) => b.createdAt - a.createdAt)[0]
  if (latest) return store.get(latest.id)
  const work = allocate(flow).finally(() => opening.delete(id))
  opening.set(id, work)
  return work
}

// 旧任务说明有时写死了上一次的项目路径。只映射本流程已知的旧工作目录，
// 保留外部参考文件和上传附件的地址，也不更改历史记录。
export async function workspaceFlow(conv, id) {
  const flow = await getFlow(id)
  if (!flow || !conv.flowId || conv.flowId !== id) return flow
  const dirs = new Set(store.list()
    .filter(c => c.flowId === id || c.runs.some(r => r.flowId === id))
    .map(c => c.cwd).filter(dir => dir && dir !== defaultCwd && dir !== conv.cwd && dir !== sep))
  if (!dirs.size) return flow
  const escape = dir => dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const paths = [...dirs].sort((a,b) => b.length - a.length).map(escape)
  const pattern = new RegExp('(?:' + paths.join('|') + ')(?=$|[/\\s，。；：、）】,;:)"\\x27`])', 'gu')
  for (const n of flow.nodes) n.prompt = n.prompt.replace(pattern, () => conv.cwd)
  return flow
}

export async function chooseWorkspaceFolder(conv, dir) {
  const cwd = await realpath(dir)
  // 先解析软链接，再同步检查并绑定，避免并发选择把两个画布指向同一目录。
  const dirs = store.list().filter(c => c.flowId || c.runs.length).map(c => c.cwd)
  const resolved = new Map(await Promise.all(dirs.map(async d => [d, await realpath(d).catch(() => d)])))
  const others = store.list().filter(c => c.id !== conv.id && (c.flowId || c.runs.length))
    .map(c => resolved.get(c.cwd) ?? c.cwd)
  const key = p => p.normalize('NFC').toLowerCase().replace(/\/$/, '') + '/'
  for (const other of [...others, defaultCwd]) {
    if (key(cwd).startsWith(key(other)) || key(other).startsWith(key(cwd))) throw new BadRequest('这个文件夹和其他流程重叠了，请选择独立的文件夹')
  }
  if (cwd === defaultCwd || !conv.flowId || conv.turns.length) throw new BadRequest('已经开始运行，不能更换项目文件夹')
  conv.cwd = cwd
  store.changed(conv)
}
