import { useEffect, useMemo, useState } from 'react'
import type { EndpointIR, ProjectAuthConfig } from '@fapi/shared'
import { api, type ProjectInfo } from '../api'
import { KVEditor, JsonView } from '../components/Shared'
import { useShell } from '../shell'
import { Button, EmptyState, MethodBadge, Modal, SectionLabel, Select, Spinner, StatusPill } from '../components/ui'

/** 真实请求：经本地服务白名单代理转发（无跨域限制） */

interface HistoryRow {
  id: number
  method: string
  path: string
  env: string
  status: number | string
  timeMs: number
  sizeBytes: number
  body: unknown
  logs?: string[]
}

const HISTORY_KEY = 'fapi.request-history'

function loadHistory(): Record<string, HistoryRow[]> {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '{}') as Record<string, HistoryRow[]>
  } catch {
    return {}
  }
}

export function RequestView() {
  const { project, selected: endpoint, env, setEnv: onEnvChange, toast: onToast, currentInfo } = useShell()
  const envs = currentInfo?.environments ?? []
  const [method, setMethod] = useState('GET')
  const [path, setPath] = useState('')
  const [tab, setTab] = useState<'params' | 'headers' | 'body'>('params')
  const [params, setParams] = useState<[string, string][]>([])
  const [headers, setHeaders] = useState<[string, string][]>([['Authorization', 'Bearer dev-token-****'], ['Content-Type', 'application/json']])
  const [bodyText, setBodyText] = useState('')
  const [pending, setPending] = useState(false)
  const [resp, setResp] = useState<{ status: number | string; timeMs: number; sizeBytes: number; headers: Record<string, string>; body: unknown; logs?: string[] } | null>(null)
  const [history, setHistory] = useState<HistoryRow[]>(() => loadHistory()[project] ?? [])
  /* 全局认证与发送前脚本（.fapi/auth-config.json，按项目命名空间，不入库） */
  const [authOpen, setAuthOpen] = useState(false)
  const [authHeaders, setAuthHeaders] = useState<[string, string][]>([])
  const [authScript, setAuthScript] = useState('')
  const [authSaving, setAuthSaving] = useState(false)

  useEffect(() => {
    let alive = true
    void api
      .authConfig()
      .then((all) => {
        if (!alive) return
        const cfg = (all[project] ?? {}) as ProjectAuthConfig
        setAuthHeaders(Object.entries(cfg.headers ?? {}).map(([k, v]) => [k, v]))
        setAuthScript(cfg.preRequestScript ?? '')
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [project])

  const saveAuth = async () => {
    setAuthSaving(true)
    try {
      const headers = Object.fromEntries(authHeaders.filter(([k]) => k.trim() !== ''))
      const r = await api.saveAuthConfig(project, headers, authScript)
      onToast('认证与脚本已保存（立即对所有真实请求生效）')
      setAuthHeaders(Object.entries(r.headers ?? {}).map(([k, v]) => [k, v]))
      setAuthScript(r.preRequestScript ?? '')
      setAuthOpen(false)
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true)
    } finally {
      setAuthSaving(false)
    }
  }

  const envInfo = envs.find((e) => e.name === env)

  useEffect(() => {
    setHistory(loadHistory()[project] ?? [])
  }, [project])

  // 端点变化 → 预填请求
  const ep = endpoint
  useEffect(() => {
    if (!ep) return
    setMethod(ep.method.toUpperCase())
    const defaults: [string, string][] = ep.params
      .filter((p) => p.in === 'path' || p.in === 'query')
      .map((p) => [p.name, p.example ?? (p.type.kind === 'primitive' && p.type.name === 'number' ? '1' : p.type.kind === 'primitive' && p.type.name === 'boolean' ? 'true' : '')])
    setParams(defaults)
    const h: [string, string][] = [['Content-Type', 'application/json']]
    const auth = ep.params.find((p) => p.in === 'header')
    if (auth) h.unshift(['Authorization', auth.example ?? 'Bearer ***'])
    setHeaders(h)
    setTab(defaults.length ? 'params' : ep.body ? 'body' : 'headers')
    if (ep.body) {
      const sample = sampleBody(ep)
      setBodyText(JSON.stringify(sample, null, 2))
    } else setBodyText('')
    setResp(null)
  }, [ep?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const urlPreview = useMemo(() => {
    if (!ep) return ''
    let p = ep.path
    for (const [k, v] of params) {
      if (ep.params.find((x) => x.name === k)?.in === 'path') p = p.replace(`{${k}}`, v || `{${k}}`)
    }
    return `${envInfo?.baseURL ?? ''}${p}`
  }, [ep, params, envInfo])

  if (!ep || !envInfo) return <EmptyState title="未选择接口" desc="从左侧接口树选择一个端点，并在顶栏选择环境" />

  const send = async () => {
    setPending(true)
    setResp(null)
    try {
      const query: Record<string, string> = {}
      for (const [k, v] of params) {
        if (ep.params.find((x) => x.name === k)?.in === 'query' && v !== '') query[k] = v
      }
      const hdrs: Record<string, string> = {}
      for (const [k, v] of headers) if (k && v) hdrs[k] = v
      let body: unknown
      if (ep.body && bodyText.trim()) {
        try {
          body = JSON.parse(bodyText)
        } catch {
          throw new Error('请求体不是合法 JSON')
        }
      }
      const r = await api.proxy({ project, env, method, path: ep.path, query, headers: hdrs, body })
      setResp(r)
      const row: HistoryRow = { id: Date.now(), method, path: ep.path, env, status: r.status, timeMs: r.timeMs, sizeBytes: r.sizeBytes, body: r.body, logs: r.logs }
      const next = [row, ...history].slice(0, 20)
      setHistory(next)
      const all = loadHistory()
      all[project] = next
      localStorage.setItem(HISTORY_KEY, JSON.stringify(all))
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const payload = (err as { payload?: { logs?: string[]; message?: string; error?: string } }).payload
      onToast(message.split('\n')[0], true)
      setResp({ status: 'ERR', timeMs: 0, sizeBytes: 0, headers: {}, body: { error: payload?.error ?? 'request failed', detail: message }, logs: payload?.logs })
    } finally {
      setPending(false)
    }
  }

  const replay = (row: HistoryRow) => {
    setResp({ status: row.status, timeMs: row.timeMs, sizeBytes: row.sizeBytes, headers: {}, body: row.body })
  }

  const isErr = resp !== null && !(typeof resp.status === 'number' && resp.status >= 200 && resp.status < 300)

  return (
    <section aria-label="真实请求">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="请求方法" value={method} onChange={(e) => setMethod(e.target.value)} className="w-[92px] font-mono font-semibold">
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </Select>
        <input
          aria-label="请求地址"
          value={urlPreview}
          readOnly
          spellCheck={false}
          className="h-9 min-w-0 flex-1 rounded-[9px] border border-bd bg-surface px-3 font-mono text-[12.5px] focus:outline-none"
        />
        <Button variant="primary" className="h-9" onClick={() => void send()} disabled={pending}>
          {pending ? <Spinner /> : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              <path d="m21.5 2.5-10 10M21.5 2.5 15 21.5l-3.5-9-9-3.5z" />
            </svg>
          )}
          发送
        </Button>
        <Button variant="ghost" className="h-9" onClick={() => setAuthOpen(true)} title="全局认证头与发送前脚本">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="4" y="10.5" width="16" height="10" rx="2" />
            <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
          </svg>
          认证与脚本
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-3.5 text-[12px] text-fg3">
        <span>经本机代理 <span className="font-mono">127.0.0.1:7777</span> 转发，无跨域限制</span>
        <span>
          目标 <span className="font-mono">{envInfo.baseURL}</span>（来自环境白名单）
        </span>
        <span className="ml-auto flex items-center gap-1">
          环境
          <Select aria-label="切换环境" value={env} onChange={(e) => onEnvChange(e.target.value)} className="h-7 font-mono">
            {envs.map((e2) => (
              <option key={e2.name} value={e2.name}>
                {e2.name}
              </option>
            ))}
          </Select>
        </span>
      </div>

      <div className="mb-4 mt-4 flex gap-0.5 border-b border-bd">
        {(['params', 'headers', 'body'] as const).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`-mb-px rounded-t-md border-b-2 px-3 py-2 text-[12.5px] font-medium transition ${tab === k ? 'border-accent text-fg' : 'border-transparent text-fg3 hover:text-fg2'}`}
          >
            {k === 'params' ? 'Params' : k === 'headers' ? 'Headers' : 'Body'}
          </button>
        ))}
      </div>
      {tab === 'params' ? (
        ep.params.filter((p) => p.in === 'path' || p.in === 'query').length ? (
          <KVEditor rows={params} onChange={setParams} />
        ) : (
          <div className="rounded-[10px] border border-bd bg-surface p-3.5 text-fg2">该端点没有可填参数。</div>
        )
      ) : null}
      {tab === 'headers' ? <KVEditor rows={headers} onChange={setHeaders} /> : null}
      {tab === 'body' ? (
        ep.body ? (
          <textarea
            aria-label="请求体 JSON"
            rows={9}
            spellCheck={false}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            className="w-full rounded-[10px] border border-bd bg-surface2 p-3 font-mono text-[12px] focus:outline-none"
          />
        ) : (
          <div className="rounded-[10px] border border-bd bg-surface p-3.5 text-fg2">该端点无请求体。</div>
        )
      ) : null}

      {resp ? (
        <div className="mt-4">
          {resp.logs?.length ? (
            <div className="mb-3 rounded-[10px] border border-bd bg-surface p-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[.08em] text-fg3">脚本日志（console）</div>
              <pre className="m-0 whitespace-pre-wrap font-mono text-[12px] leading-[1.6] text-fg2">{resp.logs.join('\n')}</pre>
            </div>
          ) : null}
          {isErr ? (
            <div className="mb-3 flex items-start gap-2.5 rounded-[10px] border border-put/25 bg-put/[0.07] p-3">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="mt-0.5 flex-none text-put" aria-hidden>
                <path d="M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
                <path d="M12 9.5v4M12 16.8h.01" />
              </svg>
              <div>
                <div className="font-semibold text-put">{String(resp.status)} —— 请求未成功</div>
                <div className="text-fg2">可检查环境可达性、参数取值，或切换环境重试；详细原因见下方响应体。</div>
              </div>
            </div>
          ) : null}
          <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
            <StatusPill status={resp.status} />
            <span className="text-[12px] text-fg3">
              耗时 <b className="font-medium text-fg2">{resp.timeMs} ms</b> · 大小 <b className="font-medium text-fg2">{resp.sizeBytes} B</b> · {env} 环境
            </span>
          </div>
          <JsonView data={resp.body} className="max-h-[340px]" />
        </div>
      ) : null}

      <Modal open={authOpen} title="全局认证与发送前脚本" onClose={() => setAuthOpen(false)}>
        <p className="m-0 mb-3 text-[12px] text-fg3">
          随本项目所有真实请求生效。头合并顺序（后覆盖前）：全局认证 → 环境配置 → 请求级 Headers；脚本最后执行，可再修改请求。
        </p>
        <SectionLabel>全局认证头</SectionLabel>
        <KVEditor rows={authHeaders} onChange={setAuthHeaders} keyPlaceholder="Header 名" valuePlaceholder="值（支持 Bearer xxx）" />
        <div className="mt-4">
          <SectionLabel>发送前脚本（node vm 沙箱，2 秒超时）</SectionLabel>
          <textarea
            aria-label="发送前脚本"
            rows={7}
            spellCheck={false}
            value={authScript}
            onChange={(e) => setAuthScript(e.target.value)}
            placeholder={'// 可通过 request 修改本次请求\n// request.headers[\'Authorization\'] = \'Bearer \' + computeToken()\n// request.query.page = \'1\'\n// request.body = { ...request.body, ts: Date.now() }'}
            className="w-full rounded-[10px] border border-bd bg-surface2 p-3 font-mono text-[12px] focus:outline-none"
          />
          <p className="m-0 mt-1.5 text-[11.5px] text-fg3">
            可用对象：<span className="font-mono">request</span>（method/path/query/headers/body）、<span className="font-mono">environment</span>（name/baseURL）与 <span className="font-mono">console</span>（log/info/warn/error/debug，日志随响应回传显示）。脚本执行失败会中止请求并提示。
          </p>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setAuthOpen(false)}>
            取消
          </Button>
          <Button variant="primary" onClick={() => void saveAuth()} disabled={authSaving}>
            {authSaving ? '保存中…' : '保存'}
          </Button>
        </div>
      </Modal>

      {history.length ? (
        <div className="mt-5 rounded-[14px] border border-bd bg-surface p-4">
          <div className="mb-2.5 text-[12px] font-semibold uppercase tracking-[.08em] text-fg3">请求历史（本地保存，点击回放响应）</div>
          <div className="flex flex-col gap-0.5">
            {history.map((h) => (
              <button key={h.id} onClick={() => replay(h)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-surface2">
                <MethodBadge method={h.method} className="min-w-[44px]" />
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg2">{h.path}</span>
                <span className={`font-mono text-[12px] font-semibold ${typeof h.status === 'number' && h.status < 300 ? 'text-post' : 'text-delete'}`}>{String(h.status)}</span>
                <span className="text-[12px] text-fg3">{h.timeMs} ms</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}

/** 根据请求体 schema 生成示例 JSON（无 $ref 展开，仅示意默认值） */
function sampleBody(ep: EndpointIR): unknown {
  const t = ep.body?.type
  const build = (type: typeof t, depth = 0): unknown => {
    if (!type || depth > 4) return null
    switch (type.kind) {
      case 'object': {
        const out: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(type.properties)) {
          if (!type.required.includes(k) && depth > 0) continue
          out[k] = build(v, depth + 1)
        }
        return out
      }
      case 'array':
        return [build(type.item, depth + 1)]
      case 'primitive':
        if (type.enum?.length) return type.enum[0]
        if (type.name === 'number') return 1
        if (type.name === 'boolean') return true
        return ''
      case 'ref':
        return null
      default:
        return null
    }
  }
  return build(t)
}

void MethodBadge
