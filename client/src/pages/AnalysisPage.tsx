import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ANALYSIS_STATUS_LABELS,
  candidateMutation,
  isCandidateEditable,
  parseAnalysisJob,
  parseMeetingAnalysis,
  restoreAnalysisJob,
  saveAnalysisJob,
  type AnalysisItem,
  type AnalysisJob,
  type MeetingAnalysis,
} from '../domain/analysis'
import {
  KNOWLEDGE_INDEX_LABELS,
  canPublishCandidate,
  canRetryKnowledgeIndex,
  groupKnowledgeObjects,
  knowledgeCollectionDisplay,
  mergeKnowledgeObjects,
  type KnowledgeCollectionStatus,
  parseKnowledgeObject,
  parseKnowledgeObjectList,
  parseKnowledgeSearch,
  type KnowledgeObject,
  type KnowledgeSearchHit,
} from '../domain/knowledge'

const ACTIVE_STATUSES = new Set(['queued', 'running', 'retrying'])

function errorDetails(reason: unknown) {
  const raw = reason instanceof Error ? reason.message : String(reason)
  const parts = raw.split('|')
  return { code: parts.length >= 4 ? parts[0] : null, message: parts.length >= 4 ? parts.slice(3).join('|') : raw }
}

const REVIEW_LABELS = { pending: '待审核', confirmed: '已确认', rejected: '已拒绝' }

function AnalysisList({ title, items, meetingId, knowledgeObjects, onChanged }: {
  title: string
  items: AnalysisItem[]
  meetingId: string
  knowledgeObjects: KnowledgeObject[]
  onChanged: (item: AnalysisItem, action: 'update' | 'confirm' | 'reject' | 'publish', changes?: ReturnType<typeof candidateMutation>) => Promise<void>
}) {
  const navigate = useNavigate()
  return (
    <section className="analysis-section">
      <h2>{title}</h2>
      {items.length === 0 ? <div className="empty-state">暂无{title}</div> : items.map((item) => (
        <CandidateCard key={item.item_id} item={item} meetingId={meetingId} knowledgeObject={knowledgeObjects.find((object) => object.source_candidate_id === item.item_id)} navigate={navigate} onChanged={onChanged} />
      ))}
    </section>
  )
}

