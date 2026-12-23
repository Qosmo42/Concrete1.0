import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import type { EndpointIR } from '@fapi/shared'
import { api, type NamedTypeDef, type ProjectInfo } from './api'
import { EndpointTree } from './components/Shared'
import { Button, Switch, Toasts } from './components/ui'
import { DocsView } from './views/DocsView'
import { MockView } from './views/MockView'
import { RequestView } from './views/RequestView'
import { VersionsView } from './views/VersionsView'
import { type ShellContext, type VersionListState } from './shell'

export { useShell, type ShellContext, type VersionListState } from './shell'

type ViewKey = 'docs' | 'mock' | 'request' | 'versions'
const VIEWS: ViewKey[] = ['docs', 'mock', 'request', 'versions']

const NAV: { key: ViewKey; label: string; icon: React.ReactNode }[] = [
  { key: 'docs', label: '接口文档', icon: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5M9 13h6M9 17h4" /> },
  { key: 'mock', label: 'Mock 调试', icon: <path d="M9 3h6M10 3v6.2L5.2 17A3 3 0 0 0 7.8 21h8.4a3 3 0 0 0 2.6-4.5L14 9.2V3M7.5 14.5h9" /> },
  { key: 'request', label: '真实请求', icon: <path d="m21.5 2.5-10 10M21.5 2.5 15 21.5l-3.5-9-9-3.5z" /> },
  { key: 'versions', label: '版本管理', icon: <path d="M6 3v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9v4M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6" /> },
]

interface Toast {
  id: number
  text: string
  err?: boolean
}

/** URL 结构：/:project/(docs|mock|request|versions)/:endpointId? —— URL 即状态，可分享直达指定接口 */

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<IndexRedirect />} />
        <Route path="/:project" element={<Navigate to="docs" replace />} />
        <Route path="/:project/docs/:endpointId?" element={<DocsView />} />
        <Route path="/:project/mock/:endpointId?" element={<MockView />} />
        <Route path="/:project/request/:endpointId?" element={<RequestView />} />
        <Route path="/:project/versions/:version?" element={<VersionsView />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

/** / → 第一个项目的文档页 */
function IndexRedirect() {
  const [target, setTarget] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    void api
      .projects()
      .then((list) => {
        if (list.length) setTarget(`/${list[0].name}/docs`)
        else setErr('还没有项目：在业务项目执行 fapi init → fapi gen 后，这里会显示接口列表')
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
  }, [])
  if (target) return <Navigate to={target} replace />
  if (err)
    return (
      <div className="grid h-full place-items-center bg-bg px-6 text-center text-fg2">
        <div>
          <div className="mb-2 font-semibold text-fg">{err}</div>
          <Button variant="ghost" onClick={() => window.location.reload()}>
            重试
          </Button>
        </div>
      </div>
    )
  return null
}

function NotFound() {
  return (
    <div className="grid h-full place-items-center bg-bg">
      <div className="text-center text-fg2">
        <div className="mb-2 font-mono text-[28px] font-bold text-fg">404</div>
        <div>页面不存在，路径格式：/:project/docs|mock|request|versions/:endpointId?</div>
      </div>
    </div>
  )
}

/* ================= Shell：布局 + 全局数据 + 路由状态映射 ================= */

function Shell() {
  const params = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const searchEnv = searchParams.get('env')

  const urlProject = params.project ?? ''
  const endpointId = params.endpointId ?? null
  const versionParam = params.version ? Number.parseInt(params.version, 10) : null
  const view = (VIEWS.includes(location.pathname.split('/')[2] as ViewKey) ? location.pathname.split('/')[2] : 'docs') as ViewKey

  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [project, setProject] = useState('')
  const [endpoints, setEndpoints] = useState<EndpointIR[]>([])
  const [namedTypes, setNamedTypes] = useState<Map<string, NamedTypeDef>>(new Map())
  const [mockOn, setMockOn] = useState(true)
  const [env, setEnv] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastSeq = useRef(0)
  const [theme, setTheme] = useState<'dark' | 'light'>(
    () => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'),
  )
  const [versionList, setVersionList] = useState<VersionListState | null>(null)

  const currentInfo = useMemo(() => projects.find((p) => p.name === project), [projects, project])
  const selected = useMemo(() => endpoints.find((e) => e.id === endpointId) ?? null, [endpoints, endpointId])
  const version = currentInfo?.version ?? 0
  const versionSel = versionParam ?? versionList?.current ?? null

  const toast = useCallback((text: string, err?: boolean) => {
    const id = ++toastSeq.current
    setToasts((t) => [...t, { id, text, err }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])

  useEffect(() => {
    void api
      .projects()
      .then((list) => {
        setProjects(list)
        if (list.length) setProject(list[0].name)
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
    void api.mockState().then((s) => setMockOn(Boolean(s.enabled))).catch(() => {})
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const el = document.querySelector<HTMLInputElement>('input[aria-label="搜索接口"]')
        if (el) {
          e.preventDefault()
          el.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 项目数据加载（跟随 :project 路由参数）
  useEffect(() => {
    if (!project) return
    setLoading(true)
    const p = projects.find((x) => x.name === project)
    // URL ?env= 优先（存在且属于该项目），否则取首个环境
    const valid = searchEnv && p?.environments.some((e2) => e2.name === searchEnv) ? searchEnv : undefined
    setEnv(valid ?? p?.environments[0]?.name ?? '')
    void api
      .endpoints(project)
      .then((eps) => {
        setEndpoints(eps)
        setError(null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false))
    void api
      .namedTypes(project)
      .then((defs) => setNamedTypes(new Map(defs.map((d) => [d.name, d]))))
      .catch(() => setNamedTypes(new Map()))
    void api
      .versions(project)
      .then((v) => setVersionList(v))
      .catch(() => setVersionList(null))
  }, [project]) // eslint-disable-line react-hooks/exhaustive-deps

  // URL 有效性校正：无效端点 → 替换为首个端点；无效项目 → 回到首个项目
  useEffect(() => {
    if (!projects.length) return
    if (urlProject && !projects.some((p) => p.name === urlProject)) {
      navigate(`/${projects[0].name}/${view}`, { replace: true })
      return
    }
    if (view !== 'versions' && endpoints.length && (!endpointId || !endpoints.some((e) => e.id === endpointId))) {
      navigate(`/${project}/${view}/${endpoints[0].id}`, { replace: true })
    }
  }, [projects, endpoints, endpointId, view, urlProject, project, navigate])

  const openEndpoint = useCallback(
    (id: string) => {
      navigate(`/${project}/${view}/${id}`)
    },
    [navigate, project, view],
  )

  const switchView = useCallback(
    (key: ViewKey) => {
      const ep = view !== 'versions' && endpointId ? `/${endpointId}` : ''
      navigate(`/${project}/${key}${key === 'versions' ? '' : ep}`)
    },
    [navigate, project, view, endpointId],
  )

  const toggleMock = useCallback(
    async (on: boolean) => {
      setMockOn(on)
      try {
        await api.setMockState({ enabled: on })
        toast(on ? 'Mock 已开启（dev server 即刻生效）' : 'Mock 已关闭（请求将透传真实服务）')
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), true)
        setMockOn(!on)
      }
    },
    [toast],
  )

  const selectVersion = useCallback(
    (v: number) => {
      navigate(`/${project}/versions/${v}`)
    },
    [navigate, project],
  )

  const toggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.setAttribute('data-theme', next)
    localStorage.setItem('fapi.theme', next)
    setTheme(next)
  }, [theme])

  const changeEnv = useCallback(
    (v: string) => {
      setEnv(v)
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('env', v)
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const ctx: ShellContext = {
    project,
    currentInfo,
    endpoints,
    selected,
    namedTypes,
    version,
    mockOn,
    toggleMock,
    env,
    setEnv: changeEnv,
    versionList,
    versionSel,
    selectVersion,
    view,
    openEndpoint,
    toast,
  }

  const sidebar = (
    <aside className="flex min-h-0 flex-col border-r border-bd bg-surface [grid-area:side]">
      {view === 'versions' ? (
        <VersionsSidebar list={versionList} selected={versionSel} onSelect={selectVersion} />
      ) : (
        <EndpointTree endpoints={endpoints} selectedId={endpointId} onSelect={openEndpoint} />
      )}
    </aside>
  )

  return (
    <div className="grid h-full grid-cols-[64px_272px_1fr] grid-rows-[52px_1fr] [grid-template-areas:'rail_top_top''rail_side_main']">
      {/* 图标导航 */}
      <nav aria-label="主导航" className="flex flex-col items-center gap-1 border-r border-bd bg-bg py-2.5 [grid-area:rail]">
        <svg className="mb-3.5 text-accent" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 3.4C7.3 3.4 6.5 4.6 6.5 6.2v3.2c0 1.6-.9 2.7-2.4 3.1v.4c1.5.4 2.4 1.5 2.4 3.1v3.2c0 1.6.8 2.8 2.5 2.8" />
          <path d="M15 3.4c1.7 0 2.5 1.2 2.5 2.8v3.2c0 1.6.9 2.7 2.4 3.1v.4c-1.5.4-2.4 1.5-2.4 3.1v3.2c0 1.6-.8 2.8-2.5 2.8" />
          <path d="M10.4 12h3.8m-1.9-1.7 1.9 1.7-1.9 1.7" />
        </svg>
        {NAV.map((n) => (
          <button
            key={n.key}
            title={n.label}
            aria-current={view === n.key}
            onClick={() => switchView(n.key)}
            className={`grid h-10 w-10 place-items-center rounded-[10px] transition ${view === n.key ? 'bg-surface3 text-fg' : 'text-fg3 hover:bg-surface2 hover:text-fg2'}`}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {n.icon}
            </svg>
            <span className="sr-only">{n.label}</span>
          </button>
        ))}
        <div className="flex-1" />
        <button title="设置" className="grid h-10 w-10 place-items-center rounded-[10px] text-fg3 hover:bg-surface2 hover:text-fg2">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="3.2" />
            <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
          </svg>
          <span className="sr-only">设置</span>
        </button>
      </nav>

      {/* 顶栏 */}
      <header className="flex items-center gap-2.5 border-b border-bd bg-bg px-4 [grid-area:top]">
        <select
          aria-label="项目"
          value={urlProject || project}
          onChange={(e) => navigate(`/${e.target.value}/${view}`)}
          className="h-8 rounded-lg border border-bd bg-surface2 px-2 text-[12.5px] font-semibold focus:outline-none"
        >
          {projects.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} · {p.endpointCount} 端点 · v{p.version}
            </option>
          ))}
        </select>
        {currentInfo && currentInfo.environments.length > 0 ? (
          <select aria-label="环境" value={env} onChange={(e) => setEnv(e.target.value)} className="h-8 rounded-lg border border-bd bg-surface2 px-2 font-mono text-[12.5px] focus:outline-none">
            {currentInfo.environments.map((e2) => (
              <option key={e2.name} value={e2.name}>
                {e2.name}
              </option>
            ))}
          </select>
        ) : null}
        <span className="text-[12px] text-fg3">
          同步于 <span className="font-semibold text-fg2">{currentInfo?.lastGenAt ? new Date(currentInfo.lastGenAt).toLocaleString('zh-CN', { hour12: false }) : '—'}</span>
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换到日间主题' : '切换到夜间主题'}
            title={theme === 'dark' ? '切换到日间主题' : '切换到夜间主题'}
            className="grid h-8 w-8 place-items-center rounded-lg text-fg3 transition hover:bg-surface2 hover:text-fg"
          >
            {theme === 'dark' ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 6.6 6.6 0 0 0 21 12.8z" />
              </svg>
            )}
            <span className="sr-only">切换主题</span>
          </button>
          <span className="text-[12px] text-fg2">{mockOn ? 'Mock 开' : 'Mock 关'}</span>
          <Switch on={mockOn} onChange={toggleMock} label="全局 Mock 开关" />
          <span title="当前生成版本" className="rounded-md border border-bd2 bg-surface2 px-2 py-1.5 font-mono text-[12px] font-semibold text-fg2">
            v{version || '-'}
          </span>
        </div>
      </header>

      {/* 侧栏 */}
      {sidebar}

      {/* 主区 */}
      <main className="min-h-0 overflow-auto bg-bg [grid-area:main]">
        {error ? (
          <div className="m-5 rounded-[10px] border border-delete/30 bg-delete/10 p-4">
            <div className="font-semibold text-delete">加载失败</div>
            <div className="mt-1 whitespace-pre-wrap text-fg2">{error}</div>
            <button
              className="mt-3 rounded-lg border border-bd bg-surface2 px-3 py-1.5 text-[12.5px] text-fg2 hover:text-fg"
              onClick={() => {
                setError(null)
                void api
                  .endpoints(project)
                  .then((eps) => setEndpoints(eps))
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
              }}
            >
              重试
            </button>
          </div>
        ) : loading ? (
          <div className="m-5 animate-pulse space-y-3">
            <div className="h-6 w-1/2 rounded bg-surface2" />
            <div className="h-4 w-1/3 rounded bg-surface2" />
            <div className="h-40 rounded bg-surface2" />
            <div className="h-64 rounded bg-surface2" />
          </div>
        ) : !currentInfo ? (
          <div className="m-5 rounded-[10px] border border-bd bg-surface p-10 text-center">
            <div className="font-semibold text-fg">项目「{project}」不存在或尚未生成</div>
            <div className="mt-1 text-fg2">请从顶栏选择有效的项目（生成后刷新）</div>
          </div>
        ) : (
          <div className="mx-auto max-w-[1160px] px-6 pb-10 pt-5">
            <Outlet context={ctx} />
          </div>
        )}
      </main>

      <Toasts items={toasts} />
    </div>
  )
}

/* ---------------- 版本时间线（侧栏，受控） ---------------- */

function VersionsSidebar({
  list,
  selected,
  onSelect,
}: {
  list: VersionListState | null
  selected: number | null
  onSelect: (v: number) => void
}) {
  if (!list || !list.versions.length) return <div className="p-4 text-fg3">暂无版本（执行 fapi gen 后生成）</div>
  return (
    <div className="min-h-0 flex-1 overflow-auto px-2 py-3">
      <div className="mb-2 px-1.5 text-[12px] font-semibold uppercase tracking-[.08em] text-fg3">生成版本时间线</div>
      <div className="space-y-1">
        {list.versions
          .slice()
          .reverse()
          .map((v) => (
            <button
              key={v.v}
              onClick={() => onSelect(v.v)}
              aria-selected={selected === v.v}
              className={`block w-full rounded-[10px] px-3 py-2.5 text-left transition ${selected === v.v ? 'bg-surface3' : 'hover:bg-surface2'}`}
            >
              <div className="flex items-baseline gap-2">
                <b className="font-mono text-[13px] text-fg">v{v.v}</b>
                {v.v === list.current ? <span className="rounded border border-accent/40 px-1.5 py-px text-[11px] text-accent">当前</span> : null}
              </div>
              <div className="mt-0.5 text-[11px] text-fg3">
                {new Date(v.genAt).toLocaleString('zh-CN', { hour12: false })} · doc <span className="font-mono">{v.docHash}</span>
              </div>
              <div className="mt-1.5 flex gap-1.5 font-mono text-[11px]">
                <span className="rounded border border-bd px-1.5 py-px text-post">+{v.summary.added}</span>
                {v.summary.removed ? <span className="rounded border border-bd px-1.5 py-px text-delete">-{v.summary.removed}</span> : null}
                {v.summary.changed ? <span className="rounded border border-bd px-1.5 py-px text-put">~{v.summary.changed}</span> : null}
                <span className="rounded border border-bd px-1.5 py-px text-fg3">{v.summary.endpoints} 端点</span>
              </div>
            </button>
          ))}
      </div>
    </div>
  )
}
