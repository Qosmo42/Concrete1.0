import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import express, { type Express, type Request, type Response } from 'express'
import { createJiti } from 'jiti'
import { FAPI_DIR, FApiError, diffIR, readManifest, readSnapshot as readSnapshotCore, renderMock } from '@fapi/core'
import { locateUiDist } from './static.js'
import type { AuthConfigMap, FApiConfig, MockModule, MockState, ResolvedProject } from '@fapi/shared'

export interface StartUiOptions {
  root: string
  config: FApiConfig
  port?: number
  open?: boolean
}

export interface RunningServer {
  port: number
  url: string
  close(): Promise<void>
}

const jiti = createJiti(import.meta.url)

/* ---------------- 数据访问 ---------------- */

function manifestOf(root: string) {
  return readManifest(root)
}

function projectOf(config: FApiConfig, name: string): ResolvedProject {
  const p = config.projects.find((x) => x.name === name)
  if (!p) throw new FApiError('CONFIG_INVALID', `配置中不存在项目：${name}`, `可用：${config.projects.map((x) => x.name).join(', ')}`)
  return p
}

function currentEndpoints(root: string, name: string) {
  const manifest = manifestOf(root)
  const entry = manifest[name]
  if (!entry?.versions.length) throw new FApiError('VERSION_NOT_FOUND', `项目 ${name} 尚未生成过`, '先执行 fapi gen')
  return readSnapshotCore(root, name, entry.current)
}

function readMockState(root: string): MockState {
  const abs = path.join(root, FAPI_DIR, 'mock-state.json')
  if (!existsSync(abs)) return { enabled: true }
  try {
    return JSON.parse(readFileSync(abs, 'utf8')) as MockState
  } catch {
    return { enabled: true }
  }
}

function readAuthConfig(root: string): AuthConfigMap {
  const abs = path.join(root, FAPI_DIR, 'auth-config.json')
  if (!existsSync(abs)) return {}
  try {
    return JSON.parse(readFileSync(abs, 'utf8')) as AuthConfigMap
  } catch {
    return {}
  }
}

function writeAuthConfig(root: string, cfg: AuthConfigMap): void {
  const abs = path.join(root, FAPI_DIR, 'auth-config.json')
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, JSON.stringify(cfg, null, 2) + '\n')
}

function writeMockState(root: string, state: MockState): void {
  const abs = path.join(root, FAPI_DIR, 'mock-state.json')
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, JSON.stringify({ ...state, updatedAt: new Date().toISOString() }, null, 2) + '\n')
}

async function loadMockModule(root: string, project: string, operationId: string): Promise<MockModule> {
  const abs = path.join(root, 'mocks', project, `${operationId}.mock.ts`)
  if (!existsSync(abs)) throw new FApiError('GEN_FAILED', `mock 模块不存在：mocks/${project}/${operationId}.mock.ts`, '先执行 fapi gen')
  const mod = (await jiti.import(abs, { default: true })) as MockModule
  return mod
}

/* ---------------- 应用 ---------------- */

