import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'
import { FAPI_DIR, loadConfig, readManifest, renderMock as renderMockCore } from '@fapi/core'
import { startUi, type RunningServer } from '@fapi/server'
import type { EndpointIR, FApiConfig, MockModule, MockState } from '@fapi/shared'

export interface FApiMockOptions {
  /** 业务项目根（默认 vite project root / cwd） */
  root?: string
  /** UI 入口注入：'badge'（默认，右下角浮动角标）或 false 关闭 */
  open?: 'badge' | false
  /**
   * 随 dev server 同步启动 UI 调试服务（fapi ui）。
   * - true：使用 fapi.config.ts 的 ui.port
   * - { port }：覆盖端口
   * - false / 缺省：不启动（角标探活失败时自动隐藏）
   * dev server 关闭时，由本插件启动的服务会随之关闭；启动前若探测到端口上已有 fapi 服务则直接复用。
   */
  ui?: boolean | { port?: number }
  /** mock 命中失败的兜底：'next'（放行，默认）或 'error'（返回 501 提示） */
  onMiss?: 'next' | 'error'
}

interface RouteRow {
  method: string
  pattern: RegExp
  project: string
  operationId: string
  version: number
  random: boolean
}

/** /users/{id} → 命名捕获正则 */
function pathToRegExp(p: string): RegExp {
  const src = p
    .replace(/[.*+?^${}()|[\]\\]/g, (ch) => (ch === '{' || ch === '}' ? ch : `\\${ch}`))
    .replace(/\{([^}]+)\}/g, '[^/]+')
  return new RegExp(`^${src}/?$`)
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

/** 探测端口上是否已有 fapi UI 服务（例如用户手动跑的 fapi ui） */
async function probeFapiService(port: number): Promise<boolean> {
  try {
    const resp = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(600) })
    if (!resp.ok) return false
    const body = (await resp.json()) as { ok?: boolean }
    return body.ok === true
  } catch {
    return false
  }
}

