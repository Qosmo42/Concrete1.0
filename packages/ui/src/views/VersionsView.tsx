import { useEffect, useMemo, useState } from 'react'
import type { EndpointIR } from '@fapi/shared'
import { api } from '../api'
import { Button, Chip, MethodBadge, Modal, Panel } from '../components/ui'
import { useShell } from '../shell'

/** 版本管理：跟随侧栏选中的版本，展示「上一版 → 选中版」的结构化 diff + 回滚 */

interface DiffResult {
  from: number
  to: number
  added: EndpointIR[]
  removed: EndpointIR[]
  changed: { id: string; method: string; path: string; fields: { path: string; from: string; to: string }[] }[]
}

export function VersionsView() {
  const { project, versionList, versionSel: selectedV, toast: onToast } = useShell()
  const [diff, setDiff] = useState<DiffResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState<'all' | 'add' | 'del' | 'mod'>('all')
  const [openRows, setOpenRows] = useState<Set<string>>(new Set())
  const [rollbackTarget, setRollbackTarget] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  const to = selectedV ?? 0
  const against = Math.max(1, to - 1)

  useEffect(() => {
    if (to <= 1) return
    setLoading(true)
    setOpenRows(new Set())
    let alive = true
    void api
      .versionDiff(project, to, against)
      .then((d) => {
        if (alive) setDiff(d)
      })
      .catch((err) => {
        if (alive) setDiff(null)
        onToast(err instanceof Error ? err.message : String(err), true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [project, to, against, onToast])

  const counts = useMemo(() => {
    if (!diff) return { all: 0, add: 0, del: 0, mod: 0 }
    return {
      all: diff.added.length + diff.removed.length + diff.changed.length,
      add: diff.added.length,
      del: diff.removed.length,
      mod: diff.changed.length,
    }
  }, [diff])

  const doRollback = async () => {
    if (rollbackTarget === null) return
    setBusy(true)
    try {
      const r = await api.rollback(project, rollbackTarget)
      onToast(`已回滚到 v${rollbackTarget}（${r.restoredFiles} 个文件还原），重新 gen 可恢复最新版`)
      setRollbackTarget(null)
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true)
    } finally {
      setBusy(false)
    }
  }

  if (to <= 1) {
    return (
      <div className="rounded-[14px] border border-bd bg-surface p-6 text-fg2">
        v1 是初始版本，没有可对比的上一版。在左侧时间线选择 v2 及之后的版本查看变更。
      </div>
    )
  }
  if (loading) {
    return (
      <div className="animate-pulse space-y-3">
        <div className="h-6 w-1/3 rounded bg-surface2" />
        <div className="h-14 rounded bg-surface2" />
        <div className="h-14 rounded bg-surface2" />
      </div>
    )
  }
  if (!diff) return <div className="rounded-[14px] border border-bd bg-surface p-6 text-fg2">暂无变更数据。</div>

  const show = (k: 'all' | 'add' | 'del' | 'mod'): boolean => filter === 'all' || filter === k
  const rollbackTo = Math.max(1, to - 1)

  return (
    <section aria-label="版本管理">
      <div className="mb-1 flex items-center gap-3">
        <h1 className="m-0 text-[15px] font-semibold tracking-tight">
          v{diff.from} → v{diff.to} 变更
          {versionList && diff.to === versionList.current ? (
            <span className="ml-2 rounded border border-accent/40 px-1.5 py-0.5 align-middle text-[11px] font-normal text-accent">当前版本</span>
          ) : null}
        </h1>
        <span className="flex-1" />
        {versionList ? (
          <Button variant="danger" className="h-8" onClick={() => setRollbackTarget(rollbackTo)} disabled={rollbackTo >= versionList.current}>
            回滚到 v{rollbackTo}
          </Button>
        ) : null}
      </div>
      <div className="mb-4 text-[12px] text-fg3">
        每次 <span className="font-mono">fapi gen</span> 生成一个版本，快照存放于 <span className="font-mono">.fapi/history/</span>，默认保留最近 10 版
      </div>

      <div className="mb-4 flex gap-1.5">
        {([['all', '全部'], ['add', '新增'], ['del', '移除'], ['mod', '修改']] as const).map(([k, label]) => (
          <Chip key={k} active={filter === k} onClick={() => setFilter(k)}>
            {label} {counts[k]}
          </Chip>
        ))}
      </div>

      {show('add')
        ? diff.added.map((e) => <DiffRow key={`add-${e.id}`} kind="add" method={e.method} path={e.path} summary="新增端点" />)
        : null}
      {show('del')
        ? diff.removed.map((e) => <DiffRow key={`del-${e.id}`} kind="del" method={e.method} path={e.path} summary="端点已从文档移除" />)
        : null}
      {show('mod')
        ? diff.changed.map((c) => (
            <DiffRow
              key={`mod-${c.id}`}
              kind="mod"
              method={c.method}
              path={c.path}
              fields={c.fields}
              fromV={diff.from}
              toV={diff.to}
              summary={`${c.fields.length} 处字段变更`}
              open={openRows.has(c.id)}
              onToggle={() => {
                const next = new Set(openRows)
                if (next.has(c.id)) next.delete(c.id)
                else next.add(c.id)
                setOpenRows(next)
              }}
            />
          ))
        : null}

      {counts.all === 0 ? <Panel className="p-5 text-fg2">v{diff.from} → v{diff.to} 之间无端点变更。</Panel> : null}

      <Modal open={rollbackTarget !== null} title={`回滚到 v${rollbackTarget ?? ''}？`} onClose={() => setRollbackTarget(null)}>
        <p className="m-0 text-[12.5px] text-fg2">
          将把生成文件还原到 v{rollbackTarget} 快照（src/api/ 与 mocks/ 下）。当前版本快照仍保留在历史中，可随时再次 gen。
        </p>
        <p className="mt-1.5 text-[12.5px] text-fg3">此操作不回滚接口元数据，UI 仍显示最新文档。</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRollbackTarget(null)}>
            取消
          </Button>
          <Button variant="danger" onClick={() => void doRollback()} disabled={busy}>
            {busy ? '回滚中…' : '确认回滚'}
          </Button>
        </div>
      </Modal>
    </section>
  )
}

function DiffRow({
  kind,
  method,
  path,
  summary,
  fields,
  fromV,
  toV,
  open,
  onToggle,
}: {
  kind: 'add' | 'del' | 'mod'
  method: string
  path: string
  summary: string
  fields?: { path: string; from: string; to: string }[]
  fromV?: number
  toV?: number
  open?: boolean
  onToggle?: () => void
}) {
  const mark = kind === 'add' ? '+' : kind === 'del' ? '-' : '~'
  const color = kind === 'add' ? 'text-post bg-post/10' : kind === 'del' ? 'text-delete bg-delete/10' : 'text-put bg-put/10'
  const border = kind === 'add' ? 'border-post/30' : kind === 'del' ? 'border-delete/30' : 'border-put/25'
  const expandable = Boolean(fields?.length)
  return (
    <div className={`mb-2 rounded-[10px] border bg-surface ${border}`}>
      <button
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
        onClick={onToggle}
        disabled={!expandable}
        style={{ cursor: expandable ? 'pointer' : 'default' }}
      >
        <span className={`grid h-5 w-5 flex-none place-items-center rounded-md font-mono text-[13px] font-bold ${color}`}>{mark}</span>
        <MethodBadge method={method} />
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg">{path}</span>
        <span className="text-right text-[12px] text-fg3">{summary}</span>
        {expandable ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className={`text-fg3 transition-transform ${open ? 'rotate-180' : ''}`}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        ) : null}
      </button>
      {expandable && open ? (
        <div className="px-3 pb-3">
          <table className="w-full border-collapse font-mono text-[12px]">
            <thead>
              <tr>
                {['字段路径', `v${fromV ?? ''}`, `v${toV ?? ''}`].map((h) => (
                  <th key={h} className="border-t border-bd px-2 py-1.5 text-left text-fg3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields!.map((f) => (
                <tr key={f.path}>
                  <td className="border-t border-bd px-2 py-1.5 text-fg2">{f.path}</td>
                  <td className="border-t border-bd px-2 py-1.5 text-fg3 line-through decoration-delete/60">{f.from}</td>
                  <td className="border-t border-bd px-2 py-1.5 text-post">{f.to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