function CandidateCard({ item, meetingId, knowledgeObject, navigate, onChanged }: {
  item: AnalysisItem
  meetingId: string
  knowledgeObject?: KnowledgeObject
  navigate: ReturnType<typeof useNavigate>
  onChanged: (item: AnalysisItem, action: 'update' | 'confirm' | 'reject' | 'publish', changes?: ReturnType<typeof candidateMutation>) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState({ title: item.title, content: item.content, owner: item.owner ?? '', due_at: item.due_at ?? '' })
  const editable = isCandidateEditable(item)

  async function act(action: 'update' | 'confirm' | 'reject' | 'publish') {
    if (busy || (action !== 'publish' && !editable) || (action === 'publish' && item.review_status !== 'confirmed')) return
    if (action !== 'update' && !window.confirm(action === 'publish' ? '确认发布为正式知识对象吗？' : `确认${action === 'confirm' ? '通过' : '拒绝'}该候选项吗？`)) return
    setBusy(true)
    try {
      const changes = action === 'update' ? candidateMutation(item, {
        title: draft.title,
        content: draft.content,
        owner: draft.owner.trim() || null,
        due_at: draft.due_at || null,
      }) : undefined
      await onChanged(item, action, changes)
      setEditing(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className={`analysis-item review-${item.review_status}`}>
      <div className="review-heading">
        <span className="review-status">{REVIEW_LABELS[item.review_status]}</span>
        {item.reviewed_at && <small>审核完成：{new Date(item.reviewed_at).toLocaleString('zh-CN')}</small>}
      </div>
      {editing ? (
        <div className="candidate-form">
          <label>标题<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
          <label>内容<textarea value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })} /></label>
          <label>负责人<input value={draft.owner} onChange={(event) => setDraft({ ...draft, owner: event.target.value })} /></label>
          <label>截止时间<input type="datetime-local" value={draft.due_at} onChange={(event) => setDraft({ ...draft, due_at: event.target.value })} /></label>
        </div>
      ) : <><h3>{item.title || '未命名候选项'}</h3><p>{item.content}</p></>}
      <dl>
        <div><dt>候选 ID</dt><dd><code>{item.item_id}</code></dd></div>
        <div><dt>负责人</dt><dd>{item.owner ?? '待确认'}</dd></div>
        <div><dt>截止时间</dt><dd>{item.due_at ?? '待确认'}</dd></div>
        <div><dt>置信度（只读）</dt><dd>{item.confidence === null ? '待确认' : `${(item.confidence * 100).toFixed(1)}%`}</dd></div>
        <div><dt>版本</dt><dd>{item.version}</dd></div>
      </dl>
      <div className="source-links">
        <span>来源分段（只读）：</span>
        {item.source_segment_ids.length === 0 ? <em>数据异常：未提供来源</em> : item.source_segment_ids.map((segmentId) => (
          <button type="button" key={segmentId} onClick={() => navigate(`/meetings/${meetingId}/transcript?segment_id=${encodeURIComponent(segmentId)}`)}>{segmentId}</button>
        ))}
      </div>
      {editable && <div className="review-actions">
        {editing ? <>
          <button type="button" disabled={busy || !draft.content.trim()} onClick={() => void act('update')}>保存编辑</button>
          <button type="button" disabled={busy} onClick={() => setEditing(false)}>取消</button>
        </> : <button type="button" disabled={busy} onClick={() => setEditing(true)}>编辑</button>}
        <button type="button" disabled={busy || editing} onClick={() => void act('confirm')}>确认</button>
        <button className="danger-button" type="button" disabled={busy || editing} onClick={() => void act('reject')}>拒绝</button>
      </div>}
      {item.review_status === 'confirmed' && <div className="review-actions">
        <span className={`index-status status-${knowledgeObject?.index_status ?? 'pending'}`}>{KNOWLEDGE_INDEX_LABELS[knowledgeObject?.index_status ?? 'pending']}</span>
        {canPublishCandidate(item.review_status, Boolean(knowledgeObject)) && <button type="button" disabled={busy} onClick={() => void act('publish')}>正式入库</button>}
      </div>}
    </article>
  )
}

