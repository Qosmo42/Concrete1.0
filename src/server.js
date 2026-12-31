import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { extname, isAbsolute, join } from 'node:path'
import { adapters } from './adapters/index.js'
import { act, cancel, forgetGrants, isBusy, send, setFolder } from './engine.js'
import { fromPath, fromUpload, imagePath } from './files.js'
import { openWorkspace, workspaceFlow, chooseWorkspaceFolder } from './workspaces.js'
import { createFlow, deleteFlow, listFlows, saveFlow } from './flows.js'
import { pickFolder, showFolder } from './folder.js'
import { killAll } from './proc.js'
import { canListen, transcribe } from './speech.js'
import * as store from './store.js'
import { BadRequest } from './store.js'

const PORT = Number(process.env.PORT) || 4317
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif' }
// 网页文件：public/ 里的 js、css、图和字体都可以，名字里不能有斜杠
const page = path => path === '/' ? 'index.html' : path.match(/^\/([\w-]+\.(?:js|css|webp|woff2|html))$/)?.[1]

const json = (res, data, code = 200) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
async function body(req) {
  let raw = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 1_000_000) throw new BadRequest('内容太长')
  }
  try {
    const data = JSON.parse(raw || '{}')
    if (data && typeof data === 'object') return data
  } catch { /* 落到下面 */ }
  throw new BadRequest('格式不对')
}
async function file(res, path) {
  try { if (!(await stat(path)).isFile()) throw 0 } catch { return json(res, { error: '没有这个文件' }, 404) }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', ...(path.endsWith('.woff2') && { 'cache-control': 'max-age=604800' }) })
  createReadStream(path).on('error', () => res.destroy()).pipe(res)
}

// 启动之后代码又更新过：网页是新的，后台还是旧的，要提醒用户重启
const startedAt = Date.now()
async function stale() {
  const names = (await Promise.all(['src', 'src/adapters'].map(async d => (await readdir(join(store.ROOT, d))).filter(f => f.endsWith('.js')).map(f => join(store.ROOT, d, f))))).flat()
  return (await Promise.all(names.map(f => stat(f)))).some(s => s.mtimeMs > startedAt)
}

const detect = opts => Promise.all(Object.values(adapters).map(async a => {
  const info = await a.detect(opts).catch(err => ({ found: false, hint: err.message }))
  return { id: a.id, name: a.name, capabilities: a.capabilities, ...info }
}))

async function checkDir(input) {
  if (!input) return store.defaultCwd
  const dir = String(input).trim().replace(/^~(?=\/|$)/, homedir())
  const ok = isAbsolute(dir) && await stat(dir).then(s => s.isDirectory(), () => false)
  if (!ok) throw new BadRequest('找不到这个文件夹，请写完整路径')
  return dir
}

// 这个服务能启动 AI 命令行，所以只接受本机页面的请求，挡住其他网站
function allowed(req) {
  const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`]
  if (!hosts.some(h => h.toLowerCase() === req.headers.host?.toLowerCase())) return false
  const { origin } = req.headers
  if (origin && !hosts.some(h => origin.toLowerCase() === `http://${h}`.toLowerCase())) return false
  // 这两种类型，别的网站都不能直接发过来
  return req.method === 'GET' || /^application\/(json|octet-stream)\b/.test(req.headers['content-type'] ?? '')
}

