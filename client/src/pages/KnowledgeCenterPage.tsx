import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorNotice, LoadMoreButton } from '../components/PageFeedback'

type Locator = {
  segment_id?: string
}

type KnowledgeObject = {
  id: string
  title: string
  object_type: string
  meeting_id: string
  classification: string
  version: number
  index_status: string
  is_active: boolean
  updated_at: string
  source_locator: Locator
}

type KnowledgePage = {
  items: KnowledgeObject[]
  next_cursor: string | null
}

type KnowledgeCommand =
  | 'reindex_knowledge_object'
  | 'deactivate_knowledge_object'
  | 'reactivate_knowledge_object'

function mergeObjects(current: KnowledgeObject[], incoming: KnowledgeObject[]) {
  return [...new Map([...current, ...incoming].map((item) => [item.id, item])).values()]
}

function objectQuery(params: URLSearchParams, cursor?: string | null) {
  return {
    cursor: cursor ?? undefined,
    meetingId: params.get('meeting_id') ?? undefined,
    objectType: params.get('object_type') ?? undefined,
    indexStatus: params.get('index_status') ?? undefined,
    includeInactive: params.get('include_inactive') === 'true',
    limit: 20,
  }
}

function sourcePath(item: KnowledgeObject) {
  const segmentId = item.source_locator.segment_id
  if (!segmentId) return `/meetings/${encodeURIComponent(item.meeting_id)}/transcript`
  return `/meetings/${encodeURIComponent(item.meeting_id)}/transcript?segment_id=${encodeURIComponent(segmentId)}`
}

function KnowledgeActions({
  item,
  busy,
  onCommand,
}: {
  item: KnowledgeObject
  busy: boolean
  onCommand: (item: KnowledgeObject, command: KnowledgeCommand) => void
}) {
  return (
    <footer className="knowledge-actions">
      <Link to={`/meetings/${encodeURIComponent(item.meeting_id)}`}>所属会议</Link>
      <Link to={sourcePath(item)}>定位来源</Link>
      {item.index_status === 'failed' && (
        <button type="button" disabled={busy} onClick={() => onCommand(item, 'reindex_knowledge_object')}>
          重新索引
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onCommand(item, item.is_active ? 'deactivate_knowledge_object' : 'reactivate_knowledge_object')}
      >
        {item.is_active ? '停用' : '重新启用'}
      </button>
    </footer>
  )
}

function KnowledgeList({
  items,
  busyId,
  onCommand,
}: {
  items: KnowledgeObject[]
  busyId: string | null
  onCommand: (item: KnowledgeObject, command: KnowledgeCommand) => void
}) {
  return (
    <div className="knowledge-list">
      {items.map((item) => (
        <article className="knowledge-list-card" key={item.id}>
          <header>
            <h2>{item.title}</h2>
            <span>{item.index_status}</span>
          </header>
          <p>
            {item.object_type} · {item.classification} · 版本 {item.version} ·{' '}
            {item.is_active ? '有效' : '已失效'}
          </p>
          <small>更新：{item.updated_at}</small>
          <KnowledgeActions item={item} busy={busyId === item.id} onCommand={onCommand} />
        </article>
      ))}
    </div>
  )
}

export function KnowledgeCenterPage() {
  const [params] = useSearchParams()
  const [items, setItems] = useState<KnowledgeObject[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(
    async (more = false) => {
      if (more && (!nextCursor || loadingMore)) return
      if (more) setLoadingMore(true)
      try {
        const page = await invoke<KnowledgePage>(
          'list_knowledge_objects',
          objectQuery(params, more ? nextCursor : null),
        )
        setItems((current) => (more ? mergeObjects(current, page.items) : page.items))
        setNextCursor(page.next_cursor)
        setError('')
      } catch {
        setError('读取正式知识失败，请重试。')
      } finally {
        if (more) setLoadingMore(false)
      }
    },
    [loadingMore, nextCursor, params],
  )

  useEffect(() => {
    setItems([])
    setNextCursor(null)
    void load()
  }, [params])

  async function mutate(item: KnowledgeObject, command: KnowledgeCommand) {
    if (busyId) return
    setBusyId(item.id)
    try {
      const payload = command === 'reindex_knowledge_object'
        ? { knowledgeObjectId: item.id, version: item.version, force: true }
        : { knowledgeObjectId: item.id, expectedVersion: item.version }
      await invoke(command, payload)
      await load()
    } catch (reason) {
      setError(
        String(reason).includes('VERSION_CONFLICT') || String(reason).includes('|409|')
          ? '数据已更新，请刷新后重试。'
          : '操作未完成，请重试。',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="page knowledge-center-page">
      <div className="page-heading-actions">
        <div>
          <h1>正式知识中心</h1>
          <p>查看来源、索引状态和有效性。</p>
        </div>
        <Link to={`/qa?${params.toString()}`}>基于当前筛选问答</Link>
      </div>

      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <KnowledgeList items={items} busyId={busyId} onCommand={(item, command) => void mutate(item, command)} />

      {!items.length && !error && <EmptyState>当前筛选没有正式知识。</EmptyState>}

      {nextCursor && <LoadMoreButton loading={loadingMore} onLoadMore={() => void load(true)} />}
    </section>
  )
}