export function fApiMock(options: FApiMockOptions = {}): Plugin {
  let routes: RouteRow[] = []
  let badgeLabel = 'fapi mock'
  let badgeProject = ''
  let rootDir = ''
  let uiPort = 7777
  let loadedConfig: FApiConfig | null = null
  /** 本插件启动的 UI 实例（复用的实例不归本插件关闭） */
  let ownedUiServer: RunningServer | null = null

  async function rebuildRoutes(server: ViteDevServer, root: string): Promise<void> {
    routes = []
    try {
      const { config } = await loadConfig(root)
      loadedConfig = config
      const manifest = readManifest(root)
      for (const project of config.projects) {
        const entry = manifest[project.name]
        if (!entry?.versions.length) continue
        const irPath = path.join(root, FAPI_DIR, 'history', project.name, `v${entry.current}`, 'ir.json')
        if (!existsSync(irPath)) continue
        const ir = JSON.parse(readFileSync(irPath, 'utf8')) as { endpoints: EndpointIR[] }
        for (const ep of ir.endpoints) {
          routes.push({
            method: ep.method.toUpperCase(),
            pattern: pathToRegExp(ep.path),
            project: project.name,
            operationId: ep.id,
            version: entry.current,
            random: project.mock.seedStrategy === 'random',
          })
        }
        badgeLabel = `${project.name} v${entry.current}`
        badgeProject = project.name
      }
    } catch (err) {
      server.config.logger.warn(`[fapi] 路由表构建失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  /** 随 dev server 启动 UI 服务；已有实例则复用 */
  async function ensureUiServer(server: ViteDevServer): Promise<void> {
    if (!loadedConfig) return
    const requestedPort = typeof options.ui === 'object' ? options.ui.port : undefined
    const port = requestedPort ?? loadedConfig.ui.port

    if (await probeFapiService(port)) {
      uiPort = port
      server.config.logger.info(`[fapi] 检测到端口 ${port} 已有 UI 服务，直接复用（fapi ui）`)
      return
    }
    try {
      const inst = await startUi({ root: rootDir, config: loadedConfig, port, open: false })
      ownedUiServer = inst
      uiPort = inst.port
      server.config.logger.info(`[fapi] UI 调试服务已随 dev server 启动：${inst.url}`)
      server.httpServer?.once('close', () => {
        void ownedUiServer?.close()
        ownedUiServer = null
      })
    } catch (err) {
      server.config.logger.warn(`[fapi] UI 服务启动失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return {
    name: 'fapi-mock',
    apply: 'serve',
    enforce: 'pre',
    async configureServer(server) {
      rootDir = path.resolve(options.root ?? server.config.root ?? process.cwd())
      await rebuildRoutes(server, rootDir)
      if (options.ui) await ensureUiServer(server)

      // mocks / manifest 变化 → 重建路由表；mock 文件热更新由 vite 模块缓存自动失效
      const watched = path.join(rootDir, FAPI_DIR)
      try {
        server.watcher.add(watched)
      } catch {
        /* watcher 已在监听根目录 */
      }
      server.watcher.on('all', (_event, file) => {
        if (file.startsWith(watched)) void rebuildRoutes(server, rootDir)
      })

      server.middlewares.use(async (req, res, next) => {
        const method = (req.method ?? 'GET').toUpperCase()
        if (method === 'OPTIONS') return next()
        const url = new URL(req.url ?? '/', 'http://local')
        const pathname = decodeURIComponent(url.pathname)

        let hit: RouteRow | undefined
        for (const r of routes) {
          if (r.method === method && r.pattern.test(pathname)) {
            hit = r
            break
          }
        }
        if (!hit) return next()

        const state = readMockState(rootDir)
        const projectEnabled = state.perProject?.[hit.project] !== false
        if (!state.enabled || !projectEnabled) return next()

        const mockRel = path.join('mocks', hit.project, `${hit.operationId}.mock.ts`)
        const mockAbs = path.join(rootDir, mockRel)
        if (!existsSync(mockAbs)) {
          if (options.onMiss === 'error') {
            res.statusCode = 501
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ fApiError: 'mock 模块缺失', detail: mockRel }))
            return
          }
          return next()
        }

        try {
          const mod = (await server.ssrLoadModule(`/${path.relative(rootDir, mockAbs).replace(/\\/g, '/')}`)).default as MockModule
          const { status, delay, body } = renderMockCore(mod, { random: hit.random })
          const text = JSON.stringify(body)
          setTimeout(() => {
            res.statusCode = status
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.setHeader('x-fapi-mock', `${hit.project}@v${hit.version}`)
            res.setHeader('x-fapi-mock-seed', mod.seed ?? 'random')
            res.end(text)
          }, Math.max(0, delay ?? 0))
        } catch (err) {
          res.statusCode = 500
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ fApiError: 'mock 执行失败', detail: err instanceof Error ? err.message : String(err) }))
        }
      })
    },

    transformIndexHtml() {
      if (options.open === false) return []
      const injector = `(function () {
        try {
          fetch('http://127.0.0.1:${uiPort}/api/health', { signal: AbortSignal.timeout(900) })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('down')) })
            .then(function (h) {
              if (!h.ok) return
              var b = document.createElement('button')
              b.textContent = 'fapi mock · ' + ${JSON.stringify(badgeLabel)}
              b.setAttribute('aria-label', '打开 fapi 调试工作台')
              b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;background:#11141a;color:#3fd0a4;border:1px solid rgba(255,255,255,.14);font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;padding:9px 13px;border-radius:9px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.35)'
              b.onclick = function () { window.open('http://127.0.0.1:${uiPort}/${badgeProject}/docs') }
              document.body.appendChild(b)
            })
            .catch(function () {})
        } catch (e) {}
      })()`
      return [
        {
          tag: 'script',
          attrs: { type: 'module' },
          children: injector,
          injectTo: 'body-prepend',
        },
      ]
    },
  }
}
