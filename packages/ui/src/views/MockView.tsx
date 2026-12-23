import { useEffect, useMemo, useState } from 'react'
import type { EndpointIR } from '@fapi/shared'
import { api } from '../api'
import { JsonView, SyncLine } from '../components/Shared'
import { useShell } from '../shell'
import { Button, EmptyState, MethodBadge, SectionLabel, Select, Spinner, StatusPill } from '../components/ui'

/** Mock 调试：同一 mock 引擎在服务端执行（所见即插件所拦） */

export function MockView() {
  const { project, selected: endpoint, version, mockOn, toggleMock, toast: onToast } = useShell()
  const onToggleMock = () => toggleMock(true)
  const [status, setStatus] = useState(200)
  const [delay, setDelay] = useState(120)
  const [pending, setPending] = useState(false)
  const [resp, setResp] = useState<{ status: number; ms: number; body: unknown } | null>(null)

  const seed = useMemo(() => (endpoint ? `${project}·${endpoint.id}·v${version}` : ''), [project, endpoint, version])

  useEffect(() => {
    setResp(null)
  }, [endpoint?.id])

  if (!endpoint) return <EmptyState title="未选择接口" desc="从左侧接口树选择一个端点" />
  const ep = endpoint

  const buildPath = (): string => {
    const pathParams = ep.params.filter((p) => p.in === 'path')
    const qs = ep.params
      .filter((p) => p.in === 'query')
      .map((p) => `${encodeURIComponent(p.name)}=${encodeURIComponent(p.example ?? (p.type.kind === 'primitive' && p.type.name === 'number' ? '1' : p.type.kind === 'primitive' && p.type.name === 'boolean' ? 'true' : ''))}`)
      .filter((s) => !s.endsWith('='))
    const path = pathParams.reduce((acc, p) => acc.replace(`{${p.name}}`, p.example ?? '1'), ep.path)
    return path + (qs.length ? '?' + qs.join('&') : '')
  }

  const send = async () => {
    setPending(true)
    setResp(null)
    const started = Date.now()
    try {
      const r = await api.mockRun(project, ep.id, status, delay)
      setResp({ status: r.status, ms: Date.now() - started, body: r.body })
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true)
    } finally {
      setPending(false)
    }
  }

  return (
    <section aria-label="Mock 调试">
      {mockOn ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-[10px] border border-get/20 bg-get/[0.07] p-3">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="mt-0.5 flex-none text-get" aria-hidden>
            <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />
          </svg>
          <div>
            <div className="font-semibold text-get">Mock 引擎运行中</div>
            <div className="text-fg2">
              请求在本机被 fapi 中间件接管，不会到达真实服务；响应头 <span className="font-mono">x-fapi-mock</span> 标识来源。
            </div>
          </div>
        </div>
      ) : (
        <div className="mb-4 flex items-start gap-2.5 rounded-[10px] border border-put/25 bg-put/[0.07] p-3">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="mt-0.5 flex-none text-put" aria-hidden>
            <path d="M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
            <path d="M12 9.5v4M12 16.8h.01" />
          </svg>
          <div>
            <div className="font-semibold text-put">全局 Mock 已关闭</div>
            <div className="text-fg2">dev server 将把请求透传到真实服务；此处发送不会命中 mock 引擎。</div>
          </div>
          <Button variant="ghost" className="ml-auto mt-0.5 h-7" onClick={onToggleMock}>
            开启 Mock
          </Button>
        </div>
      )}

      <div className="mb-1 flex flex-wrap items-center gap-2.5">
        <MethodBadge method={ep.method} />
        <h1 className="m-0 font-mono text-[16px] font-medium tracking-tight">{ep.path}</h1>
      </div>
      <SyncLine>
        <span className="font-mono">v{version}</span> 同步生成 <span className="text-bd2">｜</span>
        <span className="font-mono">{ep.id}</span>
      </SyncLine>

      <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-4 max-[1100px]:grid-cols-1">
        <div>
          <div className="mb-4 rounded-[14px] border border-bd bg-surface p-4">
            <div className="mb-3.5 flex gap-3">
              <div className="flex-1">
                <label className="mb-1.5 block text-[12px] font-medium text-fg2" htmlFor="mock-status">
                  响应状态
                </label>
                <Select id="mock-status" className="w-full" value={status} onChange={(e) => setStatus(Number(e.target.value))}>
                  <option value={200}>200 · 成功</option>
                  <option value={400}>400 · 参数错误</option>
                  <option value={500}>500 · 服务异常</option>
                </Select>
              </div>
              <div className="flex-1">
                <label className="mb-1.5 block text-[12px] font-medium text-fg2" htmlFor="mock-delay">
                  响应延迟（dev 拦截生效）
                </label>
                <div className="flex h-8 items-center gap-3">
                  <input
                    id="mock-delay"
                    type="range"
                    min={0}
                    max={2000}
                    step={20}
                    value={delay}
                    onChange={(e) => setDelay(Number(e.target.value))}
                    className="h-1 flex-1 accent-[var(--accent)]"
                  />
                  <output className="min-w-[56px] text-right font-mono text-[12px] text-fg2">{delay} ms</output>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11.5px] text-fg3">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />
              </svg>
              <span>
                seed = <span className="font-mono text-fg2">{seed}</span>
              </span>
              <span className="ml-auto">稳定模式：同版本返回相同数据</span>
            </div>
          </div>

          <SectionLabel>请求预览（参数取自文档默认值）</SectionLabel>
          <pre className="mb-4 overflow-auto rounded-[10px] border border-bd bg-surface p-3.5 font-mono text-[12px] leading-[1.65]">
            <span className="italic text-fg3">{`# 命中 mock · ${project}@v${version}\n`}</span>
            {`${ep.method.toUpperCase()} ${buildPath()}`}
          </pre>

          <Button variant="primary" onClick={() => void send()} disabled={pending}>
            {pending ? <Spinner /> : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />
              </svg>
            )}
            发送 Mock 请求
          </Button>

          {pending ? (
            <div className="mt-4">
              <div className="mb-2.5 flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-bd2 bg-surface2 px-2.5 py-1 font-mono text-[12px] text-fg2">
                  <Spinner /> 发送中…
                </span>
              </div>
              <div className="rounded-[10px] border border-bd bg-surface p-3.5 text-fg3">等待 mock 引擎返回…</div>
            </div>
          ) : null}

          {resp ? (
            <div className="mt-4">
              <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
                <StatusPill status={resp.status} />
                <span className="rounded-md border border-dashed border-bd2 px-2 py-1 font-mono text-[12px] text-fg2">x-fapi-mock: {project}@v{version}</span>
                <span className="text-[12px] text-fg3">
                  耗时 <b className="font-medium text-fg2">{resp.ms} ms</b> · 大小 <b className="font-medium text-fg2">{JSON.stringify(resp.body).length} B</b>
                </span>
              </div>
              <JsonView data={resp.body} className="max-h-[340px]" />
            </div>
          ) : null}
        </div>

        <div className="rounded-[14px] border border-bd bg-surface p-4">
          <MockPreview project={project} endpointId={ep.id} onToast={onToast} />
          <p className="m-0 mt-2.5 text-[12px] text-fg3">
            mock 文件 <span className="font-mono">mocks/{project}/{ep.id}.mock.ts</span> 可手改，gen 会跳过已修改文件。
          </p>
        </div>
      </div>
    </section>
  )
}