async function handle(req, res) {
  if (!allowed(req)) return json(res, { error: '拒绝访问' }, 403)
  const { pathname, searchParams } = new URL(req.url, 'http://localhost')
  const route = `${req.method} ${pathname}`

  if (req.method === 'GET' && page(pathname)) return file(res, join(store.ROOT, 'public', page(pathname)))
  if (route === 'GET /api/setup') {
    const [providers, flows, old, speech] = await Promise.all([detect(), listFlows(), stale(), canListen()])
    return json(res, { providers, flows, flowWorkspaces: true, stale: old, speech })
  }
  // 网页用它判断后台有没有重启过：重启了就提示刷新，换上新版网页
  if (route === 'GET /api/version') return json(res, { startedAt })
  if (route === 'POST /api/detect') return json(res, { providers: await detect({ fresh: true }) })
  if (route === 'POST /api/uploads') return json(res, await fromUpload(searchParams.get('name') ?? '', req))
  if (route === 'POST /api/paths') return json(res, await fromPath((await body(req)).path))
  if (route === 'POST /api/transcribe') return json(res, await transcribe(req, searchParams.get('lang')))
  const up = req.method === 'GET' && pathname.match(/^\/uploads\/([\w-]+)\/(\d+)$/)
  if (up) return file(res, await imagePath(up[1], up[2]) ?? '')
  if (route === 'GET /api/flows') return json(res, await listFlows())
  if (route === 'POST /api/flows') {
    const flow = await createFlow(await body(req))
    await openWorkspace(flow.id)
    return json(res, flow)
  }
  const space = req.method === 'POST' && pathname.match(/^\/api\/flows\/([\w-]{1,64})\/workspace$/)
  if (space) {
    const conversation = await openWorkspace(space[1], await body(req))
    return json(res, { conversation, flow: await workspaceFlow(conversation, space[1]) })
  }
  const fl = req.method === 'POST' && pathname.match(/^\/api\/flows\/([\w-]{1,64})(\/delete)?$/)
  if (fl) return json(res, fl[2] ? (await deleteFlow(fl[1]), {}) : await saveFlow(fl[1], await body(req)))
  if (route === 'POST /api/folder') {
    const { start, english } = await body(req), gone = new AbortController()
    res.on('close', () => gone.abort()) // 网页关了，选择窗口也收掉
    return json(res, { path: await pickFolder({ start: start && await checkDir(start).catch(() => ''), english: english === true, signal: gone.signal }) })
  }
  if (route === 'GET /api/conversations') return json(res, store.list())
  if (route === 'POST /api/conversations') return json(res, store.create(await checkDir((await body(req)).cwd)))

  const img = pathname.match(/^\/files\/([\w-]+)\/([\w-]+\.\w+)$/)
  if (img && req.method === 'GET') return file(res, join(store.filesDir(img[1]), img[2]))

  const m = pathname.match(/^\/api\/conversations\/([\w-]+)(?:\/(events|messages|cancel|delete|folder|cwd|turns\/([\w-]+)))?$/)
  const conv = m && store.get(m[1])
  if (!conv) return json(res, { error: '没有这个对话' }, 404)
  const sub = m[3] ? 'turn' : m[2]

  if (req.method === 'GET' && sub === 'events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
    const push = c => res.write(`data: ${JSON.stringify(c)}\n\n`)
    push(conv)
    const off = store.subscribe(conv.id, push)
    const beat = setInterval(() => res.write(':\n\n'), 25_000)
    req.on('close', () => { off(); clearInterval(beat) })
    return
  }
  if (req.method === 'POST' && sub === 'messages') {
    const data = await body(req)
    if (data.mode === 'pipeline' && !conv.flowId) throw new BadRequest('请刷新页面，在独立的流程画布中开始')
    return json(res, { id: (await send(conv, data)).id })
  }
  if (req.method === 'POST' && sub === 'folder') { await showFolder(conv.cwd); return json(res, {}) }
  if (req.method === 'POST' && sub === 'cwd') {
    const dir = await checkDir((await body(req)).cwd)
    if (conv.flowId) await chooseWorkspaceFolder(conv, dir)
    else setFolder(conv, dir)
    return json(res, conv)
  }
  if (req.method === 'POST' && sub === 'cancel') { cancel(conv.id); return json(res, {}) }
  if (req.method === 'POST' && sub === 'delete') {
    cancel(conv.id) // 还在跑就先停下
    for (let i = 0; i < 60 && isBusy(conv.id); i++) await new Promise(r => setTimeout(r, 100))
    if (isBusy(conv.id)) throw new BadRequest('这个会话还没停下来，过几秒再删')
    await store.remove(conv)
    forgetGrants(conv.id)
    return json(res, {})
  }
  if (req.method === 'POST' && sub === 'turn') { await act(conv, m[3], await body(req)); return json(res, {}) }
  json(res, { error: '没有这个地址' }, 404)
}

await store.load()

const server = createServer((req, res) => handle(req, res).catch(err => {
  if (!(err instanceof BadRequest)) console.error(err)
  if (res.headersSent) res.destroy()
  else json(res, { error: err instanceof BadRequest ? err.message : '程序出错了，详情见终端' }, err instanceof BadRequest ? 400 : 500)
}))

server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? `端口 ${PORT} 被占用，换一个：PORT=4318 npm start` : err.message)
  process.exit(1)
})
server.listen(PORT, '127.0.0.1', () => console.log(`Roundtable 已启动：http://localhost:${PORT}`))

let stopping = false
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => {
  if (stopping) return
  stopping = true
  killAll() // 别把 AI 命令行留在后台继续花额度
  await store.flush()
  process.exit(0)
})