export function AnalysisPage() {
  const { meetingId = '' } = useParams()
  const [job, setJob] = useState<AnalysisJob | null>(() => restoreAnalysisJob(meetingId))
  const [analysis, setAnalysis] = useState<MeetingAnalysis | null>(null)
  const [knowledgeObjects, setKnowledgeObjects] = useState<KnowledgeObject[]>([])
  const [knowledgeStatus, setKnowledgeStatus] = useState<KnowledgeCollectionStatus>('loading')
  const [knowledgeExpanded, setKnowledgeExpanded] = useState(true)
  const [reindexingIds, setReindexingIds] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [searchHits, setSearchHits] = useState<KnowledgeSearchHit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null)
  const pollTimer = useRef(0)
  const networkFailures = useRef(0)
  const requestLocks = useRef(new Set<string>())

  const loadKnowledgeObjects = useCallback(async () => {
    setKnowledgeStatus((current) => current === 'ready' ? current : 'loading')
    try {
      const objects = parseKnowledgeObjectList(await invoke<unknown>('get_meeting_knowledge_objects', { meetingId }))
      setKnowledgeObjects(objects)
      setKnowledgeStatus('ready')
      return objects
    } catch (reason) {
      setKnowledgeStatus('error')
      throw reason
    }
  }, [meetingId])

  const loadResult = useCallback(async () => {
    const value = await invoke<unknown>('get_meeting_analysis', { meetingId })
    const next = parseMeetingAnalysis(value, meetingId)
    setAnalysis(next)
    try {
      await loadKnowledgeObjects()
    } catch (reason) {
      // Candidate review remains usable while the formal-knowledge list is unavailable.
      setError(errorDetails(reason))
    }
    return next
  }, [loadKnowledgeObjects, meetingId])

  const reviewCandidate = useCallback(async (
    item: AnalysisItem,
    action: 'update' | 'confirm' | 'reject' | 'publish',
    changes?: ReturnType<typeof candidateMutation>,
  ) => {
    const publishLock = `publish:${item.item_id}`
    if (action === 'publish' && requestLocks.current.has(publishLock)) return
    if (action === 'publish') requestLocks.current.add(publishLock)
    try {
      if (action === 'publish') {
        const published = parseKnowledgeObject(await invoke<unknown>('publish_analysis_candidate', { candidateId: item.item_id }))
        setKnowledgeObjects((current) => mergeKnowledgeObjects(current, [published]))
      } else if (action === 'update') {
        await invoke('update_analysis_candidate', { candidateId: item.item_id, payload: changes })
      } else {
        await invoke('review_analysis_candidate', {
          candidateId: item.item_id,
          action,
          version: item.version,
        })
      }
      if (action !== 'publish') await loadResult()
      setError(null)
    } catch (reason) {
      const details = errorDetails(reason)
      const conflict = details.code === 'VERSION_CONFLICT' || String(reason).includes('|409|')
      setError(conflict
        ? { code: 'VERSION_CONFLICT', message: '候选项已被其他操作更新，已刷新服务端最新数据，请重新确认。' }
        : details)
      if (conflict) await loadResult().catch(() => undefined)
    } finally {
      if (action === 'publish') requestLocks.current.delete(publishLock)
    }
  }, [loadResult])

  useEffect(() => {
    void loadKnowledgeObjects().catch((reason) => setError(errorDetails(reason)))
  }, [loadKnowledgeObjects])

  useEffect(() => {
    if (!knowledgeObjects.some((item) => item.index_status === 'queued' || item.index_status === 'indexing')) return
    const timer = window.setInterval(() => void loadKnowledgeObjects().catch((reason) => setError(errorDetails(reason))), 2_000)
    return () => window.clearInterval(timer)
  }, [knowledgeObjects, loadKnowledgeObjects])

  const refreshJob = useCallback(async (target: AnalysisJob) => {
    const value = await invoke<unknown>('get_analysis_job', { jobId: target.job_id })
    const next = parseAnalysisJob(value, meetingId)
    setJob(next)
    saveAnalysisJob(next)
    networkFailures.current = 0
    if (next.status === 'succeeded') await loadResult()
    setError(null)
    return next
  }, [loadResult, meetingId])

  useEffect(() => {
    let cancelled = false
    async function restore() {
      setLoading(true)
      const saved = restoreAnalysisJob(meetingId)
      if (!saved) {
        setLoading(false)
        return
      }
      try {
        await refreshJob(saved)
      } catch (reason) {
        if (!cancelled) setError(errorDetails(reason))
        if (saved.status === 'succeeded') {
          try { await loadResult() } catch { /* preserve any previously loaded result */ }
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void restore()
    return () => { cancelled = true }
  }, [loadResult, meetingId, refreshJob])

  useEffect(() => {
    if (!job || !ACTIVE_STATUSES.has(job.status)) return
    let cancelled = false
    const poll = async () => {
      try {
        const next = await refreshJob(job)
        if (cancelled || !ACTIVE_STATUSES.has(next.status)) return
      } catch (reason) {
        networkFailures.current = Math.min(networkFailures.current + 1, 3)
        if (!cancelled) setError(errorDetails(reason))
      }
      const delay = Math.min(10_000, 2_000 * 2 ** networkFailures.current)
      pollTimer.current = window.setTimeout(poll, delay)
    }
    pollTimer.current = window.setTimeout(poll, 2_000)
    return () => {
      cancelled = true
      window.clearTimeout(pollTimer.current)
    }
  }, [job, refreshJob])

  async function refresh() {
    if (!job || refreshing) return
    setRefreshing(true)
    try {
      await refreshJob(job)
      if (job.status === 'succeeded') await loadResult()
    } catch (reason) {
      setError(errorDetails(reason))
    } finally {
      setRefreshing(false)
    }
  }

  async function retry() {
    if (!job || job.status !== 'failed' || retrying) return
    if (!window.confirm('重新分析将再次调用真实大模型，确认继续吗？')) return
    setRetrying(true)
    try {
      const value = await invoke<unknown>('retry_analysis_job', { jobId: job.job_id })
      const next = parseAnalysisJob(value, meetingId)
      saveAnalysisJob(next)
      setJob(next)
      setError(null)
    } catch (reason) {
      setError(errorDetails(reason))
    } finally {
      setRetrying(false)
    }
  }

  async function retryKnowledgeIndex(item: KnowledgeObject) {
    const lock = `reindex:${item.id}`
    if (item.index_status !== 'failed' || requestLocks.current.has(lock)) return
    if (!window.confirm('确认重试该正式知识对象的索引任务吗？')) return
    requestLocks.current.add(lock)
    setReindexingIds((current) => new Set(current).add(item.id))
    try {
      const updated = parseKnowledgeObject(await invoke<unknown>('reindex_knowledge_object', {
        knowledgeObjectId: item.id, version: item.version, force: false,
      }))
      setKnowledgeObjects((current) => mergeKnowledgeObjects(current, [updated]))
      setError(null)
    } catch (reason) {
      setError(errorDetails(reason))
    } finally {
      requestLocks.current.delete(lock)
      setReindexingIds((current) => { const next = new Set(current); next.delete(item.id); return next })
    }
  }

  async function searchKnowledge() {
    if (!searchQuery.trim() || searching) return
    setSearching(true)
    try {
      setSearchHits(parseKnowledgeSearch(await invoke<unknown>('search_meeting_knowledge', {
        meetingId, query: searchQuery.trim(),
      })))
      setError(null)
    } catch (reason) {
      setError(errorDetails(reason))
    } finally {
      setSearching(false)
    }
  }

  const knowledgeGroups = groupKnowledgeObjects(knowledgeObjects)
  const knowledgeDisplay = knowledgeCollectionDisplay(knowledgeStatus, knowledgeObjects)

  if (loading) return <section className="page"><div className="placeholder">正在恢复会议分析任务…</div></section>

  return (
    <section className="page analysis-page">
      <div className="eyebrow">Meeting analysis</div>
      <h1>{analysis?.title ?? '会议分析'}</h1>
      <p className="meeting-id">会议 ID：{meetingId}</p>
      <Link to={`/meetings/${meetingId}/transcript`}>返回逐字稿</Link>

      {error && <div className="error-banner" role="alert">{error.code && <strong>{error.code}：</strong>}{error.message}</div>}
      {!job && <div className="empty-state">当前会议还没有分析任务，请先在逐字稿页面生成会议分析。</div>}
      {job && (
        <div className="transcript-summary">
          <div>
            <span className={`transcription-status status-${job.status}`}>{ANALYSIS_STATUS_LABELS[job.status]}</span>
            {job.updated_at && <p>更新时间：{new Date(job.updated_at).toLocaleString('zh-CN')}</p>}
          </div>
          <div className="summary-actions">
            <button type="button" disabled={refreshing} onClick={refresh}>{refreshing ? '刷新中…' : '刷新'}</button>
            {job.status === 'failed' && <button className="danger-button" type="button" disabled={retrying} onClick={retry}>{retrying ? '重新提交中…' : '重新分析'}</button>}
          </div>
        </div>
      )}
      {job && ACTIVE_STATUSES.has(job.status) && <div className="empty-state">会议分析处理中，客户端会自动刷新状态。</div>}
      {job?.status === 'failed' && <div className="empty-state">分析失败：{job.error_code ? `${job.error_code} · ` : ''}{job.error_message ?? '服务端未提供失败原因'}</div>}

      {analysis && (
        <>
          <section className="analysis-section summary-block"><h2>整体摘要</h2><p>{analysis.overall_summary}</p></section>
          <AnalysisList title="关键要点" items={analysis.key_points} meetingId={meetingId} knowledgeObjects={knowledgeObjects} onChanged={reviewCandidate} />
          <AnalysisList title="决策候选" items={analysis.decisions} meetingId={meetingId} knowledgeObjects={knowledgeObjects} onChanged={reviewCandidate} />
          <AnalysisList title="待办候选" items={analysis.action_items} meetingId={meetingId} knowledgeObjects={knowledgeObjects} onChanged={reviewCandidate} />
        </>
      )}
      <section className="analysis-section knowledge-object-section" id="formal-knowledge">
        <div className="knowledge-heading"><div><h2>正式知识对象</h2><p className="knowledge-count" role="status">{knowledgeDisplay.summary}</p></div><button type="button" onClick={() => void loadKnowledgeObjects().catch((reason) => setError(errorDetails(reason)))}>从服务端刷新</button></div>
        {knowledgeStatus === 'loading' && knowledgeDisplay.count === 0 && <div className="knowledge-loading">正在从服务端读取正式知识…</div>}
        {knowledgeStatus === 'error' && knowledgeDisplay.count === 0 && <div className="knowledge-unavailable">正式知识读取失败，请检查权限或网络后重试。</div>}
        {knowledgeDisplay.showEmptyState && <div className="empty-state">当前会议尚未发布正式知识。请先确认候选项并完成“正式入库”。</div>}
        {knowledgeDisplay.count > 0 && <details className="knowledge-disclosure" open={knowledgeExpanded} onToggle={(event) => setKnowledgeExpanded(event.currentTarget.open)}>
          <summary>查看正式知识（{knowledgeDisplay.count} 条）</summary>
          <div className="knowledge-disclosure-content">{(Object.entries({ key_point: '关键要点', decision: '决策', action_item: '待办' }) as Array<[keyof typeof knowledgeGroups, string]>).map(([category, title]) => knowledgeGroups[category].length > 0 && <div className="knowledge-group" key={category}><h3>{title}</h3>{knowledgeGroups[category].map((item) => (
          <article className="knowledge-object-card" key={item.id}>
            <div className="knowledge-heading"><h3>{item.title}</h3><span className={`index-status status-${item.index_status}`}>{KNOWLEDGE_INDEX_LABELS[item.index_status]}</span></div>
            <p>{item.content}</p>
            <p>类型：{{ key_point: '关键要点', decision: '决策', action_item: '待办' }[item.object_type]} · 负责人：{item.owner ?? '待确认'} · 截止时间：{item.due_at ?? '待确认'}</p>
            <div className="source-links">来源：{item.source_segment_ids.map((segmentId) => <Link key={segmentId} to={`/meetings/${item.meeting_id}/transcript?segment_id=${encodeURIComponent(segmentId)}`}>{segmentId}</Link>)}</div>
            {item.index_status === 'failed' && <div className="error-banner">{item.index_error_code ?? 'INDEX_FAILED'} · 索引失败，请重试</div>}
            {canRetryKnowledgeIndex(item) && <button type="button" disabled={reindexingIds.has(item.id)} onClick={() => void retryKnowledgeIndex(item)}>{reindexingIds.has(item.id) ? '重试中…' : '重试索引'}</button>}
          </article>
        ))}</div>)}</div>
        </details>}
      </section>
      <section className="analysis-section knowledge-search-section">
        <h2>真实知识检索</h2>
        <div className="knowledge-search"><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="输入非敏感检索词" onKeyDown={(event) => { if (event.key === 'Enter') void searchKnowledge() }} /><button type="button" disabled={searching || !searchQuery.trim()} onClick={() => void searchKnowledge()}>{searching ? '检索中…' : '检索'}</button></div>
        {searchHits?.length === 0 && <div className="empty-state">没有检索到已完成索引的知识</div>}
        {searchHits?.map((hit) => <article className="knowledge-object-card" key={hit.knowledge_object.id}><div className="knowledge-heading"><strong>{hit.knowledge_object.title}</strong><span>相似度 {(hit.score * 100).toFixed(1)}%</span></div><p>{hit.knowledge_object.content}</p><Link to={`/meetings/${hit.knowledge_object.meeting_id}/transcript?segment_id=${encodeURIComponent(hit.knowledge_object.source_locator.segment_id ?? '')}`}>定位逐字稿与音频来源</Link></article>)}
      </section>
    </section>
  )
}
