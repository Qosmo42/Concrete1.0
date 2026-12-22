import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  CAPTURE_STATE_LABELS,
  INGEST_STATUS_LABELS,
  SYNC_STATE_LABELS,
  TASK_STATUS_LABELS,
  mergeMeetings,
  parseMeetingList,
  type MeetingListFilters,
  type MeetingListItem,
} from '../domain/meeting'

const PAGE_SIZE = 20
const EMPTY_FILTERS: MeetingListFilters = {
  capture_state: null,
  sync_state: null,
  ingest_status: null,
}

function safeError(reason: unknown) {
  const code = String(reason).split('|', 1)[0]
  if (code === 'NETWORK_ERROR') return '暂时无法连接会议服务，请稍后重试。'
  if (code === 'INVALID_RESPONSE') return '会议服务返回的数据格式无效，请稍后重试。'
  return '读取会议列表失败，请稍后重试。'
}

function formatDateTime(value: string | null) {
  if (!value) return '尚未结束'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间不可用' : date.toLocaleString('zh-CN')
}

function MeetingCard({ item }: { item: MeetingListItem }) {
  return (
    <article className="meeting-card">
      <div className="meeting-card-heading">
        <div>
          <h2>{formatDateTime(item.started_at)}</h2>
          <p>结束：{formatDateTime(item.ended_at)} · 时区：{item.source_timezone}</p>
        </div>
        <span className="classification-badge">{item.classification}</span>
      </div>
      <dl className="meeting-status-grid">
        <div><dt>录制状态</dt><dd>{CAPTURE_STATE_LABELS[item.capture_state]}</dd></div>
        <div><dt>同步状态</dt><dd>{SYNC_STATE_LABELS[item.sync_state]}</dd></div>
        <div><dt>入库状态</dt><dd>{INGEST_STATUS_LABELS[item.ingest_status]}</dd></div>
        <div><dt>音频数量</dt><dd>{item.audio_count} 个</dd></div>
        <div className="wide"><dt>最新任务</dt><dd>{item.latest_task ? `${item.latest_task.task_type} · ${TASK_STATUS_LABELS[item.latest_task.status]} · ${item.latest_task.progress}%` : '暂无处理任务'}</dd></div>
      </dl>
      {item.requires_review && <p className="review-notice">此会议需要人工审核。</p>}
      <Link className="meeting-detail-link" to={`/meetings/${encodeURIComponent(item.id)}`}>查看会议详情</Link>
    </article>
  )
}

export function MeetingsPage() {
  const [filters, setFilters] = useState<MeetingListFilters>(EMPTY_FILTERS)
  const [meetings, setMeetings] = useState<MeetingListItem[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestActive = useRef(false)
  const initialLoad = useRef(false)

  const load = useCallback(async (replace: boolean) => {
    if (requestActive.current || (!replace && !nextCursor)) return
    requestActive.current = true
    setLoading(true)
    setError(null)
    try {
      const result = parseMeetingList(await invoke<unknown>('list_meetings', {
        cursor: replace ? null : nextCursor,
        filters,
        limit: PAGE_SIZE,
      }))
      setMeetings((current) => replace ? result.items : mergeMeetings(current, result.items))
      setNextCursor(result.next_cursor)
      setLoaded(true)
    } catch (reason) {
      setError(safeError(reason))
    } finally {
      requestActive.current = false
      setLoading(false)
    }
  }, [filters, nextCursor])

  useEffect(() => {
    if (initialLoad.current) return
    initialLoad.current = true
    void load(true)
  }, [load])

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void load(true)
  }

  return (
    <section className="page meetings-page">
      <div className="eyebrow">Meetings</div>
      <h1>会议列表</h1>
      <p>展示当前身份可访问的真实会议状态，不使用示例数据。</p>

      <form className="meeting-filters" onSubmit={applyFilters}>
        <label>录制状态<select value={filters.capture_state ?? ''} onChange={(event) => setFilters((current) => ({ ...current, capture_state: (event.target.value || null) as MeetingListFilters['capture_state'] }))}>
          <option value="">全部</option><option value="idle">等待录制</option><option value="recording">录制中</option><option value="paused">录制已暂停</option><option value="sealed">录制已封存</option>
        </select></label>
        <label>同步状态<select value={filters.sync_state ?? ''} onChange={(event) => setFilters((current) => ({ ...current, sync_state: (event.target.value || null) as MeetingListFilters['sync_state'] }))}>
          <option value="">全部</option><option value="pending">等待同步</option><option value="uploading">同步中</option><option value="frozen">已同步</option><option value="sync_failed">同步失败</option>
        </select></label>
        <label>入库状态<select value={filters.ingest_status ?? ''} onChange={(event) => setFilters((current) => ({ ...current, ingest_status: (event.target.value || null) as MeetingListFilters['ingest_status'] }))}>
          <option value="">全部</option><option value="captured">已采集</option><option value="queued">等待入库</option><option value="compiled">已入库</option><option value="needs_review">需要人工审核</option><option value="archived">已归档</option>
        </select></label>
        <button type="submit" disabled={loading}>{loading ? '加载中…' : '应用筛选'}</button>
      </form>

      {error && <div className="error-banner" role="alert">{error}<button type="button" onClick={() => void load(true)} disabled={loading}>重试</button></div>}
      {loading && !loaded && <div className="placeholder">正在读取会议列表…</div>}
      {loaded && meetings.length === 0 && !error && <div className="empty-state">当前筛选条件下没有可访问的会议。</div>}
      <div className="meeting-list">{meetings.map((item) => <MeetingCard item={item} key={item.id} />)}</div>
      {nextCursor && <button className="load-more" type="button" disabled={loading} onClick={() => void load(false)}>{loading ? '加载中…' : '加载更多'}</button>}
    </section>
  )
}