/** 该端点当前 mock body（右栏预览 + 复制） */
function MockPreview({ project, endpointId, onToast }: { project: string; endpointId: string; onToast: (t: string, e?: boolean) => void }) {
  const [body, setBody] = useState<unknown>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    setBody(null)
    setErr(null)
    let alive = true
    void api
      .mockRun(project, endpointId)
      .then((r) => {
        if (alive) setBody(r.body)
      })
      .catch((e) => {
        if (alive) setErr(e instanceof Error ? e.message : String(e))
      })
    return () => {
      alive = false
    }
  }, [project, endpointId])

  const copy = () => {
    void navigator.clipboard?.writeText(JSON.stringify(body, null, 2)).then(() => onToast('已复制 JSON'))
  }

  return (
    <>
      <div className="mb-2.5 flex items-center">
        <SectionLabel>将返回的 Mock 数据</SectionLabel>
        <button className="ml-auto grid h-7 w-7 place-items-center rounded-md text-fg3 hover:bg-surface2 hover:text-fg" title="复制 JSON" onClick={copy} disabled={body === null}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
            <rect x="9" y="9" width="12" height="12" rx="2.5" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        </button>
      </div>
      {err ? (
        <div className="rounded-[10px] border border-delete/30 bg-delete/10 p-3 text-[12px] text-delete">{err}</div>
      ) : body === null ? (
        <div className="rounded-[10px] border border-bd bg-surface p-3 text-fg3">加载中…</div>
      ) : (
        <JsonView data={body} className="max-h-[420px]" />
      )}
    </>
  )
}
