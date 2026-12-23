import { useMemo, useState } from 'react'
import type { EndpointIR, NamedTypeDef } from '@fapi/shared'
import { api } from '../api'
import { JsonView, SchemaTree, SyncLine } from '../components/Shared'
import { useShell } from '../shell'
import { EmptyState, MethodBadge, SectionLabel, Tabs } from '../components/ui'

/** 接口文档：参数表 / 请求体 / 响应结构 / Mock 示例 */

type DocTab = 'params' | 'body' | 'resp' | 'sample'

export function DocsView() {
  const { project, selected: endpoint, version, namedTypes, toast: onToast } = useShell()
  const [tab, setTab] = useState<DocTab>('params')
  const [respStatus, setRespStatus] = useState<string>('')
  const [sample, setSample] = useState<unknown>(null)
  const [sampleLoading, setSampleLoading] = useState(false)

  const currentResp = useMemo(() => {
    if (!endpoint) return null
    return endpoint.responses.find((r) => r.status === respStatus) ?? endpoint.responses[0] ?? null
  }, [endpoint, respStatus])

  if (!endpoint) return <EmptyState title="未选择接口" desc="从左侧接口树选择一个端点" />
  const ep = endpoint

  const loadSample = async () => {
    setSampleLoading(true)
    try {
      const r = await api.mockRun(project, ep.id)
      setSample(r.body)
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSampleLoading(false)
    }
  }

  const copyPath = () => {
    void navigator.clipboard?.writeText(ep.path).then(
      () => onToast(`已复制：${ep.path}`),
      () => onToast('复制失败', true),
    )
  }

  return (
    <section aria-label="接口文档">
      <div className="flex flex-wrap items-center gap-2.5">
        <MethodBadge method={ep.method} />
        <h1 className="m-0 font-mono text-[16px] font-medium tracking-tight">{ep.path}</h1>
        {ep.deprecated ? <span className="rounded-md border border-put/40 bg-put/10 px-2 py-0.5 text-[11px] text-put">文档已标记废弃</span> : null}
        <span className="flex-1" />
        <button className="grid h-7 w-7 place-items-center rounded-md text-fg3 hover:bg-surface2 hover:text-fg" title="复制路径" onClick={copyPath}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
            <rect x="9" y="9" width="12" height="12" rx="2.5" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        </button>
      </div>
      <SyncLine>
        <span className="font-mono">v{version}</span> 同步生成 <span className="text-bd2">｜</span>
        <span className="font-mono">{ep.id}</span>
      </SyncLine>
      {ep.description ? <p className="mb-5 mt-0 max-w-[72ch] text-fg2">{ep.description}</p> : null}

      <Tabs<DocTab>
        tabs={[
          { key: 'params', label: '请求参数' },
          ...(ep.body ? [{ key: 'body' as const, label: '请求体' }] : []),
          { key: 'resp', label: '响应结构' },
          { key: 'sample', label: 'Mock 示例' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'params' ? <ParamsTable ep={ep} /> : null}

      {tab === 'body' && ep.body ? (
        <div>
          <SectionLabel>application/json</SectionLabel>
          <div className="rounded-[14px] border border-bd bg-surface p-4">
            <SchemaTree type={ep.body.type} named={namedTypes} />
          </div>
        </div>
      ) : null}

      {tab === 'resp' && currentResp ? (
        <div>
          <div className="mb-3 flex gap-1.5">
            {ep.responses.map((r) => (
              <button
                key={r.status}
                onClick={() => setRespStatus(r.status)}
                aria-pressed={r.status === currentResp.status}
                className={`rounded border px-2 py-1.5 font-mono text-[12px] transition ${
                  r.status === currentResp.status ? 'border-bd2 bg-surface3 text-fg' : 'border-bd text-fg3 hover:text-fg2'
                }`}
              >
                {r.status}
              </button>
            ))}
          </div>
          <div className="rounded-[14px] border border-bd bg-surface p-4">
            <SchemaTree type={currentResp.type} named={namedTypes} />
          </div>
        </div>
      ) : null}

      {tab === 'sample' ? (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <SectionLabel>由 mock 引擎按当前版本 seed 生成的示例</SectionLabel>
            <button className="h-7 rounded-lg border border-bd bg-surface2 px-3 text-[12px] text-fg2 hover:text-fg" onClick={() => void loadSample()} disabled={sampleLoading}>
              {sampleLoading ? '生成中…' : sample ? '重新生成' : '生成示例'}
            </button>
          </div>
          {sample ? <JsonView data={sample} className="max-h-[420px]" /> : <div className="rounded-[10px] border border-bd bg-surface p-3.5 text-fg3">点击「生成示例」查看当前版本 mock 数据</div>}
        </div>
      ) : null}
    </section>
  )
}

function ParamsTable({ ep }: { ep: EndpointIR }) {
  if (!ep.params.length) {
    return (
      <div className="rounded-[14px] border border-bd bg-surface p-4 text-fg2">
        该端点没有 path / query / header 参数。
      </div>
    )
  }
  return (
    <table className="w-full border-collapse text-[12.5px]">
      <thead>
        <tr>
          {['名称', '位置', '类型', '必填', '说明'].map((h) => (
            <th key={h} className="border-b border-bd px-2.5 py-2 text-left text-[12px] font-semibold uppercase tracking-[.08em] text-fg3">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ep.params.map((p) => (
          <tr key={`${p.in}·${p.name}`}>
            <td className="border-b border-bd px-2.5 py-2 font-mono text-fg">{p.name}</td>
            <td className="border-b border-bd px-2.5 py-2">
              <span className="rounded border border-bd px-1.5 py-px font-mono text-[11px] text-fg3">{p.in}</span>
            </td>
            <td className="border-b border-bd px-2.5 py-2 font-mono text-[12px] text-get">{p.type.kind === 'primitive' ? (p.type.enum?.length ? p.type.enum.join(' | ') : p.type.name) : p.type.kind}</td>
            <td className="border-b border-bd px-2.5 py-2">
              {p.required ? <span className="text-[12px] text-put">必填</span> : <span className="text-[12px] text-fg3">可选</span>}
            </td>
            <td className="border-b border-bd px-2.5 py-2 text-fg2">{p.description ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