export function createApp(root: string, config: FApiConfig): Express {
  const app = express()
  app.use(express.json({ limit: '2mb' }))

  const wrap = (fn: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response) => {
      Promise.resolve(fn(req, res)).catch((err) => {
        const code = err instanceof FApiError ? err.code : 'GEN_FAILED'
        res.status(code === 'VERSION_NOT_FOUND' || code === 'CONFIG_INVALID' ? 404 : 400).json({
          error: code,
          message: err instanceof Error ? err.message : String(err),
          hint: err instanceof FApiError ? err.hint : undefined,
        })
      })
    }

  app.get('/api/health', wrap((req, res) => {
    res.json({ ok: true, version: '0.1.0', projects: config.projects.map((p) => p.name) })
  }))

  app.get('/api/projects', wrap((req, res) => {
    const manifest = manifestOf(root)
    res.json(
      config.projects.map((p) => {
        const m = manifest[p.name]
        const cur = m?.versions.at(-1)
        return {
          name: p.name,
          endpointCount: cur?.summary.endpoints ?? 0,
          version: m?.current ?? 0,
          docHash: cur?.docHash ?? '',
          lastGenAt: cur?.genAt ?? '',
          environments: p.environments,
        }
      }),
    )
  }))

  app.get('/api/projects/:name/endpoints', wrap((req, res) => {
    const snap = currentEndpoints(root, req.params.name)
    res.json(snap.endpoints)
  }))

  /** 具名类型表（UI schema 树展开 $ref 用） */
  app.get('/api/projects/:name/named-types', wrap((req, res) => {
    const snap = currentEndpoints(root, req.params.name)
    res.json(snap.namedTypes)
  }))

  app.get('/api/projects/:name/endpoints/:id', wrap((req, res) => {
    const snap = currentEndpoints(root, req.params.name)
    const ep = snap.endpoints.find((e) => e.id === req.params.id)
    if (!ep) throw new FApiError('VERSION_NOT_FOUND', `端点不存在：${req.params.id}`)
    res.json({ endpoint: ep, namedTypes: snap.namedTypes })
  }))

  app.post('/api/mock-run', wrap(async (req, res) => {
    const { project, endpointId, status, delay } = req.body as { project: string; endpointId: string; status?: number; delay?: number }
    const p = projectOf(config, project)
    const mod = await loadMockModule(root, project, endpointId)
    const out = renderMock({ ...mod, status: status ?? mod.status, delay: delay ?? mod.delay }, { random: p.mock.seedStrategy === 'random' })
    res.json({ status: out.status, delay: out.delay, headers: { 'x-fapi-mock': `${project}` }, body: out.body })
  }))

  app.get('/api/auth-config', wrap((_req, res) => {
    res.json(readAuthConfig(root))
  }))

  app.put('/api/auth-config', wrap((req, res) => {
    const { project, headers, preRequestScript } = req.body as {
      project: string
      headers?: Record<string, string>
      preRequestScript?: string
    }
    if (!project) throw new FApiError('GEN_FAILED', '缺少 project')
    const all = readAuthConfig(root)
    all[project] = {
      headers: headers ?? {},
      preRequestScript: typeof preRequestScript === 'string' ? preRequestScript : '',
    }
    writeAuthConfig(root, all)
    res.json(all[project])
  }))

  app.post('/api/proxy', wrap(async (req, res) => {
    const { project, env, method, path: reqPath, query, headers, body } = req.body as {
      project: string
      env: string
      method: string
      path: string
      query?: Record<string, string>
      headers?: Record<string, string>
      body?: unknown
    }
    const p = projectOf(config, project)
    const target = p.environments.find((e) => e.name === env)
    if (!target) {
      throw new FApiError('TARGET_NOT_ALLOWED', `环境不在白名单：${env}`, `可用环境：${p.environments.map((e) => e.name).join(', ') || '（未配置 environments）'}`)
    }

    // 请求头合并顺序（后覆盖前）：全局认证 → 环境配置 → 请求级
    const authCfg = readAuthConfig(root)[project]
    let mergedHeaders: Record<string, unknown> = {
      'content-type': 'application/json',
      ...(authCfg?.headers ?? {}),
      ...(target.headers ?? {}),
      ...(headers ?? {}),
    }
    let usedPath = reqPath
    let usedQuery = query ?? {}
    let usedBody = body

    // 发送前脚本：node vm 沙箱，可通过 request 对象修改 path/query/headers/body；
    // 沙箱注入捕获型 console，脚本日志随代理响应回传 UI
    const script = authCfg?.preRequestScript?.trim()
    const scriptLogs: string[] = []
    if (script) {
      const format = (args: unknown[]): string =>
        args
          .map((a) => (typeof a === 'string' ? a : typeof a === 'object' && a !== null ? JSON.stringify(a) : String(a)))
          .join(' ')
      const sandboxConsole = {
        log: (...args: unknown[]) => scriptLogs.push(format(args)),
        info: (...args: unknown[]) => scriptLogs.push(`[info] ${format(args)}`),
        warn: (...args: unknown[]) => scriptLogs.push(`[warn] ${format(args)}`),
        error: (...args: unknown[]) => scriptLogs.push(`[error] ${format(args)}`),
        debug: (...args: unknown[]) => scriptLogs.push(`[debug] ${format(args)}`),
      }
      const sandbox = {
        console: sandboxConsole,
        request: {
          method: (method ?? 'GET').toUpperCase(),
          path: usedPath,
          query: usedQuery,
          headers: mergedHeaders,
          body: usedBody,
        },
        environment: { name: env, baseURL: target.baseURL },
      }
      try {
        vm.runInNewContext(script, sandbox, { timeout: 2000 })
      } catch (err) {
        // 脚本异常时把已捕获的日志一并带回，便于定位脚本问题
        res.status(400).json({
          error: 'SCRIPT_ERROR',
          message: `发送前脚本执行失败：${err instanceof Error ? err.message : String(err)}`,
          hint: '请检查脚本语法；request 对象可修改 headers/query/body/path',
          logs: scriptLogs,
        })
        return
      }
      usedPath = String(sandbox.request.path ?? usedPath)
      usedQuery = sandbox.request.query ?? {}
      mergedHeaders = sandbox.request.headers ?? {}
      usedBody = 'body' in sandbox.request ? sandbox.request.body : usedBody
    }

    const qs = Object.keys(usedQuery).length ? '?' + new URLSearchParams(Object.entries(usedQuery).filter(([, v]) => v !== undefined)).toString() : ''
    const url = target.baseURL.replace(/\/$/, '') + usedPath + qs
    const started = Date.now()
    let status = 502
    let respHeaders: Record<string, string> = {}
    let text = ''
    try {
      const resp = await fetch(url, {
        method: (method ?? 'GET').toUpperCase(),
        headers: mergedHeaders as Record<string, string>,
        body: usedBody !== undefined && !['GET', 'HEAD'].includes((method ?? 'GET').toUpperCase()) ? JSON.stringify(usedBody) : undefined,
        signal: AbortSignal.timeout(30_000),
      })
      status = resp.status
      respHeaders = Object.fromEntries(resp.headers.entries())
      text = await resp.text()
    } catch (err) {
      return res.json({
        status: 'TIMEOUT',
        timeMs: Date.now() - started,
        sizeBytes: 0,
        headers: {},
        body: { error: 'network error', detail: err instanceof Error ? err.message : String(err) },
      })
    }
    let parsed: unknown = text
    try {
      parsed = JSON.parse(text)
    } catch {
      /* 保留文本 */
    }
    res.json({ status, timeMs: Date.now() - started, sizeBytes: text.length, headers: respHeaders, body: parsed, logs: scriptLogs })
  }))

  app.get('/api/versions/:project', wrap((req, res) => {
    const manifest = manifestOf(root)
    const entry = manifest[req.params.project]
    if (!entry) throw new FApiError('VERSION_NOT_FOUND', `项目 ${req.params.project} 尚未生成过`)
    res.json(entry)
  }))

  app.get('/api/versions/:project/:v/diff', wrap((req, res) => {
    const toV = Number.parseInt(req.params.v, 10)
    const against = Number.parseInt(String(req.query.against ?? '0'), 10) || Math.max(1, toV - 1)
    const from = readSnapshotCore(root, req.params.project, against).endpoints
    const to = readSnapshotCore(root, req.params.project, toV).endpoints
    const d = diffIR(from, to)
    res.json({
      from: against,
      to: toV,
      added: d.added,
      removed: d.removed,
      changed: d.changed.map((c) => ({ ...c, method: to.find((e) => e.id === c.id)?.method ?? from.find((e) => e.id === c.id)?.method ?? 'get', path: to.find((e) => e.id === c.id)?.path ?? from.find((e) => e.id === c.id)?.path ?? c.id })),
    })
  }))

  app.post('/api/projects/:name/rollback', wrap((req, res) => {
    const name = req.params.name
    const to = Number.parseInt(String(req.body?.to ?? ''), 10)
    if (!Number.isFinite(to)) throw new FApiError('GEN_FAILED', '缺少回滚目标版本 to')
    const snap = readSnapshotCore(root, name, to)
    let restored = 0
    for (const [rel, content] of snap.files) {
      writeFileSync(path.join(root, rel), content)
      restored++
    }
    res.json({ ok: true, restoredFiles: restored, to })
  }))

  app.get('/api/mock-state', wrap((req, res) => {
    res.json(readMockState(root))
  }))

  app.put('/api/mock-state', wrap((req, res) => {
    const body = req.body as Partial<MockState>
    const next = { ...readMockState(root), ...body }
    writeMockState(root, next)
    res.json(next)
  }))

  // 静态 UI（@fapi/ui/dist）；不存在时给出可用的落地页
  const uiDist = locateUiDist()
  if (uiDist) {
    app.use(express.static(uiDist))
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(uiDist, 'index.html')))
  } else {
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      const manifest = manifestOf(root)
      const rows = config.projects
        .map((p) => {
          const cur = manifest[p.name]?.versions.at(-1)
          return `<tr><td>${p.name}</td><td>${cur ? `v${manifest[p.name].current}` : '未生成'}</td><td>${cur?.summary.endpoints ?? 0}</td></tr>`
        })
        .join('')
      res.type('html').send(`<!doctype html><meta charset="utf-8"><title>fapi</title>
<body style="font:15px/1.6 -apple-system,sans-serif;background:#0b0d10;color:#e8edf2;padding:48px">
<h1 style="font-size:22px">fapi 本地服务已就绪</h1>
<p style="color:#9aa6b2">UI 构建产物未找到（packages/ui/dist）。当前可用 REST API：</p>
<ul style="color:#9aa6b2"><li>GET /api/projects</li><li>GET /api/projects/:name/endpoints</li><li>POST /api/mock-run</li><li>POST /api/proxy</li><li>GET /api/versions/:project</li></ul>
<table border="1" cellpadding="8" style="border-collapse:collapse;border-color:#2a313c"><tr><th>项目</th><th>版本</th><th>端点</th></tr>${rows}</table>
</body>`)
    })
  }

  return app
}

/* ---------------- 启动 ---------------- */

function openBrowser(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref()
  } catch {
    /* 忽略打开失败 */
  }
}

export async function startUi(opts: StartUiOptions): Promise<RunningServer> {
  const app = createApp(opts.root, opts.config)
  const basePort = opts.port ?? opts.config.ui.port
  const server = await new Promise<{ port: number; close(): Promise<void> }>((resolve, reject) => {
    let attempts = 0
    const tryListen = (port: number): void => {
      const s = app.listen(port, '127.0.0.1')
      s.once('listening', () => {
        resolve({
          port,
          close: () =>
            new Promise<void>((res) => {
              s.close(() => res())
            }),
        })
      })
      s.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && attempts < 10) {
          attempts++
          tryListen(port + 1)
        } else reject(err)
      })
    }
    tryListen(basePort)
  })

  const url = `http://127.0.0.1:${server.port}`
  if (opts.open !== false) openBrowser(url)
  console.log(`fapi 工作台已启动：${url}`)
  return { ...server, url }
}
